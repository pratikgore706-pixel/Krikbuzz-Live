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
  await page.addInitScript(() => {
    localStorage.setItem('kb.toured', '1');
    // Hold the ground still from the start: without a graphics card it would take the whole processor. draw(true) lets it go.
    let ground: any;
    Object.defineProperty(window, '__ground', { configurable: true, get: () => ground, set: (g) => { ground = g; g.draw = g.setVisible.bind(g); g.setVisible = () => {}; g.draw(false); } });
  });
  await page.goto(`${BASE}/m/demo`);
  await page.locator('.row').first().waitFor();
  await page.waitForFunction(() => !!(window as any).__ground);
  return page;
}
const tab = (page: Page, name: string) => page.locator('.sections button', { hasText: name }).click();
/** Predicting asks a visitor to log in, which is how most fans will meet the login. */
async function predictAsGuest(page: Page) {
  await tab(page, 'Predict');
  await page.locator('.bucket:not([disabled])').first().click();
  await page.getByRole('button', { name: /Play as a guest/ }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  if (!await page.locator('.bucket.mine').count()) await page.locator('.bucket:not([disabled])').first().click();
  await page.locator('.bucket.mine').first().waitFor();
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

  it('follows the ball down the front page, tries each stop, and opens the part of the match it was about', async () => {
    const page = await open(width, height);
    await page.goto(BASE);
    await page.locator('.world.up').waitFor();
    const story = () => page.evaluate(() => { const g = (window as any).__ground; for (let i = 0; i < 40; i++) g.step(0.05); return (window as any).__trip.u as number; });
    const stop = async (n: number) => { await page.evaluate((n) => { const s = document.getElementById(`stop-${n}`)!.getBoundingClientRect(); scrollTo(0, s.top + scrollY - 60 + s.height * 0.12); }, n); await page.locator(`.route [href="#stop-${n}"][aria-current]`).waitFor(); expect(Math.abs(await story() - n)).toBeLessThan(0.1); };
    expect(await story()).toBeLessThan(0.1);
    await stop(1);
    await stop(2);
    await page.locator('#stop-2 .bucket').nth(2).click();
    await page.getByText('You called it: 10 points in the app.').waitFor();
    await stop(3);
    const line = page.locator('#stop-3 .told-line p'), six = await line.textContent();
    await page.getByRole('button', { name: 'A four' }).click();
    await expect.poll(() => line.textContent()).not.toBe(six); // the words follow the ball that is being shown
    await stop(4);
    await page.getByRole('button', { name: 'Cut the network' }).click();
    await page.locator('#stop-4').getByText(/you have missed [3-9] balls/).waitFor();
    await page.getByRole('button', { name: 'Come back online' }).click();
    await page.locator('#stop-4 .told-here li').first().waitFor();
    await stop(5);
    await page.getByRole('button', { name: 'How many sixes so far?' }).click();
    await page.locator('#stop-5 .answer').getByText(/\d/).first().waitFor();
    await stop(2); // and back up again
    await page.locator('#stop-2 .more-link').click();
    await page.locator('.predict .bucket').first().waitFor();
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
    await page.getByRole('switch', { name: 'Dark theme' }).click();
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

  it('answers with numbers that open the balls they came from', async () => {
    const page = await open(width, height);
    await page.getByRole('button', { name: 'Ask AI' }).click();
    const box = page.getByLabel('Question', { exact: true });
    await box.fill('hello');
    await box.press('Enter');
    await page.locator(".ans p", { hasText: /^Hello! .* are \d+\/\d+ after/ }).waitFor();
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

  it('opens a finished match from the front page, plays it from the first ball, and goes back to the live one', async () => {
    const page = await open(width, height);
    await page.goto(BASE);
    await page.locator('.earlier a').first().click();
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

  it('never scrolls sideways', async () => {
    const page = await open(width, height);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the match itself').toBeLessThanOrEqual(0);
    for (const name of ['Insights', 'Scorecard', 'Predict', 'Chat']) {
      await tab(page, name);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
    }
    await page.goto(BASE);
    await page.locator('.world.up canvas').waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the front page').toBeLessThanOrEqual(0);
    await page.context().close();
  });
});

it('had no script errors in any of it', () => expect(errors).toEqual([]));
