import type { OrbitBridge } from '@orbit/ipc-contract'

declare global {
  interface Window {
    orbit: OrbitBridge
  }
}

export {}
