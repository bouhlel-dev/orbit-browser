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
  await expect(page.getByTestId('assistant-presence')).toBeVisible()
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
  await expect(page.locator('.page__title, .search-page__title').first()).toContainText(
    /Orbit Search|Orbit/i,
  )
  await expect(page.locator('.search-result__title', { hasText: 'MDN Web Docs' })).toBeVisible({
    timeout: 5_000,
  })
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
  </body></html>`
  const server: Server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(html)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const port = (server.address() as { port: number }).port
  const origin = `http://127.0.0.1:${port}`
  try {
    await page.evaluate((url) => window.orbit.omnibox.open(url), `${origin}/`)
    const prompt = page.locator('.permission-prompt')
    await expect(prompt).toBeVisible({ timeout: 10_000 })
    await expect(prompt).toContainText(/geolocation|location/i)
    await prompt.getByRole('checkbox').check()
    await prompt.locator('.permission-prompt__actions .m3-button--filled').click()
    await expect(prompt).toHaveCount(0)

    // Permission should be remembered for this site; Shield panel should show it and allow reset.
    await page.getByRole('button', { name: 'Shield', exact: true }).click()
    const shield = page.locator('.shield-popover')
    await expect(shield).toBeVisible({ timeout: 5_000 })
    const permRow = shield.locator('.shield-row', { hasText: /geolocation|location/i })
    await expect(permRow).toBeVisible({ timeout: 5_000 })
    await expect(permRow).toContainText('allow')
    await shield.getByRole('button', { name: 'Reset this site', exact: true }).click()
    await expect(shield.locator('.shield-row', { hasText: /geolocation|location/i })).toHaveCount(0)
    await page.getByRole('button', { name: 'Shield', exact: true }).click()
    await expect(shield).toHaveCount(0)
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('shows permission prompt for deny+remember and records decision', async () => {
  const html = `<!doctype html><html><head><title>Perm Deny</title></head><body>
    <button id="geo" onclick="navigator.geolocation.getCurrentPosition(()=>{},()=>{},{timeout:1000})">geo</button>
    <script>setTimeout(()=>document.getElementById('geo').click(), 300)</script>
  </body></html>`
  const server: Server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(html)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const port = (server.address() as { port: number }).port
  const origin = `http://127.0.0.1:${port}`
  try {
    await page.evaluate((url) => window.orbit.omnibox.open(url), `${origin}/`)
    const prompt = page.locator('.permission-prompt')
    await expect(prompt).toBeVisible({ timeout: 10_000 })
    await expect(prompt).toContainText(/geolocation|location/i)
    await prompt.getByRole('checkbox').check()
    await prompt.getByRole('button', { name: 'Deny', exact: true }).click()
    await expect(prompt).toHaveCount(0)

    const shield = page.locator('.shield-popover')
    if (await shield.isVisible().catch(() => false)) {
      await page.getByRole('button', { name: 'Shield', exact: true }).click()
      await expect(shield).toHaveCount(0)
    }
    await page.getByRole('button', { name: 'Shield', exact: true }).click()
    await expect(shield).toBeVisible({ timeout: 5_000 })
    const permRow = shield.locator('.shield-row', { hasText: /geolocation|location/i })
    await expect(permRow).toBeVisible({ timeout: 5_000 })
    await expect(permRow).toContainText('deny')
    await page.getByRole('button', { name: 'Shield', exact: true }).click()
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('opens the assistant panel and exposes AI settings with mode toggle and character picker', async () => {
  await page.evaluate(() =>
    window.orbit.settings.update({
      aiMode: 'demo',
      aiCharacter: 'lantern',
      aiPageInteraction: true,
    }),
  )
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  const character = page.locator('.assistant-presence__character')
  await character.click()
  await expect(character).toHaveClass(/is-reacting-odd/)
  await expect(character).toHaveAttribute('data-mood', 'calm')
  await character.click()
  await expect(character).toHaveClass(/is-reacting-even/)
  await expect(character).toHaveAttribute('data-mood', 'calm')
  await character.click()
  await expect(character).toHaveClass(/is-reacting-odd/)
  await expect(character).toHaveAttribute('data-mood', 'delighted')
  for (let i = 0; i < 4; i++) await character.click({ force: true })
  await expect(character).toHaveAttribute('data-mood', 'deflated')
  for (let i = 0; i < 6; i++) await character.click({ force: true })
  await expect(character).toHaveAttribute('data-mood', 'angry')
  await expect(page.getByTestId('assistant-panel')).toHaveCount(0)

  await page.evaluate(() => window.orbit.commands.run('toggle-assistant'))
  const panel = page.getByTestId('assistant-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('.assistant__title')).toHaveText('Orbito')
  await expect(panel.locator('.assistant__avatar')).toBeVisible()

  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await expect(page.getByTestId('assistant-new-chat')).toBeVisible()
  await page.evaluate(() => window.orbit.ai.ask('hello'))
  await expect
    .poll(() => page.evaluate(() => window.orbit.ai.history().then((m) => m.length)))
    .toBeGreaterThan(0)
  await page.getByTestId('assistant-new-chat').click()
  await expect
    .poll(() => page.evaluate(() => window.orbit.ai.history().then((m) => m.length)))
    .toBe(0)
  await expect(panel).toBeVisible()

  await page.evaluate(() => window.orbit.tabs.create({ url: 'orbit://settings', activate: true }))
  const aiSettings = page.getByTestId('ai-settings')
  await expect(aiSettings).toBeVisible()
  await expect(
    page.getByTestId('ai-mode').locator('[role="radio"][aria-checked="true"]'),
  ).toHaveText('Offline demo')

  await page.getByTestId('ai-character').selectOption('sprout')
  await expect
    .poll(() => page.evaluate(() => window.orbit.getState().then((s) => s.settings.aiCharacter)))
    .toBe('sprout')

  await page.getByTestId('ai-mode').getByRole('radio', { name: 'BYOK model' }).click()
  await expect
    .poll(() => page.evaluate(() => window.orbit.ai.status().then((s) => s.mode)))
    .toBe('byok')
  await expect(page.getByTestId('ai-provider')).toContainText('gemini')
  await page.getByTestId('ai-provider').selectOption('gemini')
  await expect
    .poll(() => page.evaluate(() => window.orbit.getState().then((s) => s.settings.aiModel)))
    .toBe('gemini-2.5-flash')

  await page.getByTestId('ai-page-interaction').uncheck()
  await expect
    .poll(() =>
      page.evaluate(() => window.orbit.getState().then((s) => s.settings.aiPageInteraction)),
    )
    .toBe(false)

  const voiceLanguage = aiSettings.getByRole('radiogroup', { name: 'Voice language' })
  await voiceLanguage.getByRole('radio', { name: 'Français' }).click()
  await expect
    .poll(() =>
      page.evaluate(() => window.orbit.getState().then((s) => s.settings.aiVoiceLanguage)),
    )
    .toBe('fr')
  await voiceLanguage.getByRole('radio', { name: 'Same as interface' }).click()

  // Restore defaults for the following demo tool tests.
  await page.evaluate(() =>
    window.orbit.settings.update({
      aiMode: 'demo',
      aiCharacter: 'lantern',
      aiPageInteraction: true,
    }),
  )
  await page.evaluate(() => window.orbit.ai.reset())
  await page.evaluate(() => window.orbit.commands.run('toggle-assistant'))
  await expect(page.getByTestId('assistant-panel')).toHaveCount(0)
})

test('runs offline demo browser tools and never exposes the API key in state', async () => {
  const secret = 'orb-e2e-secret-98765'
  const keyStatus = await page.evaluate((key) => window.orbit.ai.setApiKey(key), secret)
  expect(keyStatus).toEqual({ available: true, encrypted: expect.any(Boolean) })
  const state = await page.evaluate(() => window.orbit.getState())
  expect(JSON.stringify(state)).not.toContain(secret)
  await page.evaluate(() => window.orbit.ai.clearApiKey())

  const html = `<!doctype html><html><head><title>Assistant Test Page</title></head><body>
    <h1>Orbit assistant demo content</h1>
    <button id="signin" onclick="document.title='Signed in';document.getElementById('out').textContent='clicked'">Sign in</button>
    <input id="q" aria-label="Query" />
    <p id="out">idle</p>
  </body></html>`
  const server: Server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(html)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const port = (server.address() as { port: number }).port
  const origin = `http://127.0.0.1:${port}`

  try {
    const panel = page.getByTestId('assistant-panel')
    if (!(await panel.isVisible().catch(() => false))) {
      await page.evaluate(() => window.orbit.commands.run('toggle-assistant'))
    }
    await expect(panel).toBeVisible()

    await page.evaluate((url) => window.orbit.ai.ask(`open ${url}/`), origin)
    await expect(panel.locator('.assistant__message--assistant').last()).toContainText(
      `Opening ${origin}/`,
    )
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.orbit.getState().then((s) => s.tabs.find((t) => t.id === s.activeTabId)?.url),
        ),
      )
      .toContain(origin)

    await page.evaluate(() => window.orbit.ai.ask('read page'))
    await expect(panel.locator('.assistant__message--assistant').last()).toContainText(
      'Orbit assistant demo content',
    )

    await page.evaluate(() => window.orbit.ai.ask('click Sign in'))
    await expect(
      panel.locator('.assistant__chip', { hasText: 'Clicked page element' }),
    ).toBeVisible()

    await page.evaluate(() => window.orbit.ai.ask('type hello'))
    await expect(panel.locator('.assistant__message--assistant').last()).toContainText(
      'Typed “hello”',
    )

    await page.evaluate(() => window.orbit.settings.update({ aiPageInteraction: false }))
    await page.evaluate(() => window.orbit.ai.ask('click Sign in'))
    await expect(panel.locator('.assistant__message--assistant').last()).toContainText(/disabled/i)
  } finally {
    await page.evaluate(() => window.orbit.settings.update({ aiPageInteraction: true }))
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
})

test('creates an incognito tab that is isolated from history', async () => {
  await page.evaluate(() => window.orbit.commands.run('new-incognito-tab'))
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.orbit.getState().then((s) => {
          const active = s.tabs.find((tab) => tab.id === s.activeTabId)
          return {
            incognito: Boolean(active?.incognito),
            count: s.tabs.filter((tab) => tab.incognito).length,
          }
        }),
      ),
    )
    .toEqual({ incognito: true, count: 1 })

  await expect(page.locator('.titlebar__incognito')).toBeVisible()

  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.orbit.history
          .search('', 20, 0)
          .then((r) => r.items.some((i) => i.url.startsWith('orbit://home'))),
      ),
    )
    .toBe(false)

  const ids = await page.evaluate(() =>
    window.orbit.getState().then((s) => s.tabs.filter((t) => t.incognito).map((t) => t.id)),
  )
  for (const id of ids) await page.evaluate((tabId) => window.orbit.tabs.close(tabId), id)
  await expect
    .poll(() =>
      page.evaluate(() => window.orbit.getState().then((s) => s.tabs.some((t) => t.incognito))),
    )
    .toBe(false)
})

