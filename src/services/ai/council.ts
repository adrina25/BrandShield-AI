import type {
  AIReviewRequest,
  AIReviewResponse,
  AIProviderId,
  ReviewFinding,
  UserSettings,
  Severity,
  AIFinding
} from '@/types'
import { AIProvider, CouncilResult } from './types'
import { geminiService } from './gemini'
import { OpenAICompatibleProvider } from './openaiCompatible'
import { getEnvApiKey } from './env'

// Registry of AI Providers
export const PROVIDERS: Record<AIProviderId, AIProvider> = {
  gemini: geminiService,
  openai: new OpenAICompatibleProvider({
    id: 'openai',
    name: 'OpenAI',
    defaultBaseURL: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini'
  }),
  grok: new OpenAICompatibleProvider({
    id: 'grok',
    name: 'xAI Grok',
    defaultBaseURL: 'https://api.x.ai/v1',
    defaultModel: 'grok-beta'
  }),
  nvidia: new OpenAICompatibleProvider({
    id: 'nvidia',
    name: 'Nvidia NIM',
    defaultBaseURL: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.3-70b-instruct'
  }),
  openrouter: new OpenAICompatibleProvider({
    id: 'openrouter',
    name: 'OpenRouter',
    defaultBaseURL: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-001'
  })
}

export function getProvider(id: AIProviderId): AIProvider {
  return PROVIDERS[id] || PROVIDERS.gemini
}

interface RawModelResult {
  providerId: AIProviderId
  providerName: string
  response: AIReviewResponse
}

/**
 * Checks if two findings from different models refer to the same violation.
 */
function areFindingsSimilar(f1: AIFinding, f2: AIFinding): boolean {
  // Check location overlap
  const loc1 = f1.location
  const loc2 = f2.location
  if (loc1 && loc2) {
    const overlap = Math.max(0, Math.min(loc1.end, loc2.end) - Math.max(loc1.start, loc2.start))
    if (overlap > 0 || Math.abs(loc1.start - loc2.start) <= 15) {
      return true
    }
    // Check snippet context matching
    if (loc1.context && loc2.context && (
      loc1.context.toLowerCase().includes(loc2.context.toLowerCase().slice(0, 15)) ||
      loc2.context.toLowerCase().includes(loc1.context.toLowerCase().slice(0, 15))
    )) {
      return true
    }
  }

  // Same rule match
  if (f1.ruleId && f2.ruleId && f1.ruleId === f2.ruleId) {
    return true
  }

  return false
}

/**
 * Merges findings from multiple models into a consensus list.
 */
function clusterAndConsensusFindings(
  modelResults: RawModelResult[]
): { findings: (Omit<ReviewFinding, 'id' | 'reviewId' | 'status' | 'createdAt'>)[]; summaryStats: string } {
  if (modelResults.length === 0) {
    return { findings: [], summaryStats: 'No models responded.' }
  }

  if (modelResults.length === 1) {
    const single = modelResults[0]
    return {
      findings: single.response.findings.map(f => ({
        ...f,
        councilAgreements: [single.providerName],
        confidence: 'medium' as const
      })),
      summaryStats: `Reviewed exclusively by ${single.providerName}.`
    }
  }

  const clusters: {
    baseFinding: AIFinding
    agreedProviders: Set<string>
    severities: Severity[]
  }[] = []

  const totalModels = modelResults.length

  for (const { providerName, response } of modelResults) {
    for (const finding of response.findings) {
      const existingCluster = clusters.find(c => areFindingsSimilar(c.baseFinding, finding))
      if (existingCluster) {
        existingCluster.agreedProviders.add(providerName)
        existingCluster.severities.push(finding.severity)
        // If the new finding has longer/better explanation, keep it
        if (finding.explanation && finding.explanation.length > existingCluster.baseFinding.explanation.length) {
          existingCluster.baseFinding.explanation = finding.explanation
        }
        if (finding.suggestedCorrection && !existingCluster.baseFinding.suggestedCorrection) {
          existingCluster.baseFinding.suggestedCorrection = finding.suggestedCorrection
        }
      } else {
        clusters.push({
          baseFinding: { ...finding },
          agreedProviders: new Set([providerName]),
          severities: [finding.severity]
        })
      }
    }
  }

  const severityWeight: Record<Severity, number> = { low: 1, medium: 2, high: 3, critical: 4 }
  const weightToSeverity = (w: number): Severity => {
    if (w >= 3.5) return 'critical'
    if (w >= 2.5) return 'high'
    if (w >= 1.5) return 'medium'
    return 'low'
  }

  const consensusFindings = clusters.map(c => {
    const agreedCount = c.agreedProviders.size
    let confidence: 'high' | 'medium' | 'low' = 'low'

    if (agreedCount >= Math.ceil(totalModels * 0.5) || agreedCount >= 2) {
      confidence = agreedCount >= Math.ceil(totalModels * 0.75) ? 'high' : 'medium'
    }

    const avgWeight = c.severities.reduce((sum, s) => sum + (severityWeight[s] || 2), 0) / c.severities.length
    const consensusSeverity = weightToSeverity(avgWeight)

    return {
      guidelineId: c.baseFinding.guidelineId || '',
      ruleId: c.baseFinding.ruleId || '',
      severity: consensusSeverity,
      location: c.baseFinding.location || { start: 0, end: 0, context: '' },
      explanation: c.baseFinding.explanation,
      suggestedCorrection: c.baseFinding.suggestedCorrection,
      guidelineReference: c.baseFinding.guidelineReference || 'Brand Guideline Rule',
      councilAgreements: Array.from(c.agreedProviders),
      confidence
    }
  })

  // Sort high confidence and higher severity first
  consensusFindings.sort((a, b) => {
    const confScore = { high: 3, medium: 2, low: 1 }
    const confDiff = (confScore[b.confidence] || 1) - (confScore[a.confidence] || 1)
    if (confDiff !== 0) return confDiff
    return (severityWeight[b.severity] || 1) - (severityWeight[a.severity] || 1)
  })

  const quorumFindings = consensusFindings.filter(f => f.confidence !== 'low' || totalModels <= 2)

  return {
    findings: quorumFindings.length > 0 ? quorumFindings : consensusFindings,
    summaryStats: `Council of ${totalModels} models reviewed this draft. ${quorumFindings.length} issues reached consensus agreement.`
  }
}

