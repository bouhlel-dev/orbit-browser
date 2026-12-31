<p align="center">
  <img src="packages/ui-theme/assets/orbit-mark.svg" width="72" height="72" alt="Orbit logo" />
</p>

<h1 align="center">Orbit</h1>

<p align="center">A browser where everything orbits around you.</p>

<p align="center">
  <a href="https://github.com/bouhlel-dev/orbit-browser/releases/download/v0.2.0/Orbit-Setup-0.2.0-x64.exe">
    <img src="https://img.shields.io/badge/Download-Orbit%20for%20Windows-6750A4?style=for-the-badge&logo=github" alt="Download Orbit for Windows" />
  </a>
</p>

<p align="center">
  <sub>Windows x64 · unsigned NSIS installer · <a href="https://github.com/bouhlel-dev/orbit-browser/releases/latest">release notes and checksums</a></sub>
</p>

<p align="center">
  <sub><strong>v0.2.0</strong> is the AI/Orbito release. <a href="https://github.com/bouhlel-dev/orbit-browser/releases/tag/v0.1.1">v0.1.1</a> remains available as the previous stable (non-AI) release.</sub>
</p>

Orbit is a desktop browser built on Electron and Chromium. It replaces the
classic chrome with **Orbits** - colour-coded workspaces that keep tabs,
history and bookmarks in their own ring. The interface follows Material Design
3 with a generated, orbit-themed palette, and ships in English, French and
Japanese.

> **Status: v0.2.0 - Orbito AI + incognito + voice (Windows, unsigned).** Orbit
> ships an NSIS installer via GitHub Releases and uses `electron-updater` for
> packaged update checks. Code signing is not configured yet, so Windows may
> show an "unknown publisher" warning. macOS/Linux builds are still manual.

## Preview

<video src="https://github.com/bouhlel-dev/orbit-browser/raw/main/docs/media/demo.mp4" poster="https://github.com/bouhlel-dev/orbit-browser/raw/main/docs/media/01-home.png" controls width="100%"></video>

[Watch the MP4 demo](docs/media/demo.mp4) · [Animated GIF preview](docs/media/demo.gif)

All screenshots and the demo are captured in **Eclipse** (true-black) mode
from the real Electron shell with `pnpm --filter @orbit/browser media`.

![1. Home with Orbito - Eclipse](docs/media/01-home.png)

![2. Orbito assistant - Eclipse](docs/media/02-assistant.png)

![3. AI settings - Eclipse](docs/media/03-settings.png)

![4. Jump palette - Eclipse](docs/media/04-jump.png)

![5. Local search - Eclipse](docs/media/05-search.png)

![6. Shield - Eclipse](docs/media/06-shield.png)

![7. Incognito tab - Eclipse](docs/media/07-incognito.png)

## Highlights

- **Orbito, the in-browser assistant.** A Visi-powered character on Home that
  can navigate, open/close tabs, manage bookmarks/history, search, read page
  text, and click/type/scroll (with a Settings toggle). Bring your own key
  (Gemini or any OpenAI-compatible endpoint) or use offline demo mode. The API
  key stays in the main process via `safeStorage`.
- **Voice control.** Always-on mic listening with contiguous capture, VAD, and
  main-process transcription (Gemini BYOK for accuracy, Windows offline SAPI as
  a fallback). Voice language can follow the UI or be set explicitly.
- **Chromium engine, Orbit chrome.** Each tab is a real `WebContentsView`;
  Orbit never ships its own renderer engine.
- **Orbits (workspaces).** Six preset accents, ring markers in the rail,
  `Ctrl+1–6` switching, and a separate session partition per Orbit.
- **Incognito tabs.** Ephemeral `orbit-incognito` partition, no history or
  session restore writes, and data cleared when the last incognito tab closes.
- **Fast omnibox.** URL/file/search normalisation plus fuzzy ranking over
  history, bookmarks and open tabs. No network round-trip.
- **Jump palette.** `Ctrl+Space` finds a tab, bookmark or URL from anywhere.
- **Material Design 3.** Every colour is a generated M3 role - no hard-coded
  hex in the UI. Light, dark and true-black **Eclipse** themes.
- **Local data.** History, bookmarks, workspaces, settings and the session live
  in a local SQLite database (sql.js). Nothing leaves the machine.
- **Locked-down IPC.** Sandboxed renderers, context isolation, a strict
  channel allowlist and Zod validation on every payload.

## Requirements

- Node.js **22+** (developed on Node 24)
- pnpm **10** (`corepack enable && corepack prepare pnpm@10.15.0 --activate`)
- Windows, macOS or Linux with a desktop session (Electron needs a display)

## Quick start

```bash
pnpm install          # installs workspace packages and Electron
pnpm dev              # electron-vite dev server + Electron window
```

Production build and preview:

```bash
pnpm build            # bundle main, preload and renderer
pnpm start            # run the built app
```

Quality gates:

```bash
pnpm typecheck        # tsc for every package and app
pnpm test             # unit tests (shared, IPC contract, theme tokens)
pnpm e2e              # Playwright drives the real Electron app
pnpm format           # Prettier
pnpm icons            # regenerate SVG/PNG brand assets
```

If Electron's binary was skipped during install, run
`node node_modules/electron/install.js` and retry.

## Keyboard shortcuts

