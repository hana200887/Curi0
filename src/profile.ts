import type { User } from 'firebase/auth'
import { establishProfile } from './profile-client.js'

export async function ensureProfile(user: User, role: 'teacher' | 'student', displayName: string) {
  await establishProfile({ getIdToken: (forceRefresh) => user.getIdToken(forceRefresh), role, displayName })
}
