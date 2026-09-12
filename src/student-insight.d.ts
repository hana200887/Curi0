export type StudentInsightResult = { draft?: string; status?: 'teacher_review_required'; evidence?: string[]; error?: 'INVALID_STUDENT_INSIGHT_INPUT' | 'AI_NOT_CONFIGURED' | 'AI_UNAVAILABLE' | 'AI_INVALID_RESPONSE' }
export function buildStudentInsightInput(source: unknown): unknown | null
export function generateStudentInsightDraft(source: unknown, options: { apiKey?: string; model?: string; fetchImpl?: typeof fetch }): Promise<StudentInsightResult>