/**
 * Executes a review using the AI Council Consensus engine.
 */
export async function executeReview(
  request: AIReviewRequest,
  settings: UserSettings
): Promise<CouncilResult> {
  const isCouncilMode = settings.reviewMode === 'council'

  const configuredProviders: { id: AIProviderId; provider: AIProvider; key: string; model: string; baseURL?: string }[] = []

  const providersConfig = settings.providers || {
    gemini: { enabled: true, apiKey: settings.geminiApiKey || '', model: 'gemini-2.0-flash' },
    openai: { enabled: true, apiKey: '', model: 'gpt-4o-mini', baseURL: 'https://api.openai.com/v1' },
    grok: { enabled: true, apiKey: '', model: 'grok-beta', baseURL: 'https://api.x.ai/v1' },
    nvidia: { enabled: true, apiKey: '', model: 'meta/llama-3.3-70b-instruct', baseURL: 'https://integrate.api.nvidia.com/v1' },
    openrouter: { enabled: false, apiKey: '', model: 'google/gemini-2.0-flash-001', baseURL: 'https://openrouter.ai/api/v1' }
  }

  // Identify all enabled providers with an API key
  for (const [idStr, config] of Object.entries(providersConfig)) {
    const id = idStr as AIProviderId
    const p = PROVIDERS[id]
    const key = config.apiKey?.trim() || (id === 'gemini' ? settings.geminiApiKey?.trim() : '') || getEnvApiKey(id)
    const isReady = Boolean(key || (id === 'gemini' && p && 'isConfigured' in p && typeof (p as { isConfigured?: () => boolean }).isConfigured === 'function' && (p as { isConfigured: () => boolean }).isConfigured()))

    if (config.enabled && isReady && p) {
      if ('setBaseURL' in p && config.baseURL) {
        (p as OpenAICompatibleProvider).setBaseURL(config.baseURL)
      }
      configuredProviders.push({
        id,
        provider: p,
        key: key || '',
        model: config.model,
        baseURL: config.baseURL
      })
    }
  }

  // Handle single mode
  if (!isCouncilMode) {
    const activeId = settings.activeProvider || 'gemini'
    const target = configuredProviders.find(p => p.id === activeId) || configuredProviders[0]

    if (!target) {
      throw new Error(`API key for ${activeId.toUpperCase()} is not configured. Please add it in Settings.`)
    }

    const response = await target.provider.reviewContent(request, target.key || undefined, target.model)
    return {
      ...response,
      findings: response.findings.map(f => ({
        ...f,
        councilAgreements: [target.provider.name],
        confidence: 'high'
      })),
      councilModelsUsed: [target.provider.name],
      councilSummary: `Single review conducted by ${target.provider.name} (${target.model}).`
    }
  }

  // Council mode: Needs at least 1 provider configured
  if (configuredProviders.length === 0) {
    throw new Error('No AI provider keys configured. Please add at least one API key (Gemini, OpenAI, Grok, or Nvidia) in Settings.')
  }

  // If only 1 provider is available in council mode, fall back to single review seamlessly
  if (configuredProviders.length === 1) {
    const single = configuredProviders[0]
    const response = await single.provider.reviewContent(request, single.key || undefined, single.model)
    return {
      ...response,
      findings: response.findings.map(f => ({
        ...f,
        councilAgreements: [single.provider.name],
        confidence: 'high'
      })),
      councilModelsUsed: [single.provider.name],
      councilSummary: `Single-model council conducted by ${single.provider.name} (${single.model}).`
    }
  }

  // Run all active council models in parallel with fault-tolerance
  const results = await Promise.allSettled(
    configuredProviders.map(async p => {
      const res = await p.provider.reviewContent(request, p.key || undefined, p.model)
      return {
        providerId: p.id,
        providerName: p.provider.name,
        response: res
      }
    })
  )

  const successfulResults: RawModelResult[] = []
  const failures: string[] = []

  results.forEach((res, index) => {
    const p = configuredProviders[index]
    if (res.status === 'fulfilled') {
      successfulResults.push(res.value)
    } else {
      failures.push(`${p.provider.name}: ${res.reason?.message || 'Failed'}`)
    }
  })

  // If every single model failed, surface the errors
  if (successfulResults.length === 0) {
    throw new Error(`All council AI requests failed:\n${failures.join('\n')}`)
  }

  // Calculate consensus findings
  const { findings, summaryStats } = clusterAndConsensusFindings(successfulResults)

  // Compute average score across successful models
  const avgScore = Math.round(
    successfulResults.reduce((acc, curr) => acc + curr.response.overallScore, 0) / successfulResults.length
  )

  const modelsUsed = successfulResults.map(r => r.providerName)
  const failedNote = failures.length > 0 ? ` (${failures.length} model(s) offline)` : ''
  const councilSummary = `${summaryStats} Average score: ${avgScore}/100${failedNote}.`

  return {
    findings: findings as unknown as ReviewFinding[],
    overallScore: avgScore,
    summary: successfulResults[0].response.summary || councilSummary,
    councilModelsUsed: modelsUsed,
    councilSummary
  }
}
