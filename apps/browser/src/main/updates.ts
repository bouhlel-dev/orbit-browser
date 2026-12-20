import { app } from 'electron'
import { autoUpdater } from 'electron-updater'

/**
 * Auto-update (Windows + GitHub Releases via electron-updater).
 * - Enabled only for packaged builds (and not e2e).
 * - Uses electron-builder publish config (GitHub) / app-update.yml.
 * - ORBIT_AUTO_UPDATE=0 disables checks. ORBIT_AUTO_UPDATE=1 forces enable (for testing packaged builds).
 */
export function setupUpdates(): void {
  if (process.env.ORBIT_E2E === '1') return
  if (process.env.ORBIT_AUTO_UPDATE === '0') return
  if (!app.isPackaged && process.env.ORBIT_AUTO_UPDATE !== '1') return

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  autoUpdater.on('error', (error) => {
    console.warn('[orbit] update error:', error?.message ?? String(error))
  })
  autoUpdater.on('checking-for-update', () => {
    console.log('[orbit] checking for updates')
  })
  autoUpdater.on('update-available', (info) => {
    console.log('[orbit] update available:', info?.version ?? 'unknown')
  })
  autoUpdater.on('update-not-available', () => {
    console.log('[orbit] no update available')
  })
  autoUpdater.on('update-downloaded', (info) => {
    console.log('[orbit] update downloaded; will install on quit:', info?.version ?? 'unknown')
  })

  void autoUpdater.checkForUpdates().catch((error: unknown) => {
    console.warn('[orbit] update check failed:', String(error))
  })
}
