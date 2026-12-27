/** What a fan does, in a real browser, on a phone, a small laptop and a computer, against the built app. */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

const PORT = 20_000 + Math.floor(Math.random() * 20_000), BASE = `http://localhost:${PORT}`;
const data = mkdtempSync(join(tmpdir(), 'krikbuzz-'));
let server: ChildProcess, browser: Browser;

async function start(ballMs: number) {
  server = spawn(process.execPath, ['dist/server.js'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: data, DATABASE_URL: '', BALL_MS: String(ballMs) }, stdio: 'ignore' });
  for (let i = 0; ; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 100) throw new Error('The app did not start. Run "npm run build" first.');
    await new Promise((r) => setTimeout(r, 500));
  }
}
const stop = async () => { const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone; };
beforeAll(async () => {
  // Play one whole match quickly, so there is a finished one to look back at. Then start again at a pace people can follow.
  await start(25);
  while (!(await (await fetch(`${BASE}/api/matches/demo/earlier`)).json()).games.length) await new Promise((r) => setTimeout(r, 500));
  await stop();
  await start(1200);
  // The ground needs WebGL, and test machines have no graphics card.
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
});
afterAll(async () => {
  await browser?.close();
  if (server) await stop();
  rmSync(data, { recursive: true, force: true });
});
// A test that fails must not leave its pages drawing in the background and slow the next one down.
afterEach(async () => { await Promise.all((browser?.contexts() ?? []).map((c) => c.close())); });

