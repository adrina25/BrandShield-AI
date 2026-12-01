import type { AIProviderId, UserSettings } from '@/types'

type EnvRecord = {
  VITEST?: boolean
  VITE_GEMINI_API_KEY?: string
  VITE_OPENAI_API_KEY?: string
  VITE_GROK_API_KEY?: string
  VITE_NVIDIA_API_KEY?: string
  VITE_OPENROUTER_API_KEY?: string
}

const ENV_KEY_MAP: Record<AIProviderId, keyof Omit<EnvRecord, 'VITEST'>> = {
  gemini: 'VITE_GEMINI_API_KEY',
  openai: 'VITE_OPENAI_API_KEY',
  grok: 'VITE_GROK_API_KEY',
  nvidia: 'VITE_NVIDIA_API_KEY',
  openrouter: 'VITE_OPENROUTER_API_KEY',
}

/**
 * Reads a provider API key from Vite environment variables (.env).
 * Returns an empty string during Vitest runs unless an explicit env object is supplied.
 */
export function getEnvApiKey(providerId: AIProviderId, env?: EnvRecord): string {
  const source: EnvRecord = env ?? import.meta.env
  if (!env && source.VITEST) return ''
  const raw = source[ENV_KEY_MAP[providerId]]
  return typeof raw === 'string' ? raw.trim() : ''
}

/**
 * Populates missing provider API keys in settings from Vite environment variables
 * without overwriting keys explicitly configured by the user in IndexedDB.
 */
export function applyEnvApiKeys(settings: UserSettings, env?: EnvRecord): UserSettings {
  const providers = settings.providers ? { ...settings.providers } : undefined
  let geminiApiKey = settings.geminiApiKey

  const envGemini = getEnvApiKey('gemini', env)
  if (!geminiApiKey && envGemini) {
    geminiApiKey = envGemini
  }

  if (providers) {
    for (const id of Object.keys(ENV_KEY_MAP) as AIProviderId[]) {
      const existing = providers[id]
      if (!existing) continue
      const envKey = getEnvApiKey(id, env)
      const fallbackKey = id === 'gemini' ? geminiApiKey : envKey
      if (!existing.apiKey && fallbackKey) {
        providers[id] = { ...existing, apiKey: fallbackKey }
      }
    }
  }

  return {
    ...settings,
    geminiApiKey,
    ...(providers ? { providers } : {}),
  }
}
