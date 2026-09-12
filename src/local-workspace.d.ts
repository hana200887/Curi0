import type { Question } from './assessment-import.js'
export type AssignmentWindow = { opensAt: string | null; closesAt: string | null }
export type Draft = { id: string; title: string; durationMinutes: number; questions: Question[]; status: 'draft' | 'published'; assignment?: AssignmentWindow }
export type Classroom = { id: string; name: string; joinCode: string; archived: boolean; assessments?: Draft[] }
export type LocalWorkspace = { classes: Classroom[] }
export function readWorkspace(storage: Pick<Storage, 'getItem'>): LocalWorkspace
export function writeWorkspace(storage: Pick<Storage, 'setItem' | 'getItem'>, state: LocalWorkspace, expected?: LocalWorkspace): void
