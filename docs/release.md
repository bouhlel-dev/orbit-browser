# Orbit Release Checklist (M6 scaffold)

This checklist documents the intended release flow. Some steps require external credentials/infrastructure that are not stored in this repo.

## CI / automation (Windows + GitHub scaffold)
- `.github/workflows/ci.yml` runs typecheck/tests/build/e2e on Windows for pushes/PRs.
- `.github/workflows/release.yml` is a **manual/tag scaffold** for Windows packaging + GitHub Release draft.
- Target: **Windows (NSIS)** artifacts uploaded to GitHub Releases (draft on `v*` tags).
- The workflow is intentionally honest: it packages artifacts, but **signing and auto-update feed are only active when real credentials/feed are configured**.

## Build / verify
- [ ] `pnpm install`
- [ ] `pnpm typecheck`
- [ ] `pnpm test`
- [ ] `pnpm --filter @orbit/browser build`
- [ ] `pnpm e2e`
- [ ] `pnpm --filter @orbit/search-service build`
- [ ] `pnpm --filter @orbit/search-web build`

## Packaging
- [ ] `pnpm --filter @orbit/browser pack` (unpacked smoke test)
- [ ] `pnpm --filter @orbit/browser dist:win` (Windows installer)
- [ ] Verify app icon, name, version, and startup on a clean profile
- [ ] Smoke test: tabs, omnibox, orbit:// pages, Shield, local search, search service fallback

## Signing (requires external credentials)
Configure these only in trusted CI secrets (never commit certs/passwords):
- [ ] Windows code signing (electron-builder): `WINDOWS_CSC_LINK` (base64/pfx path per your CI secret strategy), `WINDOWS_CSC_KEY_PASSWORD`
- [ ] macOS Developer ID signing: `MACOS_CSC_LINK`, `MACOS_CSC_KEY_PASSWORD` (future)
- [ ] macOS notarization: `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` (future)
- [ ] Choose signing provider/policy (standard cert vs Azure Trusted Signing/etc.) and document the final pipeline

## Updates (Windows + GitHub, electron-updater)
- [x] App uses `electron-updater` (`apps/browser/src/main/updates.ts`) with GitHub publish config.
- [ ] Confirm `apps/browser/electron-builder.yml` publish owner/repo are correct (`bouhlel-dev/orbit-browser`).
- [ ] Push a version tag (`vX.Y.Z`) to trigger the release workflow / draft GitHub Release.
- [ ] Upload signed Windows artifacts to the GitHub Release (draft is created by workflow; signing requires secrets).
- [ ] Ensure the release contains the electron-updater metadata files (`latest.yml` / blockmap) alongside the installer.
- [ ] Install a signed packaged build, then publish a newer version and confirm update download/install on quit.
- [ ] `ORBIT_AUTO_UPDATE=0` disables checks; checks run only in packaged builds by default.

## Release
- [ ] Bump versions/changelog
- [ ] Tag release (`v*`)
- [ ] Confirm release workflow artifacts/installers
- [ ] Publish installers/artifacts
- [ ] Verify download links and checksums
