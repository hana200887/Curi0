export interface Question {
  id: string
  topic: string
  prompt: string
  /** Exactly four entries, validated at runtime. */
  choices: string[]
  correctChoice: string
}

/** Up to 50 questions, 1 MiB per input; each A.–D. marker starts a separate line. */
export function parseQuestions(text: string, answerText?: string, topic?: string): Question[]
/** Strict CSV header topic,prompt,A,B,C,D,answer; preserves quoted text. */
export function parseQuestionCsv(text: string): Question[]
/** Rejects formula-like cells. CSV omits ids; importing regenerates q1…qN. */
export function exportQuestionCsv(questions: readonly Question[]): string
