import type { Question } from './assessment-import.js'
export type { Question } from './assessment-import.js'

export interface AssessmentDraft {
  title: string
  durationMinutes: number
  questions: Question[]
}

export interface ValidatedAssessmentDraft {
  title: string
  durationMinutes: number
  studentQuestions: Omit<Question, 'correctChoice'>[]
  answerKeys: Record<string, string>
}

/** Returns null for invalid or incomplete drafts, including missing answer keys. */
export function validateAssessmentDraft(input: unknown): ValidatedAssessmentDraft | null
