import { cert, getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

function app() {
  if (getApps().length) return getApps()[0]
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON
  if (!raw) return null
  try { return initializeApp({ credential: cert(JSON.parse(raw)) }) } catch { return null }
}

export async function requireFirebaseUser(request) {
  const authorization = request.headers.authorization
  const token = typeof authorization === 'string' && authorization.startsWith('Bearer ') ? authorization.slice(7) : ''
  const firebaseApp = app()
  if (!firebaseApp || !token) return null
  try {
    const user = await getAuth(firebaseApp).verifyIdToken(token)
    return { uid: user.uid, db: getFirestore(firebaseApp) }
  } catch {
    return null
  }
}
