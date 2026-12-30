import { expect, test, type Browser, type Page } from '@playwright/test';
import { deflateSync } from 'node:zlib';

const shots = process.env.SHOTS;
const URL = 'http://localhost:5199';

/** A small real PNG, so the app's content check passes. */
function png(w = 240, h = 160) {
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return ~c >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const body = Buffer.concat([Buffer.from(t), d]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(d.length); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const rows = Buffer.concat(Array.from({ length: h }, (_, y) => Buffer.from([0, ...Array.from({ length: w }, (_, x) => [240 - y / 3, 130 + x / 4, 150 + y / 3].map(Math.round)).flat()])));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

async function login(browser: Browser, who: string, size: { width: number; height: number }) {
  const page = await (await browser.newContext({ viewport: size, permissions: ['microphone', 'camera'] })).newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.getByLabel('Email').fill(`${who}@olw.test`);
  await page.getByLabel('Password', { exact: true }).fill('testing123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('welcome to Our Little World');
  return Object.assign(page, { errors });
}
const go = (p: Page, name: string) => p.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('link', { name }).click();
const snap = async (p: Page, name: string) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${name}.png` }); } };
const write = async (p: Page, text: string) => { await p.getByRole('textbox', { name: 'Message' }).fill(text); await p.getByRole('button', { name: 'Send' }).click(); await expect(p.getByRole('log').getByText(text).last()).toBeVisible(); };

test('Arvin and Saba use the whole app together', async ({ browser }) => {
  test.setTimeout(150_000);
  const arvin = await login(browser, 'arvin', { width: 1280, height: 850 });
  const saba = await login(browser, 'saba', { width: 390, height: 844 });
  await expect(arvin.getByRole('heading', { level: 1 })).toHaveText('Hey Arvin, welcome to Our Little World ❤️');
  await expect(saba.getByRole('heading', { level: 1 })).toHaveText('Hey Saba, welcome to Our Little World ❤️');

  // Chat both ways, with reply, reaction, edit, receipts, search and delete.
  await go(arvin, 'Chat');
  await write(arvin, 'Good morning, Saba. Did you sleep well?');
  await expect(saba.getByText('Good morning, Saba.')).toBeVisible();
  await go(saba, 'Chat');
  await write(saba, 'Like a baby. I dreamed about the sea 🌊');
  await expect(arvin.getByRole('log').getByText('I dreamed about the sea')).toBeVisible();
  await expect(arvin.getByLabel('Read', { exact: true }).first()).toBeVisible();
  await arvin.getByRole('button', { name: 'Message options' }).last().click();
  await arvin.getByRole('button', { name: 'React ❤️' }).click();
  await expect(saba.getByLabel('Reactions: ❤️')).toBeVisible();
  await arvin.getByRole('button', { name: 'Message options' }).last().click();
  await arvin.getByRole('button', { name: 'Reply' }).click();
  await write(arvin, 'Then we shuold go. Cox\'s Bazar, you and me.');
  await arvin.getByRole('button', { name: 'Message options' }).last().click();
  await arvin.getByRole('button', { name: 'Edit' }).click();
  await arvin.getByRole('textbox', { name: 'Message' }).fill("Then we should go. Cox's Bazar, you and me.");
  await arvin.getByRole('button', { name: 'Save edit' }).click();
  await expect(saba.getByText('Then we should go.')).toBeVisible();
  await expect(saba.getByText('edited')).toBeVisible();

  // Photo, document and voice message.
  const chooser = arvin.waitForEvent('filechooser');
  await arvin.getByRole('button', { name: 'Attach a file' }).click();
  await arvin.getByRole('button', { name: 'Photo or video' }).click();
  await (await chooser).setFiles({ name: 'sea.png', mimeType: 'image/png', buffer: png() });
  await expect(saba.getByAltText('sea.png')).toBeVisible();
  await saba.getByRole('button', { name: 'Record a voice message' }).click();
  await saba.waitForTimeout(1500);
  await saba.getByRole('button', { name: 'Send recording' }).click();
  await arvin.getByRole('button', { name: /Voice message/ }).click();
  await expect(arvin.locator('audio')).toBeVisible();
  await expect.poll(() => arvin.locator('audio').evaluate((a: HTMLAudioElement) => a.error?.code ?? a.readyState)).toBeGreaterThan(1);
  const bad = arvin.waitForEvent('filechooser');
  await arvin.getByRole('button', { name: 'Attach a file' }).click();
  await arvin.getByRole('button', { name: 'Photo or video' }).click();
  await (await bad).setFiles({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('not an image') });
  await expect(arvin.getByText('is not what its name says')).toBeVisible();
  await saba.getByRole('textbox', { name: 'Message' }).pressSequentially('Yes please');
  await expect(arvin.getByText('Saba is typing…')).toBeVisible();
  await snap(arvin, 'chat-desktop');
  await snap(saba, 'chat-mobile');
  await saba.getByRole('button', { name: 'Send' }).click();
  await arvin.getByRole('button', { name: 'Search messages' }).click();
  await arvin.getByRole('searchbox').fill('sea');
  await expect(arvin.getByText('2 messages found')).toBeVisible();
  await arvin.getByRole('button', { name: 'Close search' }).click();
  await write(arvin, 'oops');
  await expect(saba.getByText('oops')).toBeVisible();
  await arvin.getByRole('button', { name: 'Message options' }).last().click();
  await arvin.getByRole('button', { name: 'Delete' }).click();
  await arvin.getByRole('button', { name: 'Delete message' }).click();
  await expect(saba.getByText('oops')).toBeHidden();
  await expect(saba.getByText('Message deleted')).toBeVisible();

  // Verify devices with matching safety numbers.
  await arvin.getByRole('link', { name: 'Not verified' }).click();
  await saba.getByRole('link', { name: 'Not verified' }).click();
  await arvin.getByRole('button', { name: 'Verify' }).click();
  await saba.getByRole('button', { name: 'Verify' }).click();
  const [one, two] = await Promise.all([arvin, saba].map((p) => p.getByTestId('safety-number').innerText()));
  expect(one).toBe(two);
  await snap(saba, 'verify-mobile');
  await arvin.getByRole('button', { name: 'The numbers match' }).click();
  await saba.getByRole('button', { name: 'The numbers match' }).click();
  await expect(arvin.getByText('Verified', { exact: true })).toBeVisible();

  // Memory.
  await go(arvin, 'Memories');
  await snap(arvin, 'memories-empty');
  const photo = arvin.waitForEvent('filechooser');
  await arvin.getByRole('button', { name: 'Add a photo' }).click();
  await (await photo).setFiles({ name: 'us.png', mimeType: 'image/png', buffer: png(300, 300) });
  await arvin.getByLabel('Caption').fill('Our first sunset');
  await arvin.getByLabel('Album (optional)').fill('Together');
  await arvin.getByRole('button', { name: 'Save memory' }).click();
  await go(saba, 'Memories');
  await saba.getByRole('button', { name: /Our first sunset/ }).click();
  await saba.getByRole('button', { name: 'Favourite', exact: true }).click();
  await saba.getByRole('button', { name: 'Close' }).click();
  await expect(arvin.getByRole('img', { name: 'Favourite', exact: true })).toBeVisible();

  // Notes: one for now, one for later, one open-when.
  await go(arvin, 'Love Notes');
  const note = async (text: string, fill: () => Promise<void>) => {
    await arvin.getByRole('button', { name: 'Write a note' }).click();
    await arvin.getByLabel('Your note').fill(text);
    await fill();
    await arvin.getByRole('button', { name: 'Send note' }).click();
    await expect(arvin.getByRole('dialog')).toBeHidden();
  };
  await note('You make the small days feel big.', async () => void (await arvin.getByLabel('Title (optional)').fill('For an ordinary day')));
  await note('Not yet!', async () => { await arvin.getByLabel('When can it be opened?').selectOption('later'); await arvin.getByLabel('Date and time (Dhaka)').fill('2099-02-14T09:00'); });
  await note('Call me. Any hour.', async () => { await arvin.getByLabel('When can it be opened?').selectOption('when'); await arvin.getByLabel('Open when', { exact: true }).fill('you miss me'); });
  await go(saba, 'Love Notes');
  await expect(saba.getByRole('button', { name: /Something is waiting for you/ })).toBeDisabled();
  await snap(saba, 'notes-mobile');
  await saba.getByRole('button', { name: /For an ordinary day/ }).click();
  await expect(saba.getByText('You make the small days feel big.')).toBeVisible();
  await snap(saba, 'note-open');
  await saba.getByRole('button', { name: 'Close' }).click();
  await expect(arvin.getByRole('button', { name: /For an ordinary day.*Opened/ })).toBeVisible();

  // Dates and moods.
  await go(arvin, 'Home');
  await arvin.getByRole('link', { name: 'All dates' }).click();
  await arvin.getByRole('button', { name: 'Add a date' }).click();
  await arvin.getByLabel('What is it?').fill("Saba's birthday");
  await arvin.getByLabel('Date', { exact: true }).fill('2001-03-08');
  await arvin.getByRole('button', { name: 'Save date' }).click();
  await go(saba, 'Home');
  await expect(saba.getByText("Saba's birthday")).toBeVisible();
  await saba.getByRole('button', { name: /How are you/ }).click();
  await saba.getByRole('button', { name: 'Missing you' }).click();
  await go(arvin, 'Home');
  await expect(arvin.getByText('Missing you')).toBeVisible();
  await arvin.waitForTimeout(1300);
  await snap(arvin, 'home-desktop');
  if (shots) await saba.screenshot({ path: `${shots}/home-mobile.png`, fullPage: true });

  // History survives a reload. Themes and phone layout hold up.
  await saba.reload();
  await go(saba, 'Chat');
  await expect(saba.getByText('Like a baby.').first()).toBeVisible();
  await go(saba, 'Profile');
  await saba.getByRole('button', { name: 'dark' }).click();
  await snap(saba, 'profile-dark');
  await go(saba, 'Chat');
  await snap(saba, 'chat-dark');
  for (const route of ['', 'chat', 'memories', 'notes', 'profile', 'profile/devices', 'dates', 'moods']) {
    await saba.goto(`${URL}/#/${route}`);
    await saba.setViewportSize({ width: 340, height: 700 });
    expect(await saba.evaluate(() => document.documentElement.scrollWidth - innerWidth), route).toBeLessThanOrEqual(0);
  }

  // Backup, then erase, then restore with the code.
  await go(saba, 'Profile');
  await saba.getByRole('button', { name: 'Backup and recovery' }).click();
  await saba.getByRole('button', { name: 'Create a backup' }).click();
  const code = await saba.getByText(/^([A-Z0-9]{4}-){5}[A-Z0-9]{4}$/).innerText();
  await saba.getByRole('button', { name: 'I have written it down' }).click();
  await saba.getByRole('button', { name: 'Log out and erase this device' }).click();
  await saba.getByRole('button', { name: 'Erase and log out' }).click();
  await expect(saba.getByRole('button', { name: 'Log in' })).toBeVisible();
  await saba.getByLabel('Email').fill('saba@olw.test');
  await saba.getByLabel('Password', { exact: true }).fill('testing123');
  await saba.getByRole('button', { name: 'Log in' }).click();
  await go(saba, 'Chat');
  await expect(saba.getByText('Your conversation starts here')).toBeVisible();
  await go(saba, 'Profile');
  await saba.getByRole('button', { name: 'Backup and recovery' }).click();
  await saba.getByLabel('Recovery code').fill(code);
  await saba.getByRole('button', { name: 'Restore history' }).click();
  await expect(saba.getByText('Your history is back.')).toBeVisible();
  await go(saba, 'Chat');
  await expect(saba.getByText('Like a baby.').first()).toBeVisible();

  // Arvin must approve the new device before anything flows.
  await expect(arvin.getByText('needs your attention')).toBeVisible();
  await snap(arvin, 'home-warning');
  await arvin.getByText('needs your attention').click();
  await arvin.getByRole('button', { name: 'Approve', exact: true }).click();
  await arvin.getByRole('button', { name: 'Approve device' }).click();
  await go(arvin, 'Chat');
  await write(arvin, 'Welcome back');
  await expect(saba.getByText('Welcome back')).toBeVisible();
  expect(arvin.errors.concat(saba.errors)).toEqual([]);
});

test('login problems and strangers are handled', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 850 } })).newPage();
  await page.goto(URL);
  await snap(page, 'login-desktop');
  await page.getByRole('button', { name: 'Forgot password' }).click();
  await expect(page.getByRole('alert')).toContainText('Type your email first');
  await page.getByLabel('Email').fill('eve@olw.test');
  await page.getByLabel('Password', { exact: true }).fill('wrong');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('That email and password do not match.');
  await page.getByLabel('Password', { exact: true }).fill('testing123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByText('This world is private')).toBeVisible();
});

test('a second tab does not touch the same keys', async ({ browser }) => {
  const page = await login(browser, 'arvin', { width: 900, height: 700 });
  const second = await page.context().newPage();
  await second.goto(URL);
  await expect(second.getByText('Open somewhere else')).toBeVisible();
});

test('the production build installs and opens offline', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto('http://localhost:5198');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => caches.keys().then((k) => k.length))).toBe(1);
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const manifest = await page.evaluate(async () => (await (await fetch('./manifest.webmanifest')).json()) as { icons: { src: string }[] });
  expect(manifest.icons.length).toBeGreaterThan(1);
  expect(problems).toEqual([]);
});
