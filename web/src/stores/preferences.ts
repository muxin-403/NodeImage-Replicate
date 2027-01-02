import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

const readBool = (key: string, fallback: boolean) => {
  const value = localStorage.getItem(key)
  return value === null ? fallback : value === 'true'
}

const readNumber = (key: string, fallback: number) => {
  const stored = localStorage.getItem(key)
  if (stored === null || stored === '') return fallback
  const value = Number(stored)
  return Number.isFinite(value) ? value : fallback
}

export type ThemeMode = 'light' | 'dark' | 'system'

export const usePreferencesStore = defineStore('preferences', () => {
  const compressToWebp = ref(readBool('ni_compressToWebp', true))
  const webpQuality = ref(readNumber('ni_webpQuality', 95))
  const autoWatermark = ref(readBool('ni_autoWatermark', false))
  const watermarkContent = ref(localStorage.getItem('ni_watermarkContent') || '')
  const autoCopyLink = ref(readBool('ni_autoCopyLink', false))
  const autoDelete = ref(readBool('ni_autoDelete', false))
  const deleteDays = ref(readNumber('ni_deleteDays', 30))
  const storedTheme = localStorage.getItem('nodeimage_theme')
  const theme = ref<ThemeMode>(storedTheme === 'dark' || storedTheme === 'system' ? storedTheme : 'light')

  const resolvedTheme = computed(() => theme.value === 'system'
    ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    : theme.value)

  function persist() {
    localStorage.setItem('ni_compressToWebp', String(compressToWebp.value))
    localStorage.setItem('ni_webpQuality', String(webpQuality.value))
    localStorage.setItem('ni_autoWatermark', String(autoWatermark.value))
    localStorage.setItem('ni_watermarkContent', watermarkContent.value)
    localStorage.setItem('ni_autoCopyLink', String(autoCopyLink.value))
    localStorage.setItem('ni_autoDelete', String(autoDelete.value))
    localStorage.setItem('ni_deleteDays', String(deleteDays.value))
  }

  function applyTheme() {
    document.documentElement.classList.toggle('dark', resolvedTheme.value === 'dark')
    document.documentElement.dataset.theme = resolvedTheme.value
  }

  function setTheme(value: ThemeMode) {
    theme.value = value
    localStorage.setItem('nodeimage_theme', value)
    applyTheme()
  }

  function cycleTheme() {
    setTheme(theme.value === 'light' ? 'dark' : theme.value === 'dark' ? 'system' : 'light')
  }

  function reset() {
    compressToWebp.value = true
    webpQuality.value = 95
    autoWatermark.value = false
    watermarkContent.value = ''
    autoCopyLink.value = false
    autoDelete.value = false
    deleteDays.value = 30
    persist()
  }

  return {
    compressToWebp,
    webpQuality,
    autoWatermark,
    watermarkContent,
    autoCopyLink,
    autoDelete,
    deleteDays,
    theme,
    resolvedTheme,
    persist,
    applyTheme,
    setTheme,
    cycleTheme,
    reset,
  }
})
