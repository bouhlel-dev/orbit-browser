import { mkdirSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { _electron as electron } from '@playwright/test'

const appRoot = join(import.meta.dirname, '..')
const repoRoot = join(appRoot, '..', '..')
const mediaDir = join(repoRoot, 'docs', 'media')
const framesDir = join(appRoot, 'test-results', 'demo-frames')
const userData = join(appRoot, 'test-results', 'media-profile')

rmSync(userData, { recursive: true, force: true })
rmSync(framesDir, { recursive: true, force: true })
mkdirSync(mediaDir, { recursive: true })
mkdirSync(framesDir, { recursive: true })

const app = await electron.launch({
  args: ['.'],
  cwd: appRoot,
  env: {
    ...process.env,
    ORBIT_E2E: '1',
    ORBIT_USER_DATA: userData,
    ORBIT_DISABLE_GPU: '1',
  },
})

let frame = 0
const hold = async (page, ms = 700, frames = 1) => {
  const step = Math.max(1, Math.round(ms / frames))
  for (let i = 0; i < frames; i++) {
    await page.waitForTimeout(step)
    const name = String(++frame).padStart(4, '0') + '.png'
    await page.screenshot({ path: join(framesDir, name), animations: 'disabled' })
  }
}

try {
  const page = await app.firstWindow()
  await page.waitForSelector('.rail')
  await page.waitForSelector('.omnibox__input')

  await page.evaluate(async () => {
    await window.orbit.settings.update({ language: 'en', theme: 'eclipse' })
    const bookmarks = [
      ['https://developer.mozilla.org/en-US/', 'MDN Web Docs'],
      ['https://www.rust-lang.org/', 'The Rust Programming Language'],
      ['https://m3.material.io/', 'Material Design 3'],
      ['https://github.com/bouhlel-dev/orbit-browser', 'Orbit on GitHub'],
    ]
    for (const [url, title] of bookmarks) await window.orbit.bookmarks.toggle(url, title)
    await window.orbit.orbits.create('Study', 'tide')
  })

  const shot = async (name, settle = 650) => {
    await page.waitForTimeout(settle)
    const theme = await page.evaluate(() => document.documentElement.dataset.theme)
    if (theme !== 'eclipse') throw new Error(`${name} captured in ${theme} mode, expected eclipse`)
    await page.screenshot({ path: join(mediaDir, name), animations: 'disabled' })
    console.log(`captured ${name} (${theme})`)
  }

  // --- Screenshots ---
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await page.waitForSelector('.assistant-presence')
  await shot('01-home.png')

  // Assistant panel open with a demo response
  await page.evaluate(() => window.orbit.commands.run('toggle-assistant'))
  await page.waitForSelector('[data-testid="assistant-panel"]')
  await page.locator('.assistant__input').fill('open wikipedia')
  await page.locator('.assistant__input').press('Enter')
  await page.waitForTimeout(1200)
  await shot('02-assistant.png')

  // Settings with AI controls
  await page.evaluate(() => window.orbit.omnibox.open('orbit://settings'))
  await page.waitForSelector('[data-testid="ai-settings"]')
  await shot('03-settings.png')

  // Jump palette
  await page.keyboard.press('Control+Space')
  await page.waitForSelector('.jump__input')
  await page.locator('.jump__input').fill('mdn')
  await page.waitForTimeout(400)
  await shot('04-jump.png')
  await page.keyboard.press('Escape')

  // Local search
  await page.evaluate(() => window.orbit.omnibox.open('orbit://search?q=mdn'))
  await page.waitForSelector('.search-result__title')
  await shot('05-search.png')

  // Shield
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await page.waitForSelector('.assistant-presence')
  await page.getByRole('button', { name: 'Shield', exact: true }).click()
  await page.waitForSelector('.shield-popover')
  await shot('06-shield.png')
  await page.keyboard.press('Escape')

  // Incognito tab
  await page.evaluate(() => window.orbit.commands.run('new-incognito-tab'))
  await page.waitForTimeout(500)
  await shot('07-incognito.png')

  // --- Video demo (whole app flow) ---
  console.log('recording demo flow...')
  frame = 0
  // reset to a clean starting point
  await page.evaluate(async () => {
    const snap = await window.orbit.getState()
    for (const t of snap.tabs.filter((x) => x.incognito)) await window.orbit.tabs.close(t.id)
    await window.orbit.orbits.activate('default')
    await window.orbit.omnibox.open('orbit://home')
  })
  await page.waitForSelector('.assistant-presence')
  // ensure assistant panel is closed
  if (await page.locator('[data-testid="assistant-panel"]').isVisible().catch(() => false)) {
    await page.evaluate(() => window.orbit.commands.run('toggle-assistant'))
    await page.waitForSelector('[data-testid="assistant-panel"]', { state: 'hidden' })
  }
  await hold(page, 1200, 3)

  // poke Orbito a few times
  const character = page.locator('.assistant-presence__character')
  await character.click()
  await hold(page, 500, 2)
  await character.click()
  await hold(page, 500, 2)
  await character.click()
  await hold(page, 900, 2)

  // open assistant and ask
  await page.evaluate(() => window.orbit.commands.run('toggle-assistant'))
  await page.waitForSelector('[data-testid="assistant-panel"]')
  await hold(page, 700, 2)
  await page.locator('.assistant__input').fill('search rust programming language')
  await hold(page, 700, 2)
  await page.locator('.assistant__input').press('Enter')
  await page.waitForTimeout(1200)
  await hold(page, 1200, 3)

  // close assistant and show search page
  await page.keyboard.press('Escape')
  await hold(page, 400, 1)
  await page.evaluate(() => window.orbit.omnibox.open('orbit://search?q=rust'))
  await page.waitForSelector('.search-result__title')
  await hold(page, 1200, 3)

  // jump palette
  await page.keyboard.press('Control+Space')
  await page.waitForSelector('.jump__input')
  await hold(page, 500, 1)
  await page.locator('.jump__input').fill('mdn')
  await page.waitForTimeout(400)
  await hold(page, 900, 2)
  await page.keyboard.press('Escape')
  await hold(page, 300, 1)

  // shield
  await page.evaluate(() => window.orbit.omnibox.open('orbit://home'))
  await page.waitForSelector('.assistant-presence')
  await page.getByRole('button', { name: 'Shield', exact: true }).click()
  await page.waitForSelector('.shield-popover')
  await hold(page, 1200, 3)
  await page.keyboard.press('Escape')

  // incognito
  await page.evaluate(() => window.orbit.commands.run('new-incognito-tab'))
  await page.waitForTimeout(500)
  await hold(page, 1200, 3)

  // settings
  await page.evaluate(() => window.orbit.omnibox.open('orbit://settings'))
  await page.waitForSelector('[data-testid="ai-settings"]')
  await hold(page, 1200, 3)

  // orbits
  await page.evaluate(async () => {
    await window.orbit.orbits.activate('work')
    await window.orbit.omnibox.open('orbit://home')
  })
  await page.waitForSelector('.assistant-presence')
  await hold(page, 1200, 3)
  await page.evaluate(async () => {
    await window.orbit.orbits.activate('default')
  })
  await hold(page, 800, 2)

  console.log(`captured ${frame} frames`)
} finally {
  await app.close()
}

// Encode video + gif
const ffmpeg = 'C:\\ffmpeg\\bin\\ffmpeg.exe'
const input = join(framesDir, '%04d.png')
const mp4 = join(mediaDir, 'demo.mp4')
const gif = join(mediaDir, 'demo.gif')
const palette = join(framesDir, 'palette.png')

const run = (args) => {
  const r = spawnSync(ffmpeg, args, { stdio: 'inherit' })
  if (r.status !== 0) throw new Error('ffmpeg failed: ' + args.join(' '))
}

run([
  '-y',
  '-framerate',
  '2.5',
  '-i',
  input,
  '-vf',
  'scale=1280:-2:flags=lanczos,format=yuv420p',
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-crf',
  '28',
  '-movflags',
  '+faststart',
  mp4,
])
run([
  '-y',
  '-framerate',
  '2.5',
  '-i',
  input,
  '-vf',
  'fps=10,scale=960:-1:flags=lanczos,palettegen',
  palette,
])
run([
  '-y',
  '-framerate',
  '2.5',
  '-i',
  input,
  '-i',
  palette,
  '-lavfi',
  'fps=10,scale=960:-1:flags=lanczos[x];[x][1:v]paletteuse',
  gif,
])
console.log('demo video/gif generated')