const errors: string[] = [];
/** Drawn at half sharpness: the layout is the same, and a test machine without a graphics card has a quarter of the work. */
async function open(width: number, height: number): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 0.5, serviceWorkers: 'block' })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => {
    localStorage.setItem('kb.guide', '1');
    localStorage.setItem('kb.guide.past', '1');
    (window as any).__draw = true; // the front page draws its film here even without a graphics card
    // Hold the ground still from the start: without a graphics card it would take the whole processor. draw(true) lets it go.
    let ground: any;
    Object.defineProperty(window, '__ground', { configurable: true, get: () => ground, set: (g) => { ground = g; g.draw = g.setVisible.bind(g); g.setVisible = () => {}; g.draw(false); } });
  });
  await page.goto(`${BASE}/m/demo`);
  await page.locator('.row').first().waitFor();
  await page.waitForFunction(() => !!(window as any).__ground);
  await page.locator('#splash').waitFor({ state: 'detached' });
  return page;
}
/** The front page's film draws its first picture and then waits for the test to move it. */
async function film(page: Page) {
  await page.waitForFunction(() => { const f = (window as any).__film; if (!f?.onFirst) return false; f.onSlow = null; (window as any).__ground.step(0.016); (window as any).__ground.paint(); return true; });
  await page.locator('.screen.film').waitFor();
}
const gate = () => { let open = () => {}; return { opened: new Promise<void>((r) => { open = r; }), open: () => open() }; };
const tab = (page: Page, name: string) => page.locator('.sections button', { hasText: name }).click();
/** Predicting asks a visitor to log in, which is how most fans will meet the login. */
async function predictAsGuest(page: Page) {
  await tab(page, 'Predict');
  await page.locator('.bucket:not([disabled])').first().click();
  await page.getByRole('button', { name: /Play as a guest/ }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  // Overs here last a few seconds. One can end between the login and the pick, and then a fan picks again for the next one.
  const mine = page.locator('.bucket.mine').first();
  for (let i = 0; i < 4 && !await mine.waitFor({ timeout: 4000 }).then(() => true, () => false); i++) await page.locator('.bucket:not([disabled])').first().click({ timeout: 4000 }).catch(() => {});
  await mine.waitFor();
}

describe.each([['phone', 390, 844], ['small laptop', 1000, 700], ['computer', 1440, 900]] as const)('on a %s', (_name, width, height) => {
  it('logs in as a guest, predicts, chats with another fan, and is told when a message is abuse', async () => {
    const one = await open(width, height), two = await open(width, height), hello = `Kya shot hai ${width}`;
    await predictAsGuest(one);
    await tab(two, 'Chat');
    await tab(one, 'Chat');
    const box = one.getByPlaceholder('Message the crowd');
    await box.fill(hello);
    await box.press('Enter');
    await two.getByText(hello).waitFor();
    await box.fill('tu ch*tiya hai');
    await box.press('Enter');
    await one.getByText(/reads as abuse/).first().waitFor();
    await one.context().close();
    await two.context().close();
  });

  it('shows the latest ball, reveals the points when the over ends, and counts down after too many messages', async () => {
    const page = await open(width, height), card = page.locator('.latest'), ball = await card.locator('.top > b').innerText();
    await page.waitForFunction((was) => document.querySelector('.latest .top > b')?.textContent !== was, ball);
    expect((await card.locator('.told-by').innerText()).length).toBeGreaterThan(8);
    await predictAsGuest(page);
    await page.locator('.verdict-card').waitFor({ timeout: 25_000 });
    expect(await page.locator('.verdict-card').innerText()).toMatch(/Over \d+ went for \d+/);
    await page.locator('.standing').getByText(/You are number \d+/).waitFor();
    await page.getByRole('button', { name: 'This match' }).click();
    await page.locator('.standing').waitFor();
    await tab(page, 'Chat');
    const box = page.getByPlaceholder('Message the crowd');
    for (let i = 1; i <= 6; i++) { await box.fill(`Shot number ${i}`); await box.press('Enter'); if (i < 6) await page.locator('.msg.mine', { hasText: `Shot number ${i}` }).waitFor(); }
    await page.getByText(/You can send again in/).waitFor();
    expect(await box.inputValue()).toBe('Shot number 6'); // what they typed is kept
  });

  it('scrolls the front page from a ball in the dark to broken glass, and the page ends there', async () => {
    const page = await open(width, height);
    await page.goto(BASE);
    await page.getByRole('heading', { name: 'One ball.' }).waitFor();
    await film(page);
    const to = (u: number) => page.evaluate((u) => { const t = document.querySelector<HTMLElement>('.tale')!; scrollTo(0, (t.offsetHeight - innerHeight) * u); }, u).then(() => page.waitForFunction((u) => { const f = (window as any).__film, g = (window as any).__ground; if (Math.abs(f.want - u) > 0.01) return false; f.u = f.want; g.step(0.016); g.paint(); return true; }, u));
    await to(1);
    await page.getByRole('heading', { name: 'Too live for your screen.' }).waitFor();
    // The real score stands over the glass, and there is nothing at all below it.
    await expect.poll(() => page.locator('.end .now-on b').innerText()).toMatch(/^\d+(\/\d| all out)$/);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - Math.round(scrollY))).toBeLessThanOrEqual(1);
    const last = await page.locator('.end .ways').boundingBox();
    expect(last!.y + last!.height).toBeLessThanOrEqual(height);
    await to(0);
    await page.locator('.hero:not([inert])').waitFor();
    await to(1);
    await page.locator('.end').getByRole('link', { name: 'Watch the live match' }).click();
    await page.getByText(/watching/).first().waitFor();
    await page.context().close();
  });

  it('says its name while it loads, shows the shape of the match, and then opens into it', async () => {
    const page = await open(width, height), hold = gate(), data = gate();
    await page.route(/assets\/index.*\.js/, async (r) => { await hold.opened; await r.continue(); });
    await page.route(/api\/matches\/demo$/, async (r) => { await data.opened; await r.continue(); });
    await page.goto(`${BASE}/m/demo`, { waitUntil: 'commit' });
    await page.getByRole('status', { name: 'Krikbuzz Live is loading' }).waitFor();
    expect(await page.locator('#splash').innerText()).toMatch(/real-time match centre/);
    hold.open();
    await page.getByRole('status', { name: 'Loading the match' }).waitFor();
    await page.locator('#splash').waitFor({ state: 'detached' });
    for (const name of ['Insights', 'Scorecard', 'Predict']) { await tab(page, name); await page.locator('.waiting').first().waitFor(); }
    data.open();
    await page.locator('.bucket').first().waitFor();
    // The leaderboard comes from its own request, so its grey shape may leave a moment after the others. None may stay.
    await page.waitForFunction(() => !document.querySelector('.waiting, .sk-board'));
    await page.context().close();
  });

  it('says so when it cannot load, and when an address leads nowhere', async () => {
    const page = await open(width, height);
    expect((await page.goto(`${BASE}/no/such/page`))!.status()).toBe(404);
    await page.getByRole('heading', { name: 'There is no page here' }).waitFor();
    expect((await page.request.get(`${BASE}/assets/last-week.js`)).status()).toBe(404);
    await page.route(/assets\/index.*\.js/, (r) => r.abort());
    await page.goto(BASE);
    await page.getByRole('button', { name: 'Try again' }).waitFor();
    await page.context().close();
  });

  it('shows a new fan around, lets them try things on the way, and does not ask twice', async () => {
    const page = await open(width, height), card = page.locator('.tcard');
    await page.evaluate(() => localStorage.removeItem('kb.guide'));
    // On a slow machine enough balls pass between two visits to open "You missed 6 balls" first. A fan closes that, and so does this one.
    await page.addLocatorHandler(page.locator('dialog[open]'), () => page.keyboard.press('Escape'));
    // The first two visits are without the setting that says this fan has been here before.
    await page.addInitScript(() => { const visits = Number(sessionStorage.getItem('visits')); if (visits < 2) localStorage.removeItem('kb.guide'); sessionStorage.setItem('visits', `${visits + 1}`); });
    await page.goto(`${BASE}/m/demo`);
    // Nobody has to look for it: it opens by itself. "Not now" is only for now, so it is back on the next visit.
    await card.getByRole('button', { name: 'Not now' }).click();
    await page.waitForTimeout(2000);
    expect(await card.count()).toBe(0);
    await page.reload();
    await card.getByRole('button', { name: 'Show me around' }).click();
    await card.getByRole('heading', { name: 'The ground' }).waitFor();
    // The page under the tour can be used, and the tour notices.
    await page.getByRole('button', { name: width < 960 ? 'Bigger' : 'Stumps', exact: true }).click();
    await card.getByText('That is it.').waitFor();
    const seen = new Set<string>();
    while (!await card.getByRole('button', { name: 'Start watching' }).count()) {
      const title = await card.locator('h2').innerText();
      seen.add(title);
      const box = (await card.boundingBox())!;
      expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, title).toBe(true);
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction((was) => document.querySelector('.tcard h2')?.textContent !== was, title);
    }
    // Every button of the pill is explained, and Ask AI.
    for (const name of [width < 960 ? 'Match' : 'Commentary', 'Insights', 'Scorecard', 'Predict and leaderboard', 'Chat', 'Ask me anything']) expect([...seen]).toContain(name);
    await card.getByRole('button', { name: 'Start watching' }).click();
    await page.goto(`${BASE}/m/demo`);
    await page.locator('.row').first().waitFor();
    await page.waitForTimeout(2800);
    expect(await card.count()).toBe(0);
    if (width >= 960) { await page.getByRole('button', { name: 'Guide', exact: true }).click(); await card.getByRole('button', { name: 'Show me around' }).waitFor(); }
    await page.context().close();
  });

  it.skipIf(width < 960)('gives the ground its height on a low window, with the score under it still whole', async () => {
    for (const [w, h, least] of [[1524, 725, 285], [1366, 641, 225]] as const) {
      const page = await open(w, h);
      await page.goto(`${BASE}/m/demo`);
      await page.locator('.row').first().waitFor();
      expect((await page.locator('.arena').boundingBox())!.height, `${w}x${h}`).toBeGreaterThanOrEqual(least);
      const over = (await page.locator('.scoreboard .over').boundingBox())!;
      expect(over.y + over.height, `${w}x${h}`).toBeLessThanOrEqual(h);
      await page.context().close();
    }
  });

  it('shows only the last picture of the front page to someone who asked for less movement', async () => {
    const page = await open(width, height);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE);
    await page.getByRole('heading', { name: 'Too live for your screen.' }).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
    await page.context().close();
  });

  it('signs up, logs out and in again, explains mistakes, and keeps every open page in step', async () => {
    const page = await open(width, height), email = `asha.${width}@example.test`, box = page.getByRole('dialog');
    const fill = async (o: Record<string, string>) => { for (const [k, v] of Object.entries(o)) await box.locator(`[name=${k}]`).fill(v); await box.locator('.form .primary').click(); };
    await page.locator('.topbar .login').click();
    await box.getByRole('button', { name: 'Create account' }).click();
    await fill({ name: 'Asha', email, password: 'abc' });
    await box.getByText('Use at least 6 characters.').waitFor();
    await fill({ password: 'secret-1' });
    await page.getByText('Welcome, Asha.').waitFor();
    const other = await page.context().newPage();
    await other.goto(BASE);
    await other.getByRole('button', { name: /settings, Asha/ }).waitFor();
    await page.locator('.mine-btn').click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await other.locator('.topbar .login').waitFor(); // the other page noticed
    await page.locator('.topbar .login').click();
    await fill({ email, password: 'not-this-one' });
    await box.getByText('That email and password do not match.').waitFor();
    await fill({ password: 'secret-1' });
    await page.getByText('Welcome back, Asha.').waitFor();
    // A login the server no longer accepts: the fan is told, and asked to log in again.
    await page.evaluate(() => { const t = localStorage.getItem('kb.token')!; dispatchEvent(new StorageEvent('storage', { key: 'x' })); localStorage.setItem('kb.token', `${t}x`); dispatchEvent(new StorageEvent('storage', { key: 'kb.token' })); });
    await page.locator('.topbar .login').waitFor();
  });

  it('starts dark, and changes only when the switch is tapped', async () => {
    const page = await open(width, height), theme = () => page.evaluate(() => document.documentElement.dataset.theme);
    expect(await theme()).toBe('night');
    await page.getByRole('switch', { name: 'Dark theme' }).click();
    expect(await theme()).toBe('day');
    await page.goto(BASE);
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(400);
    expect(await theme()).toBe('day');
    // The front page is always at night, so its own switch is in the settings.
    await page.locator('.mine-btn').click();
    await page.getByRole('dialog').getByRole('switch', { name: /Dark theme/ }).click();
    expect(await theme()).toBe('night');
  });

  it('gets every missed ball back after the network drops', async () => {
    const page = await open(width, height);
    const numbers = () => page.evaluate(async () => (await (await fetch('/api/matches/demo/balls?since=0')).json()).balls.length as number);
    await page.locator('.mine-btn').click();
    await page.getByRole('button', { name: 'What you can do here' }).click();
    await page.getByRole('button', { name: /Cut my network/ }).click();
    const before = await numbers(); // counted from the cut: on a slow machine balls are bowled while the guide opens
    while (await numbers() < before + 5) await page.waitForTimeout(400);
    await page.getByRole('button', { name: /Come out/ }).click();
    await page.getByText(/You missed \d+ balls/).waitFor();
    await page.getByRole('button', { name: 'Back to live' }).click();
    await page.context().close();
  });

  it('gets an overdue ball a second way when the live line stalls', async () => {
    const page = await open(width, height);
    let stalled = false;
    await page.routeWebSocket(/\/ws\?/, (ws) => { const server = ws.connectToServer(); server.onMessage((m) => { if (!stalled) ws.send(m); }); });
    await page.reload();
    await page.locator('.row').first().waitFor();
    await page.waitForTimeout(2500);
    stalled = true;
    const shown = () => page.locator('.latest').innerText();
    const was = await shown();
    await page.waitForFunction((t) => (document.querySelector('.latest') as HTMLElement).innerText !== t, was, { timeout: 8000 });
    await page.context().close();
  });

  it('is heard from the start, falls silent with one press of Listen, remembers that, and asks before it starts again', async () => {
    const page = await open(width, height), button = page.locator('.listen');
    expect(await button.getAttribute('aria-pressed')).toBe('true');
    await button.click();
    expect(await button.getAttribute('aria-pressed')).toBe('false');
    expect(await page.locator('dialog[open]').count()).toBe(0);
    await page.reload();
    await page.locator('.row').first().waitFor();
    expect(await button.getAttribute('aria-pressed')).toBe('false');
    await button.click();
    await page.getByRole('dialog', { name: 'Listen to the match' }).getByRole('switch', { name: /Read the commentary aloud/ }).click();
    expect(await button.getAttribute('aria-pressed')).toBe('true');
    await page.context().close();
  });

  it('answers with numbers that open the balls they came from', async () => {
    const page = await open(width, height);
    await page.getByRole('button', { name: 'Ask AI' }).click();
    const box = page.getByLabel('Question', { exact: true });
    await box.fill('hello');
    await box.press('Enter');
    await page.locator(".ans p", { hasText: /^Hello! .*\d/ }).waitFor();
    await box.fill('what is the score');
    await box.press('Enter');
    await page.locator('.ans .num').first().click();
    await page.locator('dialog.sheet').waitFor();
    await page.context().close();
  });

  it('rewinds the match, holds still while the live game goes on, and comes back', async () => {
    const page = await open(width, height), score = page.locator('.scoreboard');
    while (await page.locator('.row').count() < 8) await page.waitForTimeout(400);
    await page.getByRole('button', { name: 'Rewind' }).click();
    await page.getByText(/\d+ balls? ago/).waitFor();
    const ago = async () => Number(/(\d+) balls? ago/.exec(await page.locator('.rewind').innerText())![1]);
    const first = await ago();
    await page.waitForTimeout(1500);
    const held = await score.innerText();
    while (await ago() < first + 3) await page.waitForTimeout(300);
    expect(await score.innerText()).toBe(held);
    await page.getByRole('button', { name: 'Back to live' }).click();
    await page.locator('.rewind').waitFor({ state: 'detached' });
    await page.context().close();
  });

  it('finds a finished match by its team, shows a new fan around it, plays it from the first ball, and goes back to the live one', async () => {
    const page = await open(width, height), rows = page.locator('.matches li');
    await page.addInitScript(() => localStorage.removeItem('kb.guide.past'));
    await page.goto(BASE);
    await page.locator('#splash').waitFor({ state: 'detached' });
    await page.locator('.hero').getByRole('link', { name: 'Recent matches' }).click();
    await page.getByRole('heading', { name: 'Matches', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Recent' }).click();
    const team = await rows.first().locator('.sides strong').first().innerText(), box = page.getByRole('searchbox');
    await box.fill('no such team');
    await page.getByText(/No match/).waitFor();
    await box.fill(team.split(' ')[0]!.toLowerCase());
    await rows.filter({ hasText: team }).first().getByRole('link').click();
    await page.locator('.tcard').getByRole('heading', { name: 'This match is over' }).waitFor();
    await page.locator('.tcard').getByRole('button', { name: 'Not now' }).click();
    await page.getByRole('heading', { name: / won by |tie/i }).first().waitFor();
    expect(await page.locator('.sections button').allInnerTexts()).toHaveLength(3);
    await page.getByRole('button', { name: 'Play from the first ball' }).click();
    // Two balls later it is still moving by itself, and the rest of the match is hidden until then.
    await page.waitForFunction(() => document.querySelectorAll('.feed .row, .row').length >= 3);
    expect(await page.locator('.rewind').innerText()).toMatch(/balls to go/);
    await page.getByRole('button', { name: 'Go to the end' }).click();
    await page.getByRole('button', { name: 'Back to the live match' }).click();
    await page.getByText(/watching/).first().waitFor();
    await page.context().close();
  });

  it('shows a message above an open menu, where it can be read', async () => {
    const page = await open(width, height);
    await predictAsGuest(page);
    await page.locator('.mine-btn').click();
    await page.locator('.mecard').click();
    await page.getByRole('button', { name: /change.*name|edit/i }).click();
    await page.getByRole('dialog').getByRole('textbox').fill(`Fan ${width}`);
    await page.getByRole('dialog').getByRole('textbox').press('Enter');
    await page.locator('.toast:popover-open').getByText('Name changed.').waitFor();
    expect(await page.getByRole('dialog').isVisible()).toBe(true);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/toast-${width}.png` });
    await page.context().close();
  });

  it('switches between the live match and the list of matches in one tap, and shows where the teams stand', async () => {
    const page = await open(width, height), flip = page.locator('.flip');
    await flip.getByRole('link', { name: 'Matches' }).click();
    const rows = page.locator('.points tbody tr');
    await rows.first().waitFor();
    const points = (await rows.locator('td:last-child').allInnerTexts()).map(Number);
    expect(points).toEqual([...points].sort((a, b) => b - a));
    expect(await flip.getByRole('link', { name: 'Matches' }).getAttribute('aria-current')).toBe('page');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await flip.getByRole('link', { name: 'Live' }).click();
    await page.locator('.scoreboard .star').first().waitFor({ state: 'attached' });
    expect(await page.locator('.players tbody tr').count()).toBeGreaterThanOrEqual(3);
    await page.context().close();
  });

  it('hears another fan cheer, and shows how live it is', async () => {
    const one = await open(width, height), two = await open(width, height);
    const heard = two.locator('.hands span').first().waitFor({ state: 'attached' });
    await one.getByRole('button', { name: 'Cheer' }).click();
    await heard;
    await two.locator('.onair').click();
    await two.getByRole('dialog').getByText('balls missing').waitFor();
    await one.context().close();
    await two.context().close();
  });

  it('lets the fan bat the last over, and keeps the live score going', async () => {
    const page = await open(width, height), score = page.locator('.scoreboard');
    await page.getByRole('button', { name: width < 960 ? /Face/ : 'You bat' }).first().click({ timeout: 40_000 });
    // Time passes on the ground without drawing it, or a slow test machine would take minutes over one ball.
    await page.evaluate(() => void setInterval(() => (window as any).__ground.step(0.05), 50));
    const before = await score.innerText();
    await page.getByRole('button', { name: "I'm ready" }).click();
    await page.locator('.turn-word').waitFor({ timeout: 40_000 });
    expect(await score.innerText()).not.toBe(before);
    await page.getByRole('button', { name: 'Stop' }).click();
    await page.locator('.turn').waitFor({ state: 'detached' });
    await page.context().close();
  });

  it.runIf(width >= 960)('gives the panel more room when its edge is dragged, and remembers it', async () => {
    const page = await open(width, height), wide = async () => (await page.locator('.panel').boundingBox())!.width, was = await wide(), line = (await page.locator('.divider').boundingBox())!;
    const to = line.x + (width < 1100 ? -25 : -60), right = await page.locator('.panel').evaluate((p) => p.getBoundingClientRect().right);
    await page.mouse.move(line.x, height / 2);
    await page.mouse.down();
    await page.mouse.move(to, height / 2, { steps: 4 });
    await page.mouse.up();
    // Wait for the whole drag. A slow machine still draws the steps on the way.
    await expect.poll(async () => Math.abs(await wide() - (right - to))).toBeLessThan(2);
    const now = await wide();
    expect(now).toBeGreaterThan(was + 3);
    await page.reload();
    await page.locator('.row').first().waitFor();
    await expect.poll(async () => Math.abs(await wide() - now)).toBeLessThan(2);
    await page.locator('.divider').dblclick();
    await expect.poll(async () => Math.abs(await wide() - was)).toBeLessThan(2);
  });

  it('never scrolls sideways', async () => {
    const page = await open(width, height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the match itself').toBeLessThanOrEqual(0);
    for (const name of ['Insights', 'Scorecard', 'Predict', 'Chat']) {
      await tab(page, name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    }
    await page.goto(BASE);
    await film(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the front page').toBeLessThanOrEqual(0);
    await page.context().close();
  });
});

it('had no script errors in any of it', () => expect(errors).toEqual([]));
