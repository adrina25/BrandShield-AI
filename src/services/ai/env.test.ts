import { describe, it, expect } from 'vitest'
import { applyEnvApiKeys, getEnvApiKey } from './env'
import type { UserSettings } from '@/types'

function makeSettings(overrides: Partial<UserSettings> = {}): UserSettings {
  return {
    geminiApiKey: '',
    activeProvider: 'gemini',
    reviewMode: 'council',
    providers: {
      gemini: { enabled: true, apiKey: '', model: 'gemini-2.0-flash' },
      openai: { enabled: true, apiKey: '', model: 'gpt-4o-mini' },
      grok: { enabled: true, apiKey: '', model: 'grok-beta' },
      nvidia: { enabled: true, apiKey: '', model: 'meta/llama-3.3-70b-instruct' },
      openrouter: { enabled: false, apiKey: '', model: 'google/gemini-2.0-flash-001' },
    },
    defaultGuidelineIds: [],
    autoSave: true,
    theme: 'system',
    ...overrides,
  }
}

describe('env API key helpers', () => {
  it('returns empty string during Vitest unless an explicit env object is provided', () => {
    expect(getEnvApiKey('gemini')).toBe('')
    expect(getEnvApiKey('openai', { VITE_OPENAI_API_KEY: '  sk-test  ' })).toBe('sk-test')
  })

  it('populates missing provider keys from env defaults', () => {
    const hydrated = applyEnvApiKeys(makeSettings(), {
      VITE_GEMINI_API_KEY: 'gem-env',
      VITE_OPENAI_API_KEY: 'oa-env',
      VITE_GROK_API_KEY: 'grok-env',
      VITE_NVIDIA_API_KEY: 'nv-env',
      VITE_OPENROUTER_API_KEY: 'or-env',
    })

    expect(hydrated.geminiApiKey).toBe('gem-env')
    expect(hydrated.providers?.gemini.apiKey).toBe('gem-env')
    expect(hydrated.providers?.openai.apiKey).toBe('oa-env')
    expect(hydrated.providers?.grok.apiKey).toBe('grok-env')
    expect(hydrated.providers?.nvidia.apiKey).toBe('nv-env')
    expect(hydrated.providers?.openrouter.apiKey).toBe('or-env')
  })

  it('does not overwrite keys explicitly saved by the user', () => {
    const base = makeSettings({
      geminiApiKey: 'user-gem',
      providers: {
        gemini: { enabled: true, apiKey: 'user-gem', model: 'gemini-2.0-flash' },
        openai: { enabled: true, apiKey: 'user-oa', model: 'gpt-4o-mini' },
        grok: { enabled: true, apiKey: '', model: 'grok-beta' },
        nvidia: { enabled: true, apiKey: '', model: 'meta/llama-3.3-70b-instruct' },
        openrouter: { enabled: false, apiKey: '', model: 'google/gemini-2.0-flash-001' },
      },
    })

    const hydrated = applyEnvApiKeys(base, {
      VITE_GEMINI_API_KEY: 'env-gem',
      VITE_OPENAI_API_KEY: 'env-oa',
      VITE_NVIDIA_API_KEY: 'env-nv',
    })

    expect(hydrated.geminiApiKey).toBe('user-gem')
    expect(hydrated.providers?.gemini.apiKey).toBe('user-gem')
    expect(hydrated.providers?.openai.apiKey).toBe('user-oa')
    expect(hydrated.providers?.nvidia.apiKey).toBe('env-nv')
  })
})
