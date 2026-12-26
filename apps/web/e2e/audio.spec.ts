import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { pick } from './pick';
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
    await pick(sheet, 'Sleep timer', '15 minutes');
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
    if (info.project.name === 'phone') {
      // The reader hides the tab bar on phones: leave by the reader's back link.
      await page.locator('.reader-bar').getByRole('link', { name: 'Back' }).click();
      await expect(page).not.toHaveURL(/\/hadith\//);
    } else {
      await page
        .getByRole('navigation', { name: 'Main' })
        .last()
        .getByRole('link', { name: 'Library' })
        .click();
      await expect(page).toHaveURL(/\/en\/library$/);
    }
    const before = (await audioState(page)).time;
    await expect.poll(async () => (await audioState(page)).time).toBeGreaterThan(before);
  });

  test.describe('with no service worker', () => {
    // The worker would fetch the audio list itself, out of reach of the page's route.
    test.use({ serviceWorkers: 'block' });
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
  });

  test('a Qari recites a surah ayah by ayah, highlighting each, with a reciter picker and a fallback CDN', async ({
    page,
  }) => {
    // The CDNs stand in for three seconds of silence (long enough to change reciter during ayah
    // 2); EveryAyah fails for ayah 3 of the second reciter, so that ayah must come from the
    // Islamic Network CDN.
    const silence = readFileSync(join(__dirname, 'fixtures/silence-3s.mp3'));
    const asked: string[] = [];
    await page.context().route(/everyayah\.com|cdn\.islamic\.network/, (route) => {
      const url = route.request().url();
      asked.push(url);
      if (url.endsWith('Parhizgar_48kbps/112003.mp3')) return route.fulfill({ status: 404 });
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'audio/mpeg', 'access-control-allow-origin': '*' },
        body: silence,
      });
    });
    await page.goto('/en/quran/112', { waitUntil: 'networkidle' });
    await page.locator('#ayah-1').getByRole('button', { name: 'Listen' }).click();
    const mini = page.getByRole('region', { name: 'Audio player' });
    await expect(mini.getByText(/Mishary Rashid Alafasy/)).toBeVisible();
    await expect(page.locator('#ayah-1')).toHaveClass(/is-reciting/);
    // It carries on by itself.
    await expect(page.locator('#ayah-2')).toHaveClass(/is-reciting/, { timeout: 10_000 });
    expect(asked).toContain('https://everyayah.com/data/Alafasy_128kbps/112001.mp3');
    // Another reciter, from the player sheet.
    await mini.getByRole('button', { name: 'Open player' }).click();
    const sheet = page.getByRole('dialog', { name: 'Audio player' });
    await pick(sheet, 'Reciter', 'Shahriar Parhizgar');
    await expect(sheet.getByText('Shahriar Parhizgar').first()).toBeVisible();
    await expect(page.locator('#ayah-3')).toHaveClass(/is-reciting/, { timeout: 10_000 });
    await expect
      .poll(() => asked)
      .toContain('https://cdn.islamic.network/quran/audio/48/ar.parhizgar/6224.mp3');
    // The Arabic of the Quran is never read by a synthetic voice.
    expect(asked.some((u) => u.includes('/tts'))).toBe(false);
  });

  test('recitation is gapless: the next ayah is loaded in a second player and takes over at once', async ({
    page,
  }) => {
    const silence = readFileSync(join(__dirname, 'fixtures/silence.mp3'));
    await page
      .context()
      .route(/everyayah\.com|cdn\.islamic\.network/, (route) =>
        route.fulfill({ status: 200, headers: { 'content-type': 'audio/mpeg' }, body: silence }),
      );
    // Media events do not bubble, but a capturing listener on the document sees them all.
    await page.addInitScript(() => {
      const w = window as unknown as { log: unknown[] };
      w.log = [];
      for (const type of ['playing', 'ended'])
        document.addEventListener(
          type,
          (e) => {
            const el = e.target as HTMLAudioElement;
            if (el.dataset.role !== 'player' || !el.src.includes('/112')) return;
            const players = [...document.querySelectorAll('audio[data-role="player"]')];
            w.log.push({
              type,
              file: el.src.split('/').pop(),
              el: players.indexOf(el),
              t: performance.now(),
              waiting: (players.find((p) => p !== el) as HTMLAudioElement).src.split('/').pop(),
            });
          },
          true,
        );
    });
    await page.goto('/en/quran/112', { waitUntil: 'networkidle' });
    await page.locator('#ayah-1').getByRole('button', { name: 'Listen' }).click();
    await expect(page.locator('.is-reciting')).toHaveCount(0, { timeout: 20_000 });
    type Ev = { type: string; file: string; el: number; t: number; waiting: string };
    const log = (await page.evaluate(() => (window as unknown as { log: Ev[] }).log)) as Ev[];
    const playing = log.filter((e) => e.type === 'playing');
    expect(playing.map((e) => e.file)).toEqual([
      '112001.mp3',
      '112002.mp3',
      '112003.mp3',
      '112004.mp3',
    ]);
    for (let i = 1; i < playing.length; i++) {
      // Each ayah plays from the other player, which already held it...
      expect(playing[i]!.el).not.toBe(playing[i - 1]!.el);
      expect(playing[i - 1]!.waiting).toBe(playing[i]!.file);
      // ...and starts right after the previous one ends.
      const ended = log.find((e) => e.type === 'ended' && e.file === playing[i - 1]!.file)!;
      expect(playing[i]!.t - ended.t).toBeLessThan(250);
    }
  });

  test('sleep mode plays rain made on the device, with a timer, and stops', async ({ page }) => {
    await page.goto('/en/quran', { waitUntil: 'networkidle' });
    await page.getByRole('link', { name: /Sleep with the Quran/ }).click();
    await expect(page.getByRole('heading', { name: 'Sleep', level: 1 })).toBeVisible();
    await pick(page, 'Surah', 'No recitation (sound only)');
    await page.getByRole('button', { name: 'Storm' }).click();
    await page.getByRole('button', { name: 'Start' }).click();
    const amb = page.locator('audio[data-role="ambience"]');
    await expect(amb).toHaveAttribute('data-ambience', 'storm');
    await expect
      .poll(() => amb.evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime > 0))
      .toBe(true);
    await expect(page.getByText(/Stops in 29:5\d|Stops in 30:00/)).toBeVisible();
    // The sound can change while it plays.
    await page.getByRole('button', { name: 'Waves' }).click();
    await expect(amb).toHaveAttribute('data-ambience', 'waves');
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(amb).toHaveAttribute('data-ambience', '');
    expect(await amb.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
  });

  test.describe('with no service worker (it would fetch out of reach of the routes)', () => {
    test.use({ serviceWorkers: 'block' });
    test('when the server voice is down, duas show no Listen; the Quran keeps its recitation', async ({
      page,
    }) => {
      await page.route('**/api/v1/audio/tts/status', (route) =>
        route.fulfill({ json: { serverVoice: false } }),
      );
      await page.goto('/en/duas/taqibat-after-the-fajr-prayer', { waitUntil: 'networkidle' });
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Listen' })).toHaveCount(0);
      await page.goto('/en/quran/112', { waitUntil: 'networkidle' });
      await expect(page.locator('#ayah-1').getByRole('button', { name: 'Listen' })).toBeVisible();
      await expect(page.locator('.pill-act--listen')).toHaveCount(1);
    });

    test('a long dua is read in parts: sound starts with the first, the rest follow without a gap', async ({
      page,
    }) => {
      const silence = readFileSync(join(__dirname, 'fixtures/silence.mp3'));
      const asked: string[] = [];
      // No ready-made track (so the player asks for speech)...
      await page.route(/\/api\/v1\/audio\/dua\/\d+$/, async (route) => {
        const res = await route.fetch();
        const body = await res.json();
        await route.fulfill({
          response: res,
          json: { ...body, tracks: [], tts: { ...body.tts, available: true, langs: ['ar'] } },
        });
      });
      // ...the server's answer for a long passage with a free voice, and its parts.
      await page.route('**/api/v1/audio/dua/*/tts', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            status: 'parts',
            lang: 'ar',
            voice: { id: 'edge-ar-SA-HamedNeural', label: 'Hamed · Microsoft neural voice' },
            parts: [
              { from: 0, to: 10 },
              { from: 11, to: 20 },
              { from: 21, to: 30 },
            ],
          }),
        }),
      );
      await page.route('**/api/v1/audio/dua/*/tts/parts/**', (route) => {
        asked.push(new URL(route.request().url()).pathname.split('/').pop()!);
        return route.fulfill({
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
          body: silence,
        });
      });
      await page.goto('/en/duas/taqibat-after-the-fajr-prayer', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Listen' }).first().click();
      const mini = page.getByRole('region', { name: 'Audio player' });
      await expect(mini.getByText(/Hamed.*1\/3/)).toBeVisible();
      await expect(mini.getByText(/Hamed.*3\/3/)).toBeVisible({ timeout: 10_000 });
      expect([...new Set(asked)]).toEqual(['0', '1', '2']);
      // It ends after the last part, not in an error.
      await expect(mini.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    });
  });
});
