import React, { useState, useCallback, useEffect, useMemo } from 'react'
import {
  Database, Trash2, Key, Info,
  Eye, EyeOff, Check, AlertCircle, RotateCcw, ExternalLink,
  Users, Zap
} from 'lucide-react'
import { useApp } from '@/context/useApp'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { ConfirmDialog } from '@/components/ui/Modal'
import { storage } from '@/services/storage'
import { Reveal } from '@/components/ui/Reveal'
import { PROVIDERS } from '@/services/ai/council'
import { getEnvApiKey } from '@/services/ai/env'
import type { AIProviderId, ProviderConfig } from '@/types'

interface ProviderMeta {
  id: AIProviderId
  name: string
  description: string
  defaultModel: string
  docsUrl: string
  docsLabel: string
}

const PROVIDER_METAS: ProviderMeta[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'High-speed guideline compliance and strict schema enforcement.',
    defaultModel: 'gemini-2.0-flash',
    docsUrl: 'https://aistudio.google.com/apikey',
    docsLabel: 'Google AI Studio'
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'Gold standard for subtle brand tone, grammar, and voice consistency.',
    defaultModel: 'gpt-4o-mini',
    docsUrl: 'https://platform.openai.com/api-keys',
    docsLabel: 'OpenAI Platform'
  },
  {
    id: 'grok',
    name: 'xAI Grok',
    description: 'Sharp, critical analysis for catching promotional fluff and ungrounded claims.',
    defaultModel: 'grok-beta',
    docsUrl: 'https://console.x.ai',
    docsLabel: 'xAI Console'
  },
  {
    id: 'nvidia',
    name: 'Nvidia NIM',
    description: 'Leading open-weights models (Llama 3.3 70B) for independent consensus.',
    defaultModel: 'meta/llama-3.3-70b-instruct',
    docsUrl: 'https://build.nvidia.com',
    docsLabel: 'Nvidia Build NIM'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Multi-model gateway with built-in browser CORS support.',
    defaultModel: 'google/gemini-2.0-flash-001',
    docsUrl: 'https://openrouter.ai/keys',
    docsLabel: 'OpenRouter Keys'
  }
]

