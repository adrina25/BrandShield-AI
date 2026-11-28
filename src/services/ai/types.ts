import type { AIReviewRequest, AIReviewResponse, AIProviderId } from '@/types'

export interface AIProvider {
  id: AIProviderId
  name: string
  defaultModel: string
  testConnection(apiKey?: string, model?: string): Promise<{ success: boolean; message: string }>
  reviewContent(request: AIReviewRequest, apiKey?: string, model?: string): Promise<AIReviewResponse>
}

export interface CouncilResult extends AIReviewResponse {
  councilModelsUsed: string[]
  councilSummary: string
  modelResponses?: Record<string, { success: boolean; findingsCount: number; score: number; error?: string }>
}
