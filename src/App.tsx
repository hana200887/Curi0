import { useEffect, useState } from 'react'
import { onAuthStateChanged, signOut, updateProfile, type User } from 'firebase/auth'
import StudentWorkspace from './StudentWorkspace'
import TeacherWorkspace from './TeacherWorkspace'
import { auth } from './firebase'
import { ensureProfile } from './profile'
import './App.css'

type Role = 'teacher' | 'student'
type AccountState = Role | 'guest' | 'loading' | 'unassigned'

async function profileRole(user: User): Promise<Role | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ action: 'get' }), signal: AbortSignal.timeout(10_000) })
    if (response.ok) {
      const data: unknown = await response.json()
      const role = data && typeof data === 'object' ? (data as { role?: unknown }).role : null
      if (role === 'teacher' || role === 'student') return role
    }
    if (response.status !== 404) return null
    await new Promise(resolve => setTimeout(resolve, 250))
  }
  return null
}

function CompleteProfile({ user, onComplete }: { user: User; onComplete: (role: Role) => void }) {
  const [displayName, setDisplayName] = useState(user.displayName ?? '')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function complete(role: Role) {
    const name = displayName.trim()
    if (name.length < 2 || name.length > 80) { setNotice('Nhập họ tên từ 2 đến 80 ký tự.'); return }
    setBusy(true); setNotice('')
    try {
      await updateProfile(user, { displayName: name })
      await ensureProfile(user, role, name)
      onComplete(role)
    } catch { setNotice('Chưa thể thiết lập vai trò. Hãy thử lại hoặc đăng xuất rồi đăng nhập lại.') } finally { setBusy(false) }
  }

  return <main className="role-check"><h1>Hoàn tất tài khoản Curi0</h1><p>Tài khoản này chưa có vai trò. Chọn đúng vai trò một lần để tiếp tục.</p><label>Họ tên hiển thị<input autoComplete="name" maxLength={80} required value={displayName} onChange={event => setDisplayName(event.target.value)} /></label><div className="profile-actions"><button className="primary" disabled={busy} onClick={() => void complete('student')}>Tôi là học sinh</button><button className="soft-button" disabled={busy} onClick={() => void complete('teacher')}>Tôi là giáo viên</button></div>{notice && <p className="notice" role="status">{notice}</p>}<button className="soft-button" disabled={busy} onClick={() => { if (auth) void signOut(auth) }}>Đăng xuất</button></main>
}

export default function App() {
  const [view, setView] = useState<Role>('teacher')
  const [account, setAccount] = useState<AccountState>(auth ? 'loading' : 'guest')
  const [authenticatedUser, setAuthenticatedUser] = useState<User | null>(null)

  useEffect(() => auth ? onAuthStateChanged(auth, user => {
    setAuthenticatedUser(user)
    if (!user) { setAccount('guest'); return }
    setAccount('loading')
    void profileRole(user).then(role => { setAccount(role ?? 'unassigned'); if (role) setView(role) }).catch(() => setAccount('unassigned'))
  }) : undefined, [])

  if (account === 'loading') return <main className="role-check"><p>Đang xác minh quyền truy cập…</p></main>
  if (account === 'unassigned' && authenticatedUser) return <CompleteProfile user={authenticatedUser} onComplete={role => { setView(role); setAccount(role) }} />
  if (account === 'teacher') return <TeacherWorkspace />
  if (account === 'student') return <StudentWorkspace onOpenTeacher={() => {}} canOpenTeacher={false} />
  return view === 'teacher' ? <TeacherWorkspace onOpenStudent={() => setView('student')} /> : <StudentWorkspace onOpenTeacher={() => setView('teacher')} />
}
