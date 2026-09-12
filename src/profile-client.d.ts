export function establishProfile(input: {
  getIdToken(forceRefresh: boolean): Promise<string>
  role: 'teacher' | 'student'
  displayName: string
  fetchImpl?: typeof fetch
  wait?: (milliseconds: number) => Promise<void>
}): Promise<{ role: 'teacher' | 'student' }>
