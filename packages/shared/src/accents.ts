/** Orbit's accent palette: the seed colour plus six workspace presets. */

export const SEED_COLOR = '#5B4BD6'

export interface WorkspaceAccent {
  id: string
  name: string
  seed: string
}

/** Six presets, chosen deep enough to pass AA as text on their surface. */
export const workspaceAccents: WorkspaceAccent[] = [
  { id: 'nova', name: 'Nova', seed: '#5B4BD6' },
  { id: 'ember', name: 'Ember', seed: '#B5521B' },
  { id: 'tide', name: 'Tide', seed: '#00696B' },
  { id: 'bloom', name: 'Bloom', seed: '#A03A6B' },
  { id: 'grove', name: 'Grove', seed: '#3E6B2C' },
  { id: 'comet', name: 'Comet', seed: '#215FA6' },
]

export function accentById(id: string): WorkspaceAccent {
  return workspaceAccents.find((accent) => accent.id === id) ?? workspaceAccents[0]!
}
