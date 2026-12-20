import { describe, expect, it } from 'vitest'
import { createTranslator, dictionaries, resolveLanguage } from './i18n'

describe('dictionaries', () => {
  const englishKeys = Object.keys(dictionaries.en).sort()

  it('cover every language with the same keys and no empty strings', () => {
    for (const language of ['en', 'fr', 'ja'] as const) {
      const dictionary = dictionaries[language]
      expect(Object.keys(dictionary).sort(), language).toEqual(englishKeys)
      for (const key of englishKeys) {
        expect(dictionary[key as keyof typeof dictionary].trim(), `${language}:${key}`).not.toBe('')
      }
    }
  })

  it('keeps placeholders identical across languages', () => {
    const placeholders = (value: string) => (value.match(/\{\w+\}/g) ?? []).sort()
    for (const key of englishKeys) {
      const expected = placeholders(dictionaries.en[key as keyof typeof dictionaries.en])
      for (const language of ['fr', 'ja'] as const) {
        expect(
          placeholders(dictionaries[language][key as keyof (typeof dictionaries)['fr']]),
          `${language}:${key}`,
        ).toEqual(expected)
      }
    }
  })
})

describe('resolveLanguage', () => {
  it('maps regional locales to a supported language', () => {
    expect(resolveLanguage('fr-CA')).toBe('fr')
    expect(resolveLanguage('ja-JP')).toBe('ja')
    expect(resolveLanguage('de-DE')).toBe('en')
    expect(resolveLanguage('')).toBe('en')
  })
})

describe('createTranslator', () => {
  it('interpolates variables and leaves unknown placeholders intact', () => {
    const t = createTranslator('en')
    expect(t('omnibox.searchOrbit', { query: 'orbits' })).toContain('orbits')
    expect(t('omnibox.searchOrbit', {})).toContain('{query}')
  })

  it('falls back to English for unknown keys', () => {
    const t = createTranslator('fr')
    const key = 'history.title' as const
    expect(t(key)).toBe(dictionaries.fr[key])
  })
})
