import type { AIProvider } from './types'
import type { AIReviewRequest, AIReviewResponse, AIProviderId, Severity } from '@/types'
import { buildReviewPrompt } from './prompts'

export interface OpenAICompatibleConfig {
  id: AIProviderId
  name: string
  defaultBaseURL: string
  defaultModel: string
  supportsJsonFormat?: boolean
}

export class OpenAICompatibleProvider implements AIProvider {
  id: AIProviderId
  name: string
  defaultBaseURL: string
  defaultModel: string
  baseURL: string
  supportsJsonFormat: boolean

  constructor(config: OpenAICompatibleConfig) {
    this.id = config.id
    this.name = config.name
    this.defaultBaseURL = config.defaultBaseURL
    this.defaultModel = config.defaultModel
    this.baseURL = config.defaultBaseURL
    this.supportsJsonFormat = config.supportsJsonFormat ?? true
  }

  setBaseURL(url: string) {
    this.baseURL = url.trim().replace(/\/+$/, '')
  }

  async testConnection(apiKey?: string, model?: string): Promise<{ success: boolean; message: string }> {
    if (!apiKey) return { success: false, message: `${this.name} API key not provided` }

    const targetModel = model || this.defaultModel
    const endpoint = `${this.baseURL}/chat/completions`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey.trim()}`
        },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: 'user', content: 'Say "ok" in JSON: {"status": "ok"}' }
          ],
          temperature: 0.1,
          max_tokens: 50
        }),
        signal: controller.signal
      })

      clearTimeout(timeout)

      if (!response.ok) {
        let errDetail = ''
        try {
          const errData = await response.json()
          errDetail = errData?.error?.message || JSON.stringify(errData)
        } catch {
          errDetail = await response.text()
        }

        if (response.status === 401) return { success: false, message: 'Invalid API key' }
        if (response.status === 403) return { success: false, message: 'Forbidden: Check API permissions / account credits' }
        if (response.status === 429) return { success: false, message: 'Rate limited or quota exceeded' }
        return { success: false, message: `Error ${response.status}: ${errDetail.slice(0, 150)}` }
      }

      const data = await response.json()
      if (data?.choices?.[0]?.message?.content) {
        return { success: true, message: `Connected successfully to ${this.name} (${targetModel})` }
      }

      return { success: false, message: 'Unexpected response from provider' }
    } catch (err: unknown) {
      clearTimeout(timeout)
      const error = err as Error
      if (error.name === 'AbortError') return { success: false, message: 'Connection timed out (15s)' }
      return { success: false, message: `Connection failed: ${error.message}` }
    }
  }

  async reviewContent(request: AIReviewRequest, apiKey?: string, model?: string): Promise<AIReviewResponse> {
    if (!apiKey) throw new Error(`${this.name} API key is required`)

    const targetModel = model || this.defaultModel
    const endpoint = `${this.baseURL}/chat/completions`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 90000)

    try {
      const prompt = buildReviewPrompt(request)
      const bodyPayload: Record<string, unknown> = {
        model: targetModel,
        messages: [
          {
            role: 'system',
            content: 'You are an objective brand consistency auditor. You evaluate content strictly against brand rules and always output valid raw JSON.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.1,
        max_tokens: 3000
      }

      if (this.supportsJsonFormat) {
        bodyPayload.response_format = { type: 'json_object' }
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey.trim()}`
        },
        body: JSON.stringify(bodyPayload),
        signal: controller.signal
      })

      clearTimeout(timeout)

      if (!response.ok) {
        let errMessage = ''
        try {
          const errData = await response.json()
          errMessage = errData?.error?.message || JSON.stringify(errData)
        } catch {
          errMessage = await response.text()
        }
        throw new Error(`${this.name} API error (${response.status}): ${errMessage.slice(0, 200)}`)
      }

      const data = await response.json()
      const rawContent = data?.choices?.[0]?.message?.content
      if (!rawContent) throw new Error(`Empty response received from ${this.name}`)

      return this.parseAndSanitizeResponse(rawContent)
    } catch (err: unknown) {
      clearTimeout(timeout)
      const error = err as Error
      if (error.name === 'AbortError') throw new Error(`${this.name} request timed out after 90 seconds`)
      throw error
    }
  }

  private parseAndSanitizeResponse(rawContent: string): AIReviewResponse {
    let clean = rawContent.trim()
    // Strip markdown code fences if model enclosed it
    if (clean.startsWith('```')) {
      clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
    }

    let parsed: {
      findings?: Array<{
        guidelineId?: string
        ruleId?: string
        severity?: string
        location?: { start?: number; end?: number; context?: string }
        explanation?: string
        suggestedCorrection?: string
        guidelineReference?: string
      }>
      overallScore?: number
      summary?: string
    }
    try {
      parsed = JSON.parse(clean)
    } catch {
      // Attempt to extract JSON from surrounding prose
      const firstBrace = clean.indexOf('{')
      const lastBrace = clean.lastIndexOf('}')
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        const jsonSlice = clean.substring(firstBrace, lastBrace + 1)
        parsed = JSON.parse(jsonSlice)
      } else {
        throw new Error(`Failed to parse JSON response from ${this.name}`)
      }
    }

    if (!parsed || !Array.isArray(parsed.findings)) {
      parsed.findings = []
    }

    const overallScore = typeof parsed.overallScore === 'number'
      ? Math.max(0, Math.min(100, Math.round(parsed.overallScore)))
      : 80

    const summary = typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : 'Review completed.'

    const validSeverities: Severity[] = ['low', 'medium', 'high', 'critical']

    const findings = parsed.findings.map(f => ({
      guidelineId: String(f.guidelineId || ''),
      ruleId: String(f.ruleId || ''),
      severity: (validSeverities.includes(f.severity as Severity) ? f.severity : 'medium') as Severity,
      location: {
        start: Math.max(0, Number(f.location?.start ?? 0)),
        end: Math.max(0, Number(f.location?.end ?? 0)),
        context: String(f.location?.context ?? '')
      },
      explanation: String(f.explanation || 'Violation detected'),
      suggestedCorrection: String(f.suggestedCorrection || ''),
      guidelineReference: String(f.guidelineReference || 'Brand Guideline Rule')
    }))

    return {
      findings,
      overallScore,
      summary
    }
  }
}