| Shortcut                                 | Action                   |
| ---------------------------------------- | ------------------------ |
| `Ctrl/Cmd+Space`                         | Open Jump                |
| `Ctrl/Cmd+L`, `F6`                       | Focus the omnibox        |
| `Ctrl/Cmd+T` / `Ctrl/Cmd+W`              | New tab / close tab      |
| `Ctrl/Cmd+Shift+N`                       | New incognito tab        |
| `Ctrl/Cmd+Shift+A`                       | Toggle Orbito assistant  |
| `Ctrl/Cmd+R` / `Ctrl/Cmd+Shift+R`        | Reload / hard reload     |
| `Ctrl/Cmd+H`                             | History                  |
| `Ctrl/Cmd+Shift+O`                       | Bookmarks                |
| `Ctrl/Cmd+,`                             | Settings                 |
| `Ctrl/Cmd+Tab` / `Ctrl/Cmd+Shift+Tab`    | Next / previous tab      |
| `Ctrl/Cmd+1–6`                           | Switch Orbit             |
| `Ctrl/Cmd++`, `Ctrl/Cmd+-`, `Ctrl/Cmd+0` | Zoom in / out / reset    |
| `Alt+←`, `Alt+→`                         | Back / forward           |
| `Enter` / `Ctrl/Cmd+Enter` in omnibox    | Open here / in a new tab |
| `F12`, `Ctrl/Cmd+Shift+I/J`              | Developer tools          |

Shortcuts are resolved from one shared map: the chrome renderer handles them
when the UI has focus, and the main process handles them when a web view does.

## Repository layout

```
apps/browser            Electron app (main, preload, React chrome renderer)
  src/main              window, TabManager, SQLite store, validated IPC, AI/STT
  src/renderer          Orbit UI (React 19 + zustand)
  tests/e2e             Playwright suite against the packaged entry
packages/core           Rust-backed URL/omnibox core with JS fallback
packages/shared         URL/omnibox/i18n/commands, shared types
packages/ipc-contract   Zod schemas + the typed preload bridge
packages/ui-theme       M3 tokens, themes, fonts, logo and primitives
scripts/generate-icons  dependency-free SVG/PNG asset generator
docs/design.md          design, architecture and security notes
docs/media/             screenshots + demo video
BENCHMARKS.md           measured budgets
```

The wider monorepo (`apps/search-web`, `crates/*`, `services/*`, `eval/`,
`deploy/`, `tests/*`) hosts the Rust core and future search/adblock milestones.

## Current status

- **M1 shell:** Electron main/preload/renderer, native `WebContentsView` tabs, omnibox, history/bookmarks, workspaces (Orbits), themes, i18n, security baseline, e2e harness.
- **M2 core:** Rust core crate (`crates/orbit-core`) for URL/query parsing, ranking, and token index + napi-rs bridge scaffold (`crates/orbit-napi`) and JS wrapper/fallback (`@orbit/core`).
- **M3 Shield:** local ad/tracker blocking (bundled filter lists), per-site Shield controls/stats, and permission prompts with remembered per-origin decisions.
- **M4 local search:** in-memory local index over history/bookmarks/open tabs; omnibox suggestions and `orbit://search` use local matches.
- **M5 Orbit Search slice:** search service (`services/search`) with a local crawler/index pipeline (SQLite store, robots/politeness, freshness, enqueue API) + search web app (`apps/search-web`); browser can fetch web-index results via validated IPC with safe fallback.
- **M6 packaging/releases:** electron-builder config/scripts, unsigned Windows NSIS installer, GitHub Releases publishing, `electron-updater`, release checklist.
- **AI/Orbito (v0.2.0):** in-browser Visi assistant with browser tool control, offline demo mode, Gemini/OpenAI-compatible BYOK, continuous voice listening + main-process STT, and incognito tabs. `v0.1.1` remains the previous stable non-AI release.

## Known limits

- Search crawler/index is a minimal local pipeline (polite single-process); not a distributed web-scale crawler yet.
- No code signing/notarization yet; Windows installers are unsigned and may trigger SmartScreen warnings.
- macOS/Linux release artifacts are not published automatically.
- Native Rust N-API build needs a Windows `libnode` import library on this machine; JS fallback is active.
- Windows offline speech recognition (SAPI) is a low-accuracy fallback; Gemini BYOK is the accurate voice path.
- No extensions, sync, downloads UI, tab groups, profiles, or crash reporting.

## Security posture

- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, and a
  preload that exposes a minimal typed bridge.
- Strict CSP in the chrome renderer; web content runs only in its own view.
- Every `invoke` is checked against a Zod schema and the sending window; there
  is no `ipcMain.on` wildcard surface.
- Web tabs use `persist:orbit-<id>` partitions; navigation is restricted to
  `http(s)` (plus `orbit:` internally), and permission requests are denied.
- AI API keys are stored via `safeStorage` in the main process and never sent
  to renderer snapshots.

See [docs/design.md](docs/design.md) for the full model and
[BENCHMARKS.md](BENCHMARKS.md) for measured numbers.

## Search service (M5)

```bash
pnpm --filter @orbit/search-service dev
pnpm --filter @orbit/search-web dev
```

The browser queries `http://127.0.0.1:4174` by default (`ORBIT_SEARCH_API` overrides).

## Packaging (M6 scaffold)

```bash
pnpm --filter @orbit/browser pack      # unpacked build
pnpm --filter @orbit/browser dist:win  # Windows NSIS installer (unsigned unless configured)
```

On Windows, releases are published on
[GitHub Releases](https://github.com/bouhlel-dev/orbit-browser/releases/latest)
and packaged builds check for updates with `electron-updater`. Set
`ORBIT_AUTO_UPDATE=0` to disable update checks. Signing is not configured in this
repo; set `WINDOWS_CSC_LINK` and `WINDOWS_CSC_KEY_PASSWORD` in CI to enable it.

## License

MIT.
