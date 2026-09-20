export type StudentProgressStatus = 'submitted' | 'in_progress' | 'expired' | 'not_started'
export type ClassDashboard = {
  submitted: number
  notSubmitted: number
  averageScore: number | null
  completionRate: number
  progressCounts: { submitted: number; inProgress: number; expired: number; notStarted: number }
  studentProgress: { studentId: string; status: StudentProgressStatus }[]
  scoreBands: { label: string; count: number }[]
  topicAccuracy: { topic: string; correct: number; total: number; percent: number }[]
  hardestQuestions: { questionId: string; topic: string; correctRate: number }[]
}
export function buildClassDashboard(input: { roster: { id: string; displayName: string }[]; assessment: { questions: { id: string; topic: string; correctChoice: string }[] }; attempts: { studentId: string; answers: Record<string, string>; scorePercent: number }[]; progress?: { studentId: string; status: 'in_progress' | 'expired' }[] }): ClassDashboard
export type StudentReviewDashboard = { accuracy: number; revisionFocus: { topic: string; percent: number } | null; answers: { questionId: string; index: number; topic: string; prompt: string; choices: string[]; selectedChoice: string | null; correctChoice: string; status: 'correct' | 'incorrect' | 'unanswered' }[] }
export function buildStudentReviewDashboard(input: { assessment: { questions: { id: string; topic: string; prompt: string; choices: string[]; correctChoice: string }[] }; attempt: { answers: Record<string, string>; correct: number; topicStats: { topic: string; percent: number }[] } }): StudentReviewDashboard
