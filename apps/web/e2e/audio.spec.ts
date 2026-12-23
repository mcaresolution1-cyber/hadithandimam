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

  test('a guest has a hadith read aloud by the server voice, straight away', async ({
    page,
  }, info) => {
    const avail = await (await page.request.get('/api/v1/audio/hadith/101')).json();
    test.skip(!avail.tts?.available, 'Text-to-speech is off on this server');
    const id = info.project.name === 'phone' ? 102 : 101;
    await sql`delete from audio_tracks where entity_type = 'hadith' and entity_id = ${id} and kind = 'tts'`;

    await page.goto(`/en/hadith/${id}`, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: 'Listen' }).click();
    // No recording yet: it is generated and plays, with no sign-in.
    await expect
      .poll(async () => (await audioState(page)).time, { timeout: 20_000 })
      .toBeGreaterThan(0.3);
    await page.getByRole('button', { name: 'Open player' }).click();
    const sheet = page.getByRole('dialog', { name: 'Audio player' });
    await expect(sheet.getByText('Synthetic speech', { exact: true })).toBeVisible();
    await expect(sheet.getByText('Development voice')).toBeVisible();
    const rows = await sql<{ id: string }[]>`
      select id from audio_tracks where entity_type = 'hadith' and entity_id = ${id} and kind = 'tts' and lang = 'ar'`;
    made.push(...rows.map((r) => Number(r.id)));
    expect(rows.length).toBe(1);
    // Playback survives navigating to another page.
    await page.keyboard.press('Escape');
    await page
      .getByRole('navigation', { name: 'Main' })
      .last()
      .getByRole('link', { name: 'Library' })
      .click();
    await expect(page).toHaveURL(/\/en\/library$/);
    const before = (await audioState(page)).time;
    await expect.poll(async () => (await audioState(page)).time).toBeGreaterThan(before);
  });

  test('a server that never answers ends in an error with Retry, not "Loading audio…"', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    // No device voice either, so nothing can play.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { value: undefined });
    });
    await page.goto('/en/hadith/103', { waitUntil: 'networkidle' });
    await page.route('**/api/v1/audio/**', () => {
      /* never answers */
    });
    await page.getByRole('button', { name: 'Listen' }).click();
    const mini = page.getByRole('region', { name: 'Audio player' });
    await expect(mini.getByText('Loading audio…')).toBeVisible();
    await expect(mini.getByRole('button', { name: 'Retry' })).toBeVisible({ timeout: 20_000 });
    await expect(mini.getByText('Loading audio…')).toHaveCount(0);
    // Once the server answers again, Retry plays.
    await page.unroute('**/api/v1/audio/**');
    await mini.getByRole('button', { name: 'Retry' }).click();
    await expect(mini.getByRole('button', { name: 'Retry' })).toHaveCount(0, { timeout: 20_000 });
  });

  test('an ayah’s translation (never the Arabic) is read by the device voice without a recitation', async ({
    page,
  }) => {
    // A device with Arabic and English voices (the test browser has none): record what it is asked to say.
    await page.addInitScript(() => {
      const said: string[] = [];
      (window as unknown as { __said: string[] }).__said = said;
      const voices = [
        { name: 'Test Arabic', lang: 'ar-SA', localService: true, default: false },
        { name: 'Test English', lang: 'en-GB', localService: true, default: true },
      ];
      const fake = {
        speaking: false,
        getVoices: () => voices,
        addEventListener() {},
        removeEventListener() {},
        cancel() {},
        pause() {},
        resume() {},
        speak(u: SpeechSynthesisUtterance) {
          said.push(u.text);
          setTimeout(() => u.onstart?.(new Event('start') as never), 10);
        },
      };
      Object.defineProperty(window, 'speechSynthesis', { value: fake });
      // A plain voice object cannot be set on the real utterance class.
      class FakeUtterance {
        text: string;
        voice: unknown = null;
        lang = '';
        rate = 1;
        onstart: ((e: Event) => void) | null = null;
        onend: ((e: Event) => void) | null = null;
        onerror: ((e: Event) => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      }
      Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: FakeUtterance });
    });
    await page.goto('/en/quran/112', { waitUntil: 'networkidle' });
    await page.locator('#ayah-1').getByRole('button', { name: 'Listen' }).click();
    const mini = page.getByRole('region', { name: 'Audio player' });
    await expect(mini.getByText(/Device voice/)).toBeVisible({ timeout: 15_000 });
    const said = await page.evaluate(() => (window as unknown as { __said: string[] }).__said);
    expect(said.join(' ')).toMatch(/Allah/);
    expect(said.join(' ')).not.toMatch(/[\u0600-\u06FF]/);
    await expect(mini.getByRole('button', { name: 'Pause' })).toBeVisible();
  });
});