test('transcribes voice in the main process and keeps the voice control visible', async () => {
  const audioBase64 = await page.evaluate(() => {
    const samples = 16_000
    const wav = new Uint8Array(44 + samples * 2)
    const view = new DataView(wav.buffer)
    const ascii = (offset: number, text: string) => {
      for (let i = 0; i < text.length; i++) wav[offset + i] = text.charCodeAt(i)
    }
    ascii(0, 'RIFF')
    view.setUint32(4, 36 + samples * 2, true)
    ascii(8, 'WAVE')
    ascii(12, 'fmt ')
    view.setUint32(16, 16, true)
    view.setUint16(20, 1, true)
    view.setUint16(22, 1, true)
    view.setUint32(24, 16_000, true)
    view.setUint32(28, 32_000, true)
    view.setUint16(32, 2, true)
    view.setUint16(34, 16, true)
    ascii(36, 'data')
    view.setUint32(40, samples * 2, true)
    let binary = ''
    for (let i = 0; i < wav.length; i += 0x8000) {
      binary += String.fromCharCode(...wav.subarray(i, i + 0x8000))
    }
    return btoa(binary)
  })

  const result = await page.evaluate(
    (audio) => window.orbit.ai.transcribe(audio, 'en'),
    audioBase64,
  )
  expect(result).toEqual({ text: '', source: 'windows' })

  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  const voiceStatus = page.getByTestId('voice-status')
  await expect(voiceStatus).toBeVisible()
  await expect(page.getByTestId('assistant-presence')).toBeVisible()

  await page.evaluate(() => window.orbit.settings.update({ aiVoiceListening: false }))
  await expect(voiceStatus).toHaveText('Voice listening off')
  await page.evaluate(() => window.orbit.settings.update({ aiVoiceListening: true }))
  await expect.poll(() => voiceStatus.getAttribute('data-voice-state')).not.toBe('idle')
})

test('captures a shell screenshot', async () => {
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await expect(page.getByTestId('assistant-presence')).toBeVisible()
  await page.screenshot({ path: join(appRoot, 'test-results', 'shell-home.png') })
})
