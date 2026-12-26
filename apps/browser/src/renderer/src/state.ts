import { create } from 'zustand'
import {
  createTranslator,
  resolveLanguage,
  type BrowserSnapshot,
  type Language,
  type TabInfo,
} from '@orbit/shared'

export interface ToastState {
  id: number
  message: string
}

interface OrbitState {
  snapshot: BrowserSnapshot | null
  focusNonce: number
  toast: ToastState | null
  jumpOpen: boolean
  assistantOpen: boolean
  assistantFocusNonce: number
  assistantChatNonce: number
  voiceState: 'idle' | 'listening' | 'transcribing' | 'error'
  voiceMessage: string | null
  overlayCount: number
  setSnapshot: (snapshot: BrowserSnapshot) => void
  focusOmnibox: () => void
  notify: (message: string) => void
  dismissToast: (id: number) => void
  openJump: () => void
  closeJump: () => void
  toggleAssistant: () => void
  setAssistantOpen: (open: boolean) => void
  focusAssistant: () => void
  bumpAssistantChat: () => void
  setVoiceState: (
    state: 'idle' | 'listening' | 'transcribing' | 'error',
    message?: string | null,
  ) => void
  /** Reserve the content area for a chrome overlay (menus, dropdowns). */
  holdOverlay: () => () => void
}

let toastId = 0

export const useOrbit = create<OrbitState>((set, get) => ({
  snapshot: null,
  focusNonce: 0,
  toast: null,
  jumpOpen: false,
  assistantOpen: false,
  assistantFocusNonce: 0,
  assistantChatNonce: 0,
  voiceState: 'idle',
  voiceMessage: null,
  overlayCount: 0,
  setSnapshot: (snapshot) => set({ snapshot }),
  focusOmnibox: () => set((state) => ({ focusNonce: state.focusNonce + 1 })),
  notify: (message) => {
    const id = ++toastId
    set({ toast: { id, message } })
    setTimeout(() => {
      set((state) => (state.toast?.id === id ? { toast: null } : {}))
    }, 3200)
  },
  dismissToast: (id) => set((state) => (state.toast?.id === id ? { toast: null } : {})),
  openJump: () => set({ jumpOpen: true }),
  closeJump: () => set({ jumpOpen: false }),
  toggleAssistant: () =>
    set((state) => ({
      assistantOpen: !state.assistantOpen,
      assistantFocusNonce: state.assistantOpen
        ? state.assistantFocusNonce
        : state.assistantFocusNonce + 1,
    })),
  setAssistantOpen: (open) =>
    set((state) => ({
      assistantOpen: open,
      assistantFocusNonce: open ? state.assistantFocusNonce + 1 : state.assistantFocusNonce,
    })),
  focusAssistant: () => set((state) => ({ assistantFocusNonce: state.assistantFocusNonce + 1 })),
  bumpAssistantChat: () => set((state) => ({ assistantChatNonce: state.assistantChatNonce + 1 })),
  setVoiceState: (voiceState, voiceMessage = null) => set({ voiceState, voiceMessage }),
  holdOverlay: () => {
    set((state) => ({ overlayCount: state.overlayCount + 1 }))
    let released = false
    return () => {
      if (released) return
      released = true
      if (get().overlayCount === 0) return
      set((state) => ({ overlayCount: Math.max(0, state.overlayCount - 1) }))
    }
  },
}))

export function useLanguage(): Language {
  const preference = useOrbit((state) => state.snapshot?.settings.language ?? 'system')
  if (preference === 'system') return resolveLanguage(navigator.language)
  return preference
}

export function useT() {
  const language = useLanguage()
  return createTranslator(language)
}

export function activeTabOf(snapshot: BrowserSnapshot | null): TabInfo | null {
  if (!snapshot?.activeTabId) return null
  return snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId) ?? null
}

export function orbitTabsOf(snapshot: BrowserSnapshot | null): TabInfo[] {
  if (!snapshot) return []
  return snapshot.tabs.filter((tab) => tab.orbitId === snapshot.activeOrbitId)
}