export function Settings() {
  const { settings, updateSettings, guidelines, submissions, reviews } = useApp()

  const [providerKeys, setProviderKeys] = useState<Record<string, string>>({})
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({})
  const [testResults, setTestResults] = useState<Record<string, { status: 'idle' | 'testing' | 'connected' | 'error'; message: string }>>({})
  const [showClearConfirm, setShowClearConfirm] = useState(false)
  const [keyToDelete, setKeyToDelete] = useState<AIProviderId | null>(null)

  const defaultProviders = useMemo(() => ({
    gemini: { enabled: true, apiKey: settings.geminiApiKey || '', model: 'gemini-2.0-flash' },
    openai: { enabled: true, apiKey: '', model: 'gpt-4o-mini', baseURL: 'https://api.openai.com/v1' },
    grok: { enabled: true, apiKey: '', model: 'grok-beta', baseURL: 'https://api.x.ai/v1' },
    nvidia: { enabled: true, apiKey: '', model: 'meta/llama-3.3-70b-instruct', baseURL: 'https://integrate.api.nvidia.com/v1' },
    openrouter: { enabled: false, apiKey: '', model: 'google/gemini-2.0-flash-001', baseURL: 'https://openrouter.ai/api/v1' }
  }), [settings.geminiApiKey])

  const providers = useMemo(() => settings.providers || defaultProviders, [settings.providers, defaultProviders])

  // Sync state with settings
  useEffect(() => {
    const keys: Record<string, string> = {}
    PROVIDER_METAS.forEach(p => {
      const existing = providers[p.id]?.apiKey || (p.id === 'gemini' ? settings.geminiApiKey : '')
      keys[p.id] = existing ? '••••••••••••••••••••' : ''
    })
    setProviderKeys(keys)
  }, [providers, settings.geminiApiKey])

  const handleKeyChange = (providerId: string, val: string) => {
    setProviderKeys(prev => ({ ...prev, [providerId]: val }))
  }

  const handleSaveKey = useCallback(async (providerId: AIProviderId) => {
    const entered = providerKeys[providerId]
    if (!entered || entered === '••••••••••••••••••••') return

    const currentProviders = { ...providers }
    const targetConfig = currentProviders[providerId] || {
      enabled: true,
      apiKey: '',
      model: PROVIDER_METAS.find(m => m.id === providerId)?.defaultModel || ''
    }

    const updatedConfig: ProviderConfig = {
      ...targetConfig,
      apiKey: entered.trim(),
      enabled: true
    }

    currentProviders[providerId] = updatedConfig

    await updateSettings({
      providers: currentProviders,
      ...(providerId === 'gemini' ? { geminiApiKey: entered.trim() } : {})
    })

    setProviderKeys(prev => ({ ...prev, [providerId]: '••••••••••••••••••••' }))
    setTestResults(prev => ({
      ...prev,
      [providerId]: { status: 'connected', message: 'API key saved successfully.' }
    }))
  }, [providerKeys, providers, updateSettings])

  const handleToggleProvider = useCallback(async (providerId: AIProviderId, enabled: boolean) => {
    const currentProviders = { ...providers }
    if (currentProviders[providerId]) {
      currentProviders[providerId] = { ...currentProviders[providerId], enabled }
      await updateSettings({ providers: currentProviders })
    }
  }, [providers, updateSettings])

  const handleModelChange = useCallback(async (providerId: AIProviderId, model: string) => {
    const currentProviders = { ...providers }
    if (currentProviders[providerId]) {
      currentProviders[providerId] = { ...currentProviders[providerId], model }
      await updateSettings({ providers: currentProviders })
    }
  }, [providers, updateSettings])

  const handleTestKey = useCallback(async (providerId: AIProviderId) => {
    const entered = providerKeys[providerId]
    const keyToTest = (entered && entered !== '••••••••••••••••••••')
      ? entered.trim()
      : (providers[providerId]?.apiKey || (providerId === 'gemini' ? settings.geminiApiKey : ''))

    if (!keyToTest) {
      setTestResults(prev => ({
        ...prev,
        [providerId]: { status: 'error', message: 'Please enter an API key first' }
      }))
      return
    }

    setTestResults(prev => ({
      ...prev,
      [providerId]: { status: 'testing', message: 'Testing connection...' }
    }))

    try {
      const provider = PROVIDERS[providerId]
      const model = providers[providerId]?.model
      const result = await provider.testConnection(keyToTest, model)

      setTestResults(prev => ({
        ...prev,
        [providerId]: {
          status: result.success ? 'connected' : 'error',
          message: result.message
        }
      }))
    } catch (err: unknown) {
      const error = err as Error
      setTestResults(prev => ({
        ...prev,
        [providerId]: { status: 'error', message: error.message || 'Connection failed' }
      }))
    }
  }, [providerKeys, providers, settings.geminiApiKey])

  const handleDeleteKey = useCallback(async (providerId: AIProviderId) => {
    const currentProviders = { ...providers }
    if (currentProviders[providerId]) {
      currentProviders[providerId] = { ...currentProviders[providerId], apiKey: '' }
    }

    await updateSettings({
      providers: currentProviders,
      ...(providerId === 'gemini' ? { geminiApiKey: '' } : {})
    })

    setProviderKeys(prev => ({ ...prev, [providerId]: '' }))
    setTestResults(prev => ({
      ...prev,
      [providerId]: { status: 'idle', message: 'API key deleted' }
    }))
    setKeyToDelete(null)
  }, [providers, updateSettings])

  const getStatusBadgeClass = (variant: string) => {
    switch (variant) {
      case 'connected': return 'bg-[var(--color-success-bg)] border-[var(--color-success)]/30 text-[var(--color-success)]'
      case 'error': return 'bg-[var(--color-error-bg)] border-[var(--color-error)]/30 text-[var(--color-error)]'
      case 'testing': return 'bg-[var(--color-info-bg)] border-[var(--color-info)]/30 text-[var(--color-info)]'
      default: return 'bg-[var(--color-bg-secondary)] border-[var(--color-border)] text-[var(--color-text-muted)]'
    }
  }

  const reviewMode = settings.reviewMode || 'council'

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      <Reveal delay={0}>
        <div>
          <h1 className="text-3xl font-bold text-[var(--color-text-primary)]">Settings</h1>
          <p className="text-[var(--color-text-secondary)] mt-1">Configure your Multi-AI Council, API keys, and workspace preferences</p>
        </div>
      </Reveal>

      {/* Review Mode Selector */}
      <Reveal delay={0.05}>
        <Card variant="elevated">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-accent-primary)]/10 text-[var(--color-accent-primary)] flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <CardTitle>AI Review Architecture</CardTitle>
                <CardDescription>Choose how draft content is checked against your brand guidelines</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                onClick={() => updateSettings({ reviewMode: 'council' })}
                className={`p-4 rounded-xl border cursor-pointer transition-all ${
                  reviewMode === 'council'
                    ? 'border-[var(--color-accent-primary)] bg-[var(--color-accent-primary)]/5 ring-2 ring-[var(--color-accent-primary)]/20'
                    : 'border-[var(--color-border)] hover:border-[var(--color-border-hover)] bg-[var(--color-bg-secondary)]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 font-semibold text-[var(--color-text-primary)]">
                    <Users className="w-4 h-4 text-[var(--color-accent-primary)]" />
                    Multi-AI Consensus Council
                  </div>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded bg-[var(--color-accent-primary)] text-white">Recommended</span>
                </div>
                <p className="text-sm text-[var(--color-text-secondary)]">
                  Simultaneously queries Gemini, OpenAI, Grok, and Nvidia. Merges findings, weeds out hallucinations, and highlights multi-model agreements.
                </p>
              </div>

              <div
                onClick={() => updateSettings({ reviewMode: 'single' })}
                className={`p-4 rounded-xl border cursor-pointer transition-all ${
                  reviewMode === 'single'
                    ? 'border-[var(--color-accent-primary)] bg-[var(--color-accent-primary)]/5 ring-2 ring-[var(--color-accent-primary)]/20'
                    : 'border-[var(--color-border)] hover:border-[var(--color-border-hover)] bg-[var(--color-bg-secondary)]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2 font-semibold text-[var(--color-text-primary)]">
                    <Zap className="w-4 h-4 text-[var(--color-warning)]" />
                    Single Model (Lightning Review)
                  </div>
                </div>
                <p className="text-sm text-[var(--color-text-secondary)]">
                  Routes all review checks through a single chosen provider for maximum speed and minimal API usage.
                </p>
                {reviewMode === 'single' && (
                  <div className="mt-3 pt-3 border-t border-[var(--color-border)]">
                    <label className="text-xs text-[var(--color-text-muted)] block mb-1">Active Model:</label>
                    <Select
                      value={settings.activeProvider || 'gemini'}
                      onChange={(e) => updateSettings({ activeProvider: e.target.value as AIProviderId })}
                      options={PROVIDER_METAS.map(p => ({ value: p.id, label: p.name }))}
                    />
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </Reveal>

      {/* Provider Credentials List */}
      <Reveal delay={0.1}>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-[var(--color-text-primary)]">AI Provider Keys</h2>
              <p className="text-sm text-[var(--color-text-secondary)]">Loaded from <code>.env</code> defaults or stored locally in your browser&apos;s IndexedDB. Never sent to any third-party backend.</p>
            </div>
          </div>

          {PROVIDER_METAS.map((meta) => {
            const config = providers[meta.id] || { enabled: true, apiKey: '', model: meta.defaultModel }
            const keyVal = providerKeys[meta.id] || ''
            const effectiveKey = config.apiKey || (meta.id === 'gemini' ? settings.geminiApiKey : '')
            const envKey = getEnvApiKey(meta.id)
            const isConfigured = Boolean(effectiveKey)
            const isFromEnv = Boolean(envKey && effectiveKey === envKey)
            const isShowing = showKeys[meta.id] || false
            const testResult = testResults[meta.id] || { status: 'idle', message: '' }

            return (
              <Card key={meta.id} variant="elevated" padding="md">
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--color-border)] pb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-[var(--color-info-bg)] text-[var(--color-info)] flex items-center justify-center font-bold text-xs">
                        {meta.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-[var(--color-text-primary)]">{meta.name}</h3>
                          {isConfigured && (
                            <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[var(--color-success-bg)] text-[var(--color-success)] border border-[var(--color-success)]/30">
                              {isFromEnv ? 'Configured (.env)' : 'Configured'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--color-text-muted)]">{meta.description}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={config.enabled}
                          onChange={(e) => handleToggleProvider(meta.id, e.target.checked)}
                          className="rounded border-[var(--color-border)] text-[var(--color-accent-primary)] focus:ring-0"
                        />
                        <span>Include in Council</span>
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">
                        API Key
                      </label>
                      <Input
                        type={isShowing ? 'text' : 'password'}
                        value={keyVal}
                        onChange={(e) => handleKeyChange(meta.id, e.target.value)}
                        placeholder={`Enter your ${meta.name} API key...`}
                        rightIcon={
                          <button
                            type="button"
                            onClick={() => setShowKeys(prev => ({ ...prev, [meta.id]: !isShowing }))}
                            className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
                          >
                            {isShowing ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        }
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--color-text-secondary)] mb-1">
                        Model ID
                      </label>
                      <Input
                        value={config.model || meta.defaultModel}
                        onChange={(e) => handleModelChange(meta.id, e.target.value)}
                        placeholder={meta.defaultModel}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        onClick={() => handleSaveKey(meta.id)}
                        disabled={!keyVal.trim() || keyVal === '••••••••••••••••••••'}
                      >
                        Save Key
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleTestKey(meta.id)}
                        isLoading={testResult.status === 'testing'}
                        leftIcon={<RotateCcw className="w-3.5 h-3.5" />}
                      >
                        Test Connection
                      </Button>
                      {isConfigured && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setKeyToDelete(meta.id)}
                          className="text-[var(--color-error)] hover:bg-[var(--color-error-bg)]"
                        >
                          Delete
                        </Button>
                      )}
                    </div>

                    <a
                      href={meta.docsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[var(--color-accent-primary)] hover:underline flex items-center gap-1"
                    >
                      Get key from {meta.docsLabel}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {testResult.status !== 'idle' && (
                    <div className={`p-3 rounded-lg border text-xs flex items-center gap-2 ${getStatusBadgeClass(testResult.status)}`}>
                      {testResult.status === 'connected' ? <Check className="w-4 h-4 flex-shrink-0" /> : <AlertCircle className="w-4 h-4 flex-shrink-0" />}
                      <span>{testResult.message}</span>
                    </div>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      </Reveal>

      {/* Data Management */}
      <Reveal delay={0.2}>
        <Card variant="elevated">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-warning-bg)] text-[var(--color-warning)] flex items-center justify-center">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <CardTitle>Data Management</CardTitle>
                <CardDescription>Manage local browser data and workspace state</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-4 bg-[var(--color-bg-secondary)] rounded-lg border border-[var(--color-border)]">
              <div>
                <p className="font-medium text-[var(--color-text-primary)]">Clear Workspace Storage</p>
                <p className="text-sm text-[var(--color-text-muted)]">Permanently erase all guidelines, submissions, and cached review findings.</p>
              </div>
              <Button variant="danger" onClick={() => setShowClearConfirm(true)} leftIcon={<Trash2 className="w-4 h-4" />}>
                Clear All Data
              </Button>
            </div>

            <div className="pt-4 border-t border-[var(--color-border)]">
              <h4 className="font-medium text-[var(--color-text-primary)] mb-3">Storage Info</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
                <StorageStat label="Guidelines" value={guidelines.length} />
                <StorageStat label="Submissions" value={submissions.length} />
                <StorageStat label="Reviews" value={reviews.length} />
              </div>
            </div>
          </CardContent>
        </Card>
      </Reveal>

      <Reveal delay={0.3}>
        {/* Keyboard Shortcuts */}
        <Card variant="elevated">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-info-bg)] text-[var(--color-info)] flex items-center justify-center">
                <Key className="w-5 h-5" />
              </div>
              <div>
                <CardTitle>Keyboard Shortcuts</CardTitle>
                <CardDescription>Navigate ThroneCaptures faster with keyboard shortcuts</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <ShortcutRow keys="Ctrl + K" label="Open search" />
              <ShortcutRow keys="Ctrl + S" label="Save changes" />
              <ShortcutRow keys="Ctrl + /" label="Show shortcuts" />
              <ShortcutRow keys="Esc" label="Close modal / cancel" />
              <ShortcutRow keys="Ctrl + N" label="New submission" />
              <ShortcutRow keys="Ctrl + H" label="View history" />
            </div>
          </CardContent>
        </Card>
      </Reveal>

      <Reveal delay={0.4}>
        {/* About */}
        <Card variant="elevated">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[var(--color-info-bg)] text-[var(--color-info)] flex items-center justify-center">
                <Info className="w-5 h-5" />
              </div>
              <div>
                <CardTitle>About ThroneCaptures</CardTitle>
                <CardDescription>Version information and credits</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                <span className="text-[var(--color-text-secondary)]">Version</span>
                <span className="font-mono text-[var(--color-text-primary)]">1.0.0</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                <span className="text-[var(--color-text-secondary)]">Team</span>
                <span className="text-[var(--color-text-primary)]">ThroneCaptures</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                <span className="text-[var(--color-text-secondary)]">Members</span>
                <span className="text-[var(--color-text-primary)]">Adrina Chawla, Kunal Gupta, Aman Sapra, Kislay Choubey</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-[var(--color-bg-secondary)] rounded-lg">
                <span className="text-[var(--color-text-secondary)]">Event</span>
                <span className="text-[var(--color-text-primary)]">Innodata AI Hackathon</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </Reveal>

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={showClearConfirm}
        onClose={() => setShowClearConfirm(false)}
        onConfirm={async () => {
          await storage.clearAllData()
          await updateSettings({ geminiApiKey: '', defaultGuidelineIds: [] })
          setShowClearConfirm(false)
        }}
        title="Clear All Data"
        message="This will permanently delete all your guidelines, submissions, and reviews. This action cannot be undone."
        variant="danger"
        confirmText="Clear Everything"
      />

      <ConfirmDialog
        isOpen={keyToDelete !== null}
        onClose={() => setKeyToDelete(null)}
        onConfirm={() => keyToDelete && handleDeleteKey(keyToDelete)}
        title="Delete API Key"
        message="Are you sure you want to remove this API key from this browser?"
        variant="danger"
        confirmText="Delete Key"
      />
    </div>
  )
}

function StorageStat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="p-4 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg">
      <p className="text-2xl font-bold text-[var(--color-text-primary)]">{value}</p>
      <p className="text-sm text-[var(--color-text-muted)] mt-1">{label}</p>
    </div>
  )
}

function ShortcutRow({ keys, label }: { keys: string; label: string }) {
  return (
    <div className="flex items-center justify-between p-3 bg-[var(--color-bg-secondary)] border border-[var(--color-border)] rounded-lg">
      <span className="text-sm text-[var(--color-text-secondary)]">{label}</span>
      <span className="text-xs font-mono font-medium text-[var(--color-text-primary)] bg-[var(--color-bg-tertiary)] px-2 py-1 rounded border border-[var(--color-border)]">{keys}</span>
    </div>
  )
}
