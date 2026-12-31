# Changelog

## 0.2.0

- Orbito AI assistant: Visi character, browser tool control, offline demo mode, Gemini/OpenAI-compatible BYOK (key in main-process `safeStorage`).
- Voice control: contiguous mic capture, VAD, main-process STT (Gemini/Whisper-compatible + Windows SAPI fallback), and explicit voice language setting.
- Incognito tabs: ephemeral partition, no history/session restore writes, cleared on last incognito tab close.
- UX updates: Orbito reactions, `+` new-chat, mic toggle, AI settings, refreshed screenshots/demo.

## 0.1.1

- Windows + GitHub release wiring: electron-updater (GitHub Releases), unsigned NSIS packaging verified.
- Search/index hardening: crawler/store tests, index status IPC/UI, search relevance/dedupe improvements.
- Shield/permissions hardening: real permission allow+remember/reset e2e, reset clears remembered permissions.

## 0.1.0

- M1: Electron browser shell with WebContentsView tabs, omnibox, history/bookmarks, Orbits, themes, i18n, security baseline, e2e tests.
- M2: Rust core (URL/query/ranking/index) + napi bridge scaffold + JS fallback wrapper.
- M3: Local Shield ad/tracker blocking, per-site controls/stats, permission prompts.
- M4: Local in-memory search index for history/bookmarks/tabs; omnibox and orbit://search use local matches.
- M5: Minimal Orbit Search service (seed index API) + search web app; browser web-index IPC integration with fallback.
- M6: Packaging/update scaffolding (electron-builder, opt-in update feed), docs/release checklist, CI workflow.
