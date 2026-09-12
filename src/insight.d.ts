export type InsightInput = {
  assessmentTitle: string
  submitted: number
  notSubmitted: number
  averageScore: number
  hardestTopics: Array<{ questionId: string; topic: string; correctRate: number }>
}

export type InsightResult = { draft?: string; status?: 'teacher_review_required'; evidence?: string[]; error?: 'INVALID_INSIGHT_INPUT' | 'AI_NOT_CONFIGURED' | 'AI_UNAVAILABLE' | 'AI_INVALID_RESPONSE' }

export function buildInsightInput(input: unknown): InsightInput | null
export function generateInsightDraft(input: unknown, options: { apiKey?: string; model?: string; fetchImpl?: typeof fetch }): Promise<InsightResult>
