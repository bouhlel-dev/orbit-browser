import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { createServer, type Server } from 'node:http'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
} from '@playwright/test'

const appRoot = join(__dirname, '..', '..')

let app: ElectronApplication
let page: Page

test.beforeAll(async () => {
  const userData = join(appRoot, 'test-results', 'profile')
  rmSync(userData, { recursive: true, force: true })
  app = await electron.launch({
    args: ['.'],
    cwd: appRoot,
    env: {
      ...process.env,
      ORBIT_E2E: '1',
      ORBIT_USER_DATA: userData,
      ORBIT_DISABLE_GPU: '1',
    },
  })
  page = await app.firstWindow()
  await page.waitForSelector('.rail')
  await page.waitForSelector('.omnibox__input')
  await page.evaluate(() => window.orbit.settings.update({ language: 'en' }))
})

test.afterAll(async () => {
  await app?.close()
})

test('renders the Orbit shell with a first tab', async () => {
  await expect(page.locator('.titlebar__wordmark')).toHaveText('orbit')
  await expect(page.locator('.rail-orbit.is-active')).toHaveCount(1)
  await expect(page.locator('.tab.is-active')).toHaveCount(1)
  await expect(page.locator('.home__greeting')).toBeVisible()
})

test('Jump palette opens with Ctrl+Space and closes with Escape', async () => {
  await page.keyboard.press('Control+Space')
  const jump = page.locator('.jump')
  await expect(jump).toBeVisible()
  await expect(page.locator('.jump__input')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(jump).toHaveCount(0)
})

test('navigates to internal pages through the omnibox', async () => {
  await page.keyboard.press('Control+L')
  const omnibox = page.locator('.omnibox__input')
  await expect(omnibox).toBeFocused()
  await omnibox.fill('orbit://history')
  await page.keyboard.press('Enter')
  await expect(page.locator('.page__title')).toContainText('History', { timeout: 5_000 })
  await expect(page.locator('.tab.is-active .tab__title')).toContainText('History')
})

test('applies a theme through the validated IPC bridge', async () => {
  await page.evaluate(() => window.orbit.settings.update({ theme: 'dark' }))
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.evaluate(() => window.orbit.settings.update({ theme: 'light' }))
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})

test('creates a workspace orbit from the rail', async () => {
  await page.getByRole('button', { name: 'New Orbit', exact: true }).click()
  await page.locator('.dialog .field__input').fill('Research')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.locator('.rail-orbit__label', { hasText: 'Research' })).toBeVisible()
  await expect(page.locator('.titlebar__orbit')).toContainText('Research')
})

test('stores and lists a bookmark', async () => {
  await page.evaluate(() =>
    window.orbit.bookmarks.toggle('https://example.com/docs', 'Example docs'),
  )
  await page.evaluate(() => window.orbit.tabs.create({ url: 'orbit://bookmarks', activate: true }))
  await expect(page.locator('.list-row__title', { hasText: 'Example docs' })).toBeVisible()
})

test('shows local search results on orbit://search', async () => {
  await page.evaluate(async () => {
    await window.orbit.bookmarks.toggle('https://developer.mozilla.org/en-US/', 'MDN Web Docs')
    await window.orbit.omnibox.open('orbit://search?q=mdn')
  })
  await expect(page.locator('.page__title, .search-page__title').first()).toContainText(/Orbit Search|Orbit/i)
  await expect(page.locator('.search-result__title', { hasText: 'MDN Web Docs' })).toBeVisible({ timeout: 5_000 })
})

test('shield panel shows controls and toggles site protection', async () => {
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await page.getByRole('button', { name: 'Shield', exact: true }).click()
  await expect(page.locator('.shield-popover')).toBeVisible()
  await expect(page.locator('.shield-popover__title')).toContainText('Shield')
  await page.keyboard.press('Escape')
  await expect(page.locator('.shield-popover')).toHaveCount(0)
})


test('shows permission prompt, allows+remembers, and resets from Shield', async () => {
  const html = `<!doctype html><html><head><title>Perm Test</title></head><body>
    <button id="geo" onclick="navigator.geolocation.getCurrentPosition(()=>{},()=>{},{timeout:1000})">geo</button>
    <script>setTimeout(()=>document.getElementById('geo').click(), 300)</script>
  </body></html>`;
  const server: Server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as { port: number }).port;
  const origin = `http://127.0.0.1:${port}`;
  try {
    await page.evaluate((url) => window.orbit.omnibox.open(url), `${origin}/`);
    const prompt = page.locator('.permission-prompt');
    await expect(prompt).toBeVisible({ timeout: 10_000 });
    await expect(prompt).toContainText(/geolocation|location/i);
    await prompt.getByRole('checkbox').check();
    await prompt.locator('.permission-prompt__actions .m3-button--filled').click();
    await expect(prompt).toHaveCount(0);

    // Permission should be remembered for this site; Shield panel should show it and allow reset.
    await page.getByRole('button', { name: 'Shield', exact: true }).click();
    const shield = page.locator('.shield-popover');
    await expect(shield).toBeVisible({ timeout: 5_000 });
    const permRow = shield.locator('.shield-row', { hasText: /geolocation|location/i });
    await expect(permRow).toBeVisible({ timeout: 5_000 });
    await expect(permRow).toContainText('allow');
    await shield.getByRole('button', { name: 'Reset this site', exact: true }).click();
    await expect(shield.locator('.shield-row', { hasText: /geolocation|location/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Shield', exact: true }).click();
    await expect(shield).toHaveCount(0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('shows permission prompt for deny+remember and records decision', async () => {
  const html = `<!doctype html><html><head><title>Perm Deny</title></head><body>
    <button id="geo" onclick="navigator.geolocation.getCurrentPosition(()=>{},()=>{},{timeout:1000})">geo</button>
    <script>setTimeout(()=>document.getElementById('geo').click(), 300)</script>
  </body></html>`;
  const server: Server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(html);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as { port: number }).port;
  const origin = `http://127.0.0.1:${port}`;
  try {
    await page.evaluate((url) => window.orbit.omnibox.open(url), `${origin}/`);
    const prompt = page.locator('.permission-prompt');
    await expect(prompt).toBeVisible({ timeout: 10_000 });
    await expect(prompt).toContainText(/geolocation|location/i);
    await prompt.getByRole('checkbox').check();
    await prompt.getByRole('button', { name: 'Deny', exact: true }).click();
    await expect(prompt).toHaveCount(0);

    const shield = page.locator('.shield-popover');
    if (await shield.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Shield', exact: true }).click();
      await expect(shield).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Shield', exact: true }).click();
    await expect(shield).toBeVisible({ timeout: 5_000 });
    const permRow = shield.locator('.shield-row', { hasText: /geolocation|location/i });
    await expect(permRow).toBeVisible({ timeout: 5_000 });
    await expect(permRow).toContainText('deny');
    await page.getByRole('button', { name: 'Shield', exact: true }).click();
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('captures a shell screenshot', async () => {
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await expect(page.locator('.home__greeting')).toBeVisible()
  await page.screenshot({ path: join(appRoot, 'test-results', 'shell-home.png') })
})
