import { requireFirebaseUser } from './firebase-admin.js'

const nameOf = (value) => typeof value === 'string' && value.trim().length >= 2 && value.trim().length <= 80 ? value.trim() : null
const failure = (status, code) => Object.assign(new Error(code), { status, code })

export function createProfileHandler({ authenticate = requireFirebaseUser } = {}) {
  return async function handler(request, response) {
    response.setHeader('Cache-Control', 'no-store')
    if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
    try {
      const user = await authenticate(request)
      if (!user) return response.status(401).json({ error: 'AUTHENTICATION_REQUIRED' })
      const { action, role, displayName } = request.body ?? {}
      const ref = user.db.doc(`profiles/${user.uid}`)
      if (action === 'get') {
        const current = await ref.get()
        if (!current.exists || !['teacher', 'student'].includes(current.data()?.role)) return response.status(404).json({ error: 'PROFILE_NOT_FOUND' })
        return response.status(200).json({ role: current.data().role })
      }
      const name = nameOf(displayName)
      if (!['teacher', 'student'].includes(role) || !name) return response.status(400).json({ error: 'INVALID_REQUEST' })
      const profile = await user.db.runTransaction(async (tx) => {
        const current = await tx.get(ref)
        if (current.exists) {
          if (current.data()?.role !== role) throw failure(409, 'ROLE_CONFLICT')
          return current.data()
        }
        const value = { role, displayName: name, createdAt: new Date().toISOString() }
        tx.create(ref, value)
        return value
      })
      return response.status(200).json({ role: profile.role })
    } catch (error) {
      const safe = ['ROLE_CONFLICT'].includes(error?.code)
      if (!safe) console.error('Curi0 profile initialization failed', { code: error?.code ?? 'UNKNOWN' })
      return response.status(safe ? error.status : 500).json({ error: safe ? error.code : 'PROFILE_UNAVAILABLE' })
    }
  }
}

export default createProfileHandler()
