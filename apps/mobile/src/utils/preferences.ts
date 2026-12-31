import { Capacitor, registerPlugin } from '@capacitor/core'
import type { TPlatform } from 'shared/src/types/web3-posting'
import { LOCAL_POSTING_PLATFORMS } from 'shared/src/utils/requests/bsky'
import { ref } from 'vue'

type Theme = 'system' | 'light' | 'dark'
const key = 'localcrosspost.mobile-preferences'
const theme = ref<Theme>('system')
const rememberPlatforms = ref(false)
const selectedPlatforms = ref<TPlatform[]>([...LOCAL_POSTING_PLATFORMS])
const preferenceError = ref('')
const importUrl = ref('')
const importUsername = ref('')
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
const systemBars = registerPlugin<{
  setTheme (options: { dark: boolean }): Promise<void>
}>('SystemBars')

const applyTheme = () => {
  const dark =
    theme.value === 'dark' || (theme.value === 'system' && systemTheme.matches)
  document.documentElement.classList.toggle('dark', dark)
  document.body.classList.toggle('dark', dark)
  document.body.classList.toggle('light', !dark)
  if (Capacitor.getPlatform() === 'android') {
    void systemBars.setTheme({ dark }).catch((error: unknown) => {
      console.error('Could not update the status bar theme', error)
      preferenceError.value = 'Could not update the status bar theme.'
    })
  }
}

try {
  const saved = JSON.parse(localStorage.getItem(key) || '{}') as {
    theme?: unknown
    rememberPlatforms?: unknown
    selectedPlatforms?: unknown
    importUrl?: unknown
    importUsername?: unknown
  }
  if (
    saved.theme === 'light' ||
    saved.theme === 'dark' ||
    saved.theme === 'system'
  )
    theme.value = saved.theme
  rememberPlatforms.value = saved.rememberPlatforms === true
  if (Array.isArray(saved.selectedPlatforms)) {
    selectedPlatforms.value = saved.selectedPlatforms.filter(
      (platform): platform is TPlatform =>
        LOCAL_POSTING_PLATFORMS.includes(platform),
    )
  }
  if (typeof saved.importUrl === 'string') importUrl.value = saved.importUrl
  if (typeof saved.importUsername === 'string') importUsername.value = saved.importUsername
} catch {
  preferenceError.value = 'Could not read settings on this device.'
}
applyTheme()
systemTheme.addEventListener('change', applyTheme)

const save = () => {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({
        theme: theme.value,
        rememberPlatforms: rememberPlatforms.value,
        selectedPlatforms: selectedPlatforms.value,
        importUrl: importUrl.value,
        importUsername: importUsername.value,
      }),
    )
    preferenceError.value = ''
  } catch {
    preferenceError.value = 'Could not save settings on this device.'
  }
}

export const mobilePreferences = {
  theme,
  rememberPlatforms,
  selectedPlatforms,
  preferenceError,
  setTheme (value: Theme) {
    theme.value = value
    applyTheme()
    save()
  },
  setRememberPlatforms (value: boolean) {
    rememberPlatforms.value = value
    save()
  },
  saveSelection (value: TPlatform[]) {
    selectedPlatforms.value = [...value]
    save()
  },
  saveImportDetails (url: string, username: string) {
    importUrl.value = url.trim()
    importUsername.value = username.trim()
    save()
  },
}
