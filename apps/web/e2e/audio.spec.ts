import { expect, test, type Page } from '@playwright/test';
import postgres from 'postgres';

/*
 * Audio: a guest plays a hadith that already has speech, with follow-along highlighting, speed and
 * the full player; a signed-in reader has a hadith read aloud by the server's voice (the eSpeak NG
 * dev voice without a TTS key). Tracks and accounts the test makes are removed afterwards.
 */
const sql = postgres(process.env.DATABASE_URL ?? 'postgres://hl:hl@localhost:5432/hl', { max: 1 });
const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
const users: string[] = [];
const made: number[] = [];

const audioState = (page: Page) =>
  page.evaluate(() => {
    const a = document.querySelector('audio')!;
    let hl: string | null = null;
    const h = (CSS as unknown as { highlights?: Map<string, Iterable<Range>> }).highlights?.get(
      'hl-audio',
    );
    if (h) for (const r of h) hl = r.toString();
    return { time: a.currentTime, paused: a.paused, rate: a.playbackRate, src: a.src, hl };
  });

test.describe('audio', () => {
  test.afterAll(async () => {
    if (made.length) await sql`delete from audio_tracks where id in ${sql(made)}`;
    if (users.length) await sql`delete from users where id in ${sql(users)}`;
    await sql.end();
  });

  test('a guest listens with follow-along, speed and the full player', async ({ page }) => {
    const [t] = await sql<{ entity_id: string }[]>`
      select entity_id from audio_tracks where entity_type = 'hadith' and review_status = 'approved'
      order by id limit 1`;
    test.skip(!t, 'No audio yet (pnpm tts --lang en --ids 100)');
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`/en/hadith/${t!.entity_id}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Listen' }).click();
    const mini = page.getByRole('region', { name: 'Audio player' });
    await expect(mini).toBeVisible();
    await expect
      .poll(async () => (await audioState(page)).time, { timeout: 10_000 })
      .toBeGreaterThan(0.5);
    const s = await audioState(page);
    expect(s.src).toMatch(/\/api\/v1\/audio\/tracks\/\d+\/file$/);
    // The segment being read is highlighted in the passage.
    expect(s.hl?.length ?? 0).toBeGreaterThan(3);

    await mini.getByRole('button', { name: 'Pause' }).click();
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);

    await page.getByRole('button', { name: 'Open player' }).click();
    const sheet = page.getByRole('dialog', { name: 'Audio player' });
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: '1.5×' }).click();
    expect((await audioState(page)).rate).toBe(1.5);
    await sheet.getByLabel('Sleep timer').selectOption('15');
    await expect(sheet.getByText(/^1[45]:\d\d$/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a signed-in reader has a hadith read aloud', async ({ page }, info) => {
    const avail = await (await page.request.get('/api/v1/audio/hadith/101')).json();
    test.skip(!avail.tts?.available, 'Text-to-speech is off on this server');
    const id = info.project.name === 'phone' ? 102 : 101;
    await sql`delete from audio_tracks where entity_type = 'hadith' and entity_id = ${id} and kind = 'tts' and lang = 'ar'`;
    const res = await page.request.post('/api/v1/auth/register', {
      data: {
        email: `e2e-audio-${info.project.name}-${stamp}@example.org`,
        password: 'e2e password 123',
        name: 'Listener [E2E]',
      },
      headers: { 'x-hl-csrf': '1' },
    });
    expect(res.status()).toBe(201);
    users.push((await res.json()).user.id);

    await page.goto(`/en/hadith/${id}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Listen' }).click();
    await page.getByRole('button', { name: 'Open player' }).click();
    const sheet = page.getByRole('dialog', { name: 'Audio player' });
    await sheet.getByRole('button', { name: 'العربية' }).click();
    await expect(sheet.getByText('Synthetic speech', { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(sheet.getByText('Development voice')).toBeVisible();
    await expect
      .poll(async () => (await audioState(page)).time, { timeout: 10_000 })
      .toBeGreaterThan(0.3);
    const rows = await sql<{ id: string }[]>`
      select id from audio_tracks where entity_type = 'hadith' and entity_id = ${id} and kind = 'tts' and lang = 'ar'`;
    made.push(...rows.map((r) => Number(r.id)));
    expect(rows.length).toBe(1);
  });
});
