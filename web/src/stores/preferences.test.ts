import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePreferencesStore } from './preferences'

describe('preferences store', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.className = ''
    setActivePinia(createPinia())
  })

  it('persists the existing localStorage keys', () => {
    const store = usePreferencesStore()
    store.compressToWebp = false
    store.webpQuality = 82
    store.watermarkContent = 'example'
    store.persist()

    expect(localStorage.getItem('ni_compressToWebp')).toBe('false')
    expect(localStorage.getItem('ni_webpQuality')).toBe('82')
    expect(localStorage.getItem('ni_watermarkContent')).toBe('example')
  })

  it('uses numeric defaults when no saved preference exists', () => {
    const store = usePreferencesStore()

    expect(store.webpQuality).toBe(95)
    expect(store.deleteDays).toBe(30)
  })

  it('applies dark and light themes using the shadcn class convention', () => {
    const store = usePreferencesStore()
    store.setTheme('dark')
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('nodeimage_theme')).toBe('dark')

    store.setTheme('light')
    expect(document.documentElement.classList.contains('dark')).toBe(false)
  })
})
