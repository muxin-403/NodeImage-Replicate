import { ref } from 'vue'
import { defineStore } from 'pinia'
import { api } from '@/lib/api'
import type { Branding } from '@/lib/types'

const defaults: Branding = {
  name: 'Nodeimage',
  subtitle: 'NodeSeek专用图床·克隆版',
  icon: '',
  registrationEnabled: false,
  uploadMaxFileBytes: 100 * 1024 * 1024,
}

export const useBrandingStore = defineStore('branding', () => {
  const branding = ref<Branding>({ ...defaults })
  const loaded = ref(false)

  async function load() {
    try {
      branding.value = { ...defaults, ...await api.branding() }
    } finally {
      loaded.value = true
    }
    return branding.value
  }

  function update(value: Partial<Branding>) {
    branding.value = { ...branding.value, ...value }
  }

  return { branding, loaded, load, update }
})
