import { useEffect, useState } from 'react'
import { browserLocalPersistence, createUserWithEmailAndPassword, onAuthStateChanged, setPersistence, signInWithEmailAndPassword, signOut, updateProfile, type User } from 'firebase/auth'
import { authenticationError, registrationError } from './auth-form.js'
import { auth, firebaseConfigured } from './firebase'
import { ensureProfile } from './profile'
import { buildClassDashboard, buildStudentReviewDashboard } from './assessment.js'
import { readWorkspace, writeWorkspace, type Classroom, type Draft, type LocalWorkspace } from './local-workspace.js'
import AssessmentEditor, { downloadCsv, newDraft } from './AssessmentEditor'
import './App.css'
import './workspace.css'
import './redesign.css'

type Page = 'overview' | 'assessments' | 'students' | 'settings'
type Student = { id: string; name: string }
type Attempt = { studentId: string; answers: Record<string, string>; scorePercent: number; correct: number; incorrect: number; unanswered: number; durationSeconds: number; topicStats: { topic: string; correct: number; total: number; percent: number }[] }
type Progress = { studentId: string; status: 'in_progress' | 'expired' }
type Insight = { draft: string; approvedDraft: string; evidence: string[]; status: 'teacher_review_required' | 'approved' }
const pages: [Page, string][] = [['overview', 'Tổng quan lớp'], ['assessments', 'Đề kiểm tra'], ['students', 'Học sinh'], ['settings', 'Cài đặt lớp']]

function localDateTime(value: string | null | undefined) {
  if (!value || !Number.isFinite(Date.parse(value))) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function isoOrNull(value: string) {
  return value ? new Date(value).toISOString() : null
}

function assignmentSummary(assignment: Draft['assignment']) {
  if (!assignment?.opensAt && !assignment?.closesAt) return 'Mở ngay · chưa đặt hạn nộp'
  const display = (value: string | null) => value ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : 'ngay'
  return `Mở ${display(assignment.opensAt)} · đóng ${display(assignment.closesAt)}`
}

async function request(user: User, action: string, values: object = {}) {
  const response = await fetch('/api/teacher-workspace', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ action, ...values }), signal: AbortSignal.timeout(20000) })
  const body = await response.json()
  if (!response.ok) throw Error(response.status === 401 ? 'Phiên đăng nhập không hợp lệ hoặc máy chủ chưa cấu hình Firebase.' : response.status === 403 ? 'Bạn không có quyền giáo viên ở lớp này.' : response.status === 409 ? 'Đề đã giao hoặc lớp đã lưu trữ; không thể thay đổi.' : 'Thao tác chưa thành công. Kiểm tra kết nối và thử lại.')
  return body
}

export default function TeacherWorkspace({ onOpenStudent }: { onOpenStudent?: () => void }) {
  const [user, setUser] = useState<User | null>(null)
  const [localMode, setLocalMode] = useState(!firebaseConfigured)
  const [authReady, setAuthReady] = useState(!auth)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [local, setLocal] = useState<LocalWorkspace>({ classes: [] })
  const [classes, setClasses] = useState<Classroom[]>([])
  const [classId, setClassId] = useState('')
  const [page, setPage] = useState<Page>('assessments')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [editor, setEditor] = useState<Draft | null>(null)
  const [settingsName, setSettingsName] = useState('')
  const [newClassName, setNewClassName] = useState('')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const [fatal, setFatal] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [resultDraft, setResultDraft] = useState<Draft | null>(null)
  const [previewDraft, setPreviewDraft] = useState<Draft | null>(null)
  const [attempts, setAttempts] = useState<Attempt[]>([])
  const [progress, setProgress] = useState<Progress[]>([])
  const [selectedStudent, setSelectedStudent] = useState('')
  const [insightDraft, setInsightDraft] = useState('')
  const [insightStatus, setInsightStatus] = useState<'idle' | 'review' | 'approved'>('idle')
  const [insightEvidence, setInsightEvidence] = useState<string[]>([])
  const [studentInsightDraft, setStudentInsightDraft] = useState('')
  const [studentInsightStatus, setStudentInsightStatus] = useState<'idle' | 'review' | 'approved'>('idle')
  const [studentInsightEvidence, setStudentInsightEvidence] = useState<string[]>([])
  const [scheduleTarget, setScheduleTarget] = useState<Draft | null>(null)
  const [scheduleOpensAt, setScheduleOpensAt] = useState('')
  const [scheduleClosesAt, setScheduleClosesAt] = useState('')
  const currentClass = classes.find(item => item.id === classId)
  const online = !localMode && Boolean(user)

  useEffect(() => {
    if (!auth) return
    return onAuthStateChanged(auth, next => { setUser(next); setAuthReady(true) })
  }, [])
  useEffect(() => {
    if (!localMode) return
    try { const saved = readWorkspace(localStorage); setLocal(saved); setClasses(saved.classes); setClassId(saved.classes[0]?.id ?? '') }
    catch { setFatal('Không đọc được dữ liệu trên máy. Không ghi đè để tránh mất đề; hãy giữ nguyên dữ liệu trình duyệt và liên hệ hỗ trợ.') }
  }, [localMode])
  useEffect(() => {
    if (!online || !user) return
    let cancelled = false
    setLoading(true)
    request(user, 'list').then(body => { if (!cancelled) { setClasses(body.classes); setClassId(body.classes[0]?.id ?? '') } }).catch(error => { if (!cancelled) setNotice(error.message) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [online, user])
  useEffect(() => {
    setResultDraft(null); setAttempts([]); setStudents([]); setDrafts([]); setSelectedStudent('')
    if (!classId) return
    if (localMode) {
      const classroom = local.classes.find(item => item.id === classId)
      setDrafts(classroom?.assessments ?? [])
      setSettingsName(classroom?.name ?? '')
      return
    }
    if (!user) return
    let cancelled = false
    setLoading(true)
    request(user, 'load', { classId }).then(body => {
      if (cancelled) return
      setDrafts(body.assessments); setStudents(body.students); setSettingsName(body.settings.name)
      setClasses(previous => previous.map(item => item.id === classId ? { ...item, ...body.settings } : item))
    }).catch(error => { if (!cancelled) setNotice(error.message) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [classId, localMode, local, user])
  useEffect(() => {
    if (selectedStudent) document.getElementById('student-review')?.scrollIntoView({ block: 'start' })
  }, [selectedStudent])

  function persist(next: LocalWorkspace) {
    if (fatal) throw Error(fatal)
    writeWorkspace(localStorage, next, local)
    setLocal(next); setClasses(next.classes)
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setNotice('')
    try { await action() } catch (error) { const message = error instanceof Error ? error.message : 'Thao tác chưa thành công.'; setNotice(authenticationError(message) ?? message) } finally { setBusy(false) }
  }
  async function createClass() {
    const name = newClassName.trim()
    if (name.length < 2 || name.length > 80) throw Error('Tên lớp cần 2–80 ký tự.')
    if (localMode) {
      const classroom = { id: `local-${crypto.randomUUID()}`, name, joinCode: '', archived: false, assessments: [] }
      persist({ classes: [...local.classes, classroom] }); setClassId(classroom.id)
    } else if (user) {
      const body = await request(user, 'create-class', { name })
      setClasses(previous => [...previous, { id: body.classId, name, joinCode: body.joinCode, archived: false }]); setClassId(body.classId)
    }
    setNewClassName(''); setNotice(localMode ? 'Đã lưu lớp soạn đề trên trình duyệt này.' : 'Đã tạo lớp trên máy chủ.')
  }
  async function saveDraft(draft: Draft) {
    setBusy(true)
    try {
      if (!currentClass || currentClass.archived) throw Error('Chọn một lớp đang hoạt động trước khi lưu.')
      if (localMode) persist({ classes: local.classes.map(item => item.id === classId ? { ...item, assessments: [...(item.assessments ?? []).filter(old => old.id !== draft.id), draft] } : item) })
      else if (user) {
        await request(user, 'save-assessment', { classId, draft })
        setDrafts(previous => [...previous.filter(old => old.id !== draft.id), draft])
      } else throw Error('Cần đăng nhập để lưu đề.')
      setEditor(null); setNotice(localMode ? 'Đã lưu bản nháp trên máy này. Chưa đồng bộ hoặc giao cho học sinh.' : 'Đã lưu bản nháp trên máy chủ.')
    } finally { setBusy(false) }
  }
  async function publish(draft: Draft) {
    if (!user || localMode) throw Error('Cần cấu hình Firebase và đăng nhập để giao đề.')
    await request(user, 'publish', { classId, assessmentId: draft.id })
    setDrafts(previous => previous.map(item => item.id === draft.id ? { ...item, status: 'published', assignment: { opensAt: null, closesAt: null } } : item))
    setNotice('Đã giao đề và khóa đáp án trên máy chủ.')
  }
  function editSchedule(draft: Draft) {
    setScheduleTarget(draft); setScheduleOpensAt(localDateTime(draft.assignment?.opensAt)); setScheduleClosesAt(localDateTime(draft.assignment?.closesAt))
  }
  async function saveSchedule() {
    if (!user || !scheduleTarget) return
    const assignment = { opensAt: isoOrNull(scheduleOpensAt), closesAt: isoOrNull(scheduleClosesAt) }
    if (assignment.opensAt && assignment.closesAt && Date.parse(assignment.closesAt) <= Date.parse(assignment.opensAt)) throw Error('Giờ đóng phải sau giờ mở.')
    await request(user, 'update-assignment', { classId, assessmentId: scheduleTarget.id, assignment })
    setDrafts(previous => previous.map(item => item.id === scheduleTarget.id ? { ...item, assignment } : item))
    setScheduleTarget(null); setNotice('Đã lưu lịch giao bài.')
  }
  async function saveSettings(archived: boolean) {
    const name = settingsName.trim()
    if (name.length < 2 || name.length > 80) throw Error('Tên lớp cần 2–80 ký tự.')
    if (localMode) persist({ classes: local.classes.map(item => item.id === classId ? { ...item, name, archived } : item) })
    else if (user) { await request(user, 'update-class', { classId, name, archived }); setClasses(previous => previous.map(item => item.id === classId ? { ...item, name, archived } : item)) }
    setNotice('Đã lưu cài đặt lớp.')
  }
  async function showResults(draft: Draft) {
    if (!user) return
    const body = await request(user, 'results', { classId, assessmentId: draft.id })
    const insight = body.insight as Insight | null
    setAttempts(body.attempts); setProgress(Array.isArray(body.progress) ? body.progress : []); setResultDraft(draft); setSelectedStudent(''); setInsightDraft(insight?.approvedDraft || insight?.draft || ''); setInsightEvidence(insight?.evidence ?? []); setInsightStatus(insight?.status === 'approved' ? 'approved' : insight ? 'review' : 'idle'); setStudentInsightDraft(''); setStudentInsightEvidence([]); setStudentInsightStatus('idle'); setPage('students')
  }
  async function generateInsight() {
    if (!user || !resultDraft || !classId || attempts.length === 0) throw Error('Cần có ít nhất một bài nộp thật để tạo nhận xét AI.')
    const response = await fetch('/api/ai-insight', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ classId, assessmentId: resultDraft.id }), signal: AbortSignal.timeout(20_000) })
    const body = await response.json()
    if (!response.ok || typeof body.draft !== 'string') throw Error(response.status === 503 ? 'Gemini chưa được cấu hình trên máy chủ.' : 'Chưa tạo được nhận xét AI. Hãy thử lại.')
    setInsightDraft(body.draft); setInsightEvidence(Array.isArray(body.evidence) ? body.evidence.filter((item: unknown) => typeof item === 'string') : []); setInsightStatus('review')
  }
  async function approveInsight() {
    if (!user || !resultDraft || !classId || insightDraft.trim().length < 20) throw Error('Nhận xét cần ít nhất 20 ký tự trước khi duyệt.')
    const response = await fetch('/api/approve-insight', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ classId, assessmentId: resultDraft.id, draft: insightDraft.trim() }), signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw Error('Chưa duyệt được nhận xét. Hãy thử lại.')
    setInsightStatus('approved'); setNotice('Đã duyệt nhận xét AI cho giáo viên.')
  }
  async function generateStudentInsight() {
    if (!user || !resultDraft || !classId || !selectedAttempt) throw Error('Chọn một bài nộp thật trước khi tạo nhận xét AI.')
    const response = await fetch('/api/student-insight', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ classId, assessmentId: resultDraft.id, studentId: selectedAttempt.studentId }), signal: AbortSignal.timeout(20_000) })
    const body = await response.json().catch(() => null)
    if (!response.ok || typeof body?.draft !== 'string') throw Error(response.status === 503 ? 'Gemini chưa được cấu hình trên máy chủ.' : 'Chưa tạo được nhận xét AI cho học sinh. Hãy thử lại.')
    setStudentInsightDraft(body.draft); setStudentInsightEvidence(Array.isArray(body.evidence) ? body.evidence.filter((item: unknown) => typeof item === 'string') : []); setStudentInsightStatus('review')
  }
  async function approveStudentInsight() {
    if (!user || !resultDraft || !classId || !selectedAttempt || studentInsightDraft.trim().length < 20) throw Error('Nhận xét cần ít nhất 20 ký tự trước khi duyệt.')
    const response = await fetch('/api/approve-student-insight', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ classId, assessmentId: resultDraft.id, studentId: selectedAttempt.studentId, draft: studentInsightDraft.trim() }), signal: AbortSignal.timeout(20_000) })
    if (!response.ok) throw Error('Chưa duyệt được nhận xét học sinh. Hãy thử lại.')
    setStudentInsightStatus('approved'); setNotice('Đã duyệt nhận xét AI cho hồ sơ học sinh.')
  }
  async function selectStudent(studentId: string) {
    setSelectedStudent(studentId); setStudentInsightDraft(''); setStudentInsightEvidence([]); setStudentInsightStatus('idle')
    if (!user || !resultDraft || !classId) return
    const body = await request(user, 'student-insight', { classId, assessmentId: resultDraft.id, studentId })
    const insight = body.insight as Insight | null
    if (!insight) return
    setStudentInsightDraft(insight.approvedDraft || insight.draft)
    setStudentInsightEvidence(insight.evidence ?? [])
    setStudentInsightStatus(insight.status === 'approved' ? 'approved' : 'review')
  }
  function navigate(next: Page) {
    if (editor && !window.confirm('Rời trình soạn đề và bỏ thay đổi chưa lưu?')) return
    setEditor(null); setPage(next); setSearch(''); setNotice(''); setResultDraft(null); setAttempts([]); setProgress([]); setSelectedStudent(''); setPreviewDraft(null)
  }
  const selectedAttempt = attempts.find(item => item.studentId === selectedStudent)
  const studentDashboard = resultDraft && selectedAttempt ? buildStudentReviewDashboard({ assessment: { questions: resultDraft.questions }, attempt: selectedAttempt }) : null
  const classDashboard = resultDraft ? buildClassDashboard({ roster: students.map(item => ({ id: item.id, displayName: item.name })), assessment: { questions: resultDraft.questions }, attempts, progress }) : null
  const progressLabel = (studentId: string) => {
    const status = classDashboard?.studentProgress.find(item => item.studentId === studentId)?.status
    return status === 'in_progress' ? 'Đang làm' : status === 'expired' ? 'Hết lượt' : status === 'submitted' ? 'Đã nộp' : 'Chưa bắt đầu'
  }
  if (!authReady) return <p className="panel">Đang kiểm tra phiên đăng nhập…</p>
  return <main className="teacher-app">
    <header className="topbar"><a className="brand" href="#" onClick={e => { e.preventDefault(); navigate('overview') }}><span>c</span> Curi0</a><p className="product-label">Không gian làm việc của giáo viên</p><button className="soft-button" onClick={onOpenStudent}>Học sinh</button><span className="badge">{online ? user?.email : 'Soạn đề trên máy'}</span>{online && <button disabled={busy} className="soft-button" onClick={() => { if (!editor || window.confirm('Đăng xuất và bỏ thay đổi chưa lưu?')) void run(async () => { if (auth) await signOut(auth); setClasses([]); setClassId(''); setDrafts([]); setStudents([]); setEditor(null); setAttempts([]) }) }}>Đăng xuất</button>}</header>
    {!localMode && !user ? <section className="login panel"><h1>{authMode === 'login' ? 'Đăng nhập giáo viên' : 'Đăng ký giáo viên'}</h1><p>{authMode === 'login' ? 'Dùng tài khoản đã được tạo trong Firebase Authentication.' : 'Đăng ký tạo tài khoản; quyền giáo viên được xác lập khi bạn tạo lớp đầu tiên.'}</p><form onSubmit={e => { e.preventDefault(); void run(async () => { if (!auth) throw Error('Firebase chưa cấu hình.'); await setPersistence(auth, browserLocalPersistence); if (authMode === 'login') { await signInWithEmailAndPassword(auth, email, password) } else { const error = registrationError({ name: displayName, email, password, confirmation }); if (error) throw Error(error); const credential = await createUserWithEmailAndPassword(auth, email, password); await updateProfile(credential.user, { displayName: displayName.trim() }); await ensureProfile(credential.user, 'teacher', displayName.trim()) } setPassword(''); setConfirmation('') }) }}>
      {authMode === 'register' && <label>Họ tên hiển thị<input autoComplete="name" maxLength={80} required value={displayName} onChange={e => setDisplayName(e.target.value)} /></label>}<label>Email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label><label>Mật khẩu<input type="password" minLength={8} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} required value={password} onChange={e => setPassword(e.target.value)} /></label>{authMode === 'register' && <label>Xác nhận mật khẩu<input type="password" minLength={8} autoComplete="new-password" required value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>}<button disabled={busy} className="primary">{authMode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản giáo viên'}</button></form><button className="soft-button" disabled={busy} onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>{authMode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}</button><button className="soft-button" onClick={() => setLocalMode(true)}>Soạn đề trên máy, chưa giao lớp</button></section> : <section className="shell">
      <aside className="sidebar"><p className="eyebrow">Lớp đang mở</p><label>Chọn lớp<select aria-label="Chọn lớp" value={classId} disabled={busy || loading || Boolean(editor)} onChange={e => setClassId(e.target.value)}><option value="">Chọn lớp…</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}{item.archived ? ' (lưu trữ)' : ''}</option>)}</select></label><nav aria-label="Quản lý lớp">{pages.map(([id, label]) => { const active = page === id || (id === 'assessments' && Boolean(resultDraft)); return <button key={id} aria-current={active ? 'page' : undefined} className={`class-button ${active ? 'active' : ''}`} disabled={busy} onClick={() => navigate(id)}>{label}</button> })}</nav><form onSubmit={e => { e.preventDefault(); void run(createClass) }}><label>Tên lớp mới<input maxLength={80} value={newClassName} onChange={e => setNewClassName(e.target.value)} placeholder="11A1 · Vật lý" /></label><button className="outline-button" disabled={busy || Boolean(fatal) || Boolean(editor)}>+ Tạo lớp</button></form></aside>
      <div className="workspace">
        {page === 'students' && resultDraft && (insightEvidence.length > 0 || studentInsightEvidence.length > 0) && <section className="panel"><p className="eyebrow">Bằng chứng cho nhận xét AI</p>{insightEvidence.length > 0 && <><h2>Nhận xét cả lớp</h2><ul>{insightEvidence.map((item, index) => <li key={`class-${index}-${item}`}>{item}</li>)}</ul></>}{studentInsightEvidence.length > 0 && <><h2>Nhận xét học sinh đang chọn</h2><ul>{studentInsightEvidence.map((item, index) => <li key={`student-${index}-${item}`}>{item}</li>)}</ul></>}</section>}
        {page === 'students' && resultDraft && progress.length > 0 && <section className="panel"><p className="eyebrow">Tiến độ làm bài</p><h2>{progress.filter(item => item.status === 'in_progress').length} đang làm · {progress.filter(item => item.status === 'expired').length} hết lượt</h2>{progress.map(item => <p key={item.studentId}><strong>{students.find(student => student.id === item.studentId)?.name ?? 'Học sinh'}</strong> · {item.status === 'in_progress' ? 'Đang làm bài' : 'Hết thời gian, chưa nộp'}</p>)}</section>}
        {localMode && <aside className="mode-note">Chế độ soạn đề trên máy: chỉ lưu trong trình duyệt này, không có tài khoản học sinh hoặc đồng bộ. Xuất CSV để sao lưu đề. {firebaseConfigured ? <button className="soft-button" disabled={Boolean(editor)} onClick={() => { setLocalMode(false); setClassId(''); setClasses([]) }}>Đăng nhập để làm việc trực tuyến</button> : 'Firebase chưa được cấu hình; chức năng giao đề trực tuyến đang khóa.'}</aside>}
        {fatal && <p role="alert" className="inline-message">{fatal}</p>}
        {loading ? <p role="status">Đang tải dữ liệu lớp…</p> : editor ? <AssessmentEditor key={editor.id} initial={editor} busy={busy} onSave={saveDraft} onClose={() => setEditor(null)} /> : <>
          <div className="workspace-head"><div><p className="eyebrow">{currentClass?.name ?? 'Bắt đầu với một lớp mới'}</p><h1>{resultDraft ? `Kết quả: ${resultDraft.title}` : pages.find(([id]) => id === page)?.[1]}</h1><p className="lede">{resultDraft ? 'Chọn một học sinh đã nộp để xem đầy đủ câu hỏi, đáp án và bằng chứng bài làm.' : currentClass?.archived ? 'Lớp đã lưu trữ. Có thể khôi phục trong Cài đặt lớp.' : 'Soạn đề, quản lý lớp và xem kết quả từ bài nộp thực tế.'}</p></div>{currentClass && <button className="primary" disabled={busy || currentClass.archived || Boolean(fatal)} onClick={() => setEditor(newDraft())}>+ Tạo đề mới</button>}</div>
          {!currentClass ? <section className="panel empty-state"><h2>Chưa có lớp nào được chọn</h2><p>Nhập tên lớp ở thanh bên để bắt đầu. Hệ thống không tạo sẵn học sinh hoặc điểm mẫu.</p></section> : <>
            {page === 'overview' && <><section className="metric-grid"><article><span>Đề đã lưu</span><strong>{drafts.length}</strong></article><article><span>Đề đã giao</span><strong>{drafts.filter(item => item.status === 'published').length}</strong></article><article><span>Học sinh trong lớp</span><strong>{localMode ? '—' : students.length}</strong></article></section><section className="panel"><h2>Kết quả theo từng đề</h2><p>Chọn “Kết quả” tại đề đã giao để tải bài nộp từ máy chủ. Chưa tải bài nộp thì không hiển thị điểm hoặc nhận xét AI.</p><button className="soft-button" onClick={() => navigate('assessments')}>Mở danh sách đề</button></section></>}
            {page === 'assessments' && <><label className="search-field">Tìm đề<input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nhập tên đề…" /></label>{drafts.length === 0 && <section className="panel empty-state"><h2>Chưa có đề kiểm tra</h2><p>Tạo đề bằng cách dán nội dung từ Word, nhập CSV hoặc soạn từng câu.</p></section>}{drafts.filter(item => item.title.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))).map(item => <article className="panel assessment-row" key={item.id}><div><span className={`badge ${item.status === 'published' ? 'approved' : 'pending'}`}>{item.status === 'published' ? 'Đã giao · khóa đáp án' : 'Bản nháp'}</span><h2>{item.title}</h2><p>{item.questions.length} câu · {item.durationMinutes} phút{item.status === 'published' ? ` · ${assignmentSummary(item.assignment)}` : ''}</p></div><div className="panel-actions"><button className="soft-button" onClick={() => setPreviewDraft(item)}>Xem nội dung đề</button><button className="soft-button" disabled={busy || currentClass.archived} onClick={() => setEditor(item.status === 'published' ? { ...item, id: crypto.randomUUID(), title: `${item.title.slice(0, 110)} (bản sao)`, status: 'draft', assignment: undefined } : item)}>{item.status === 'published' ? 'Sao chép để sửa' : 'Mở / sửa'}</button><button className="soft-button" disabled={busy} onClick={() => { try { downloadCsv(item.questions) } catch { setNotice('Không xuất được CSV; nội dung có thể không an toàn cho bảng tính.') } }}>Xuất CSV</button>{item.status === 'draft' ? <button className="primary" disabled={!online || busy || currentClass.archived} onClick={() => { if (window.confirm(`Giao “${item.title}” cho ${currentClass.name}? Nội dung và đáp án sẽ bị khóa.`)) void run(() => publish(item)) }}>Giao cho lớp</button> : <><button className="soft-button" disabled={busy || currentClass.archived} onClick={() => editSchedule(item)}>Lịch giao</button><button className="primary" disabled={busy} onClick={() => void run(() => showResults(item))}>Kết quả</button></>}</div></article>)}{previewDraft && <section className="panel assessment-preview"><div className="panel-heading"><div><p className="eyebrow">Xem đề trước khi giao</p><h2>Nội dung đề: {previewDraft.title}</h2></div><button className="soft-button" onClick={() => setPreviewDraft(null)}>Đóng</button></div><p>{previewDraft.questions.length} câu · {previewDraft.durationMinutes} phút. Đáp án chỉ hiển thị cho giáo viên.</p>{previewDraft.questions.map((question, index) => <article className="question-preview" key={question.id}><strong>Câu {index + 1} · {question.topic}</strong><p>{question.prompt}</p><ol type="A">{question.choices.map((choice, choiceIndex) => <li className={String.fromCharCode(65 + choiceIndex) === question.correctChoice ? 'correct-choice' : ''} key={`${question.id}-${choiceIndex}`}>{choice}{String.fromCharCode(65 + choiceIndex) === question.correctChoice ? ' · Đáp án đúng' : ''}</li>)}</ol></article>)}</section>}{scheduleTarget && <section className="panel schedule-panel"><div className="panel-heading"><div><p className="eyebrow">Lịch giao bài</p><h2>{scheduleTarget.title}</h2></div><button className="soft-button" type="button" onClick={() => setScheduleTarget(null)}>Đóng</button></div><p>Để trống giờ mở để cho phép làm ngay; để trống giờ đóng nếu chưa đặt hạn nộp. Mỗi học sinh hiện có một lượt làm.</p><form onSubmit={event => { event.preventDefault(); void run(saveSchedule) }}><div className="form-grid"><label>Giờ mở<input type="datetime-local" value={scheduleOpensAt} onChange={event => setScheduleOpensAt(event.target.value)} /></label><label>Giờ đóng<input type="datetime-local" value={scheduleClosesAt} onChange={event => setScheduleClosesAt(event.target.value)} /></label></div><button className="primary" disabled={busy}>Lưu lịch giao</button></form></section>}</>}
            {page === 'students' && <section className="panel"><h2>{resultDraft ? `Kết quả: ${resultDraft.title}` : 'Danh sách học sinh'}</h2>{localMode ? <p>Quản lý học sinh cần đăng nhập và lưu dữ liệu trên máy chủ. Chế độ soạn đề không tạo hồ sơ học sinh giả.</p> : <><p>Mã tham gia lớp: <strong>{currentClass.joinCode || 'Chưa có mã'}</strong></p><label>Tìm học sinh<input value={search} onChange={e => setSearch(e.target.value)} /></label>{students.length === 0 && <p>Chưa có học sinh tham gia lớp.</p>}{resultDraft && <p>{attempts.length} bài nộp · Điểm trung bình: {attempts.length ? `${Math.round(attempts.reduce((sum, item) => sum + item.scorePercent, 0) / attempts.length)}/100` : 'Chưa có dữ liệu'}</p>}{students.filter(item => item.name.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi'))).map(item => { const attempt = attempts.find(row => row.studentId === item.id); return <button className="student-row" disabled={busy} key={item.id} onClick={() => void run(() => selectStudent(item.id))}><span>{item.name}</span><strong>{resultDraft ? attempt ? `${attempt.scorePercent}/100 · Đã nộp` : progressLabel(item.id) : 'Xem hồ sơ'}</strong></button> })}</>}
              {selectedStudent && <article id="student-review" className="student-focus student-review-dashboard"><div><p className="eyebrow">Hồ sơ sau nộp bài</p><h2>{students.find(item => item.id === selectedStudent)?.name}</h2>{!resultDraft ? <p>Để xem điểm và bài làm, mở “Kết quả” của một đề đã giao.</p> : !selectedAttempt ? <p>Chưa nộp bài này; không đánh giá học sinh khi thiếu bằng chứng.</p> : studentDashboard && <><section className="student-review-metrics"><article><span>Điểm</span><strong>{selectedAttempt.scorePercent}<small>/100</small></strong></article><article><span>Độ chính xác</span><strong>{studentDashboard.accuracy}%</strong></article><article><span>Thời gian</span><strong>{Math.max(1, Math.round(selectedAttempt.durationSeconds / 60))}<small> phút</small></strong></article></section><section className="student-review-grid"><article><h3>Năng lực theo chủ đề</h3>{selectedAttempt.topicStats.map(topic => <div className="mastery-row" key={topic.topic}><div><span>{topic.topic}</span><b>{topic.correct}/{topic.total} · {topic.percent}%</b></div><i aria-label={`${topic.topic} ${topic.percent}%`}><em style={{ width: `${topic.percent}%` }} /></i></div>)}<p className="panel-note">Ưu tiên ôn: <strong>{studentDashboard.revisionFocus ? `${studentDashboard.revisionFocus.topic} (${studentDashboard.revisionFocus.percent}%)` : 'Chưa đủ dữ liệu'}</strong>.</p></article><article className="student-ai-review"><div className="panel-heading"><div><p className="eyebrow">Trợ lý AI</p><h3>{studentInsightStatus === 'approved' ? 'Nhận xét đã duyệt' : 'Nhận xét cần cô duyệt'}</h3></div><span className={`badge ${studentInsightStatus === 'approved' ? 'approved' : 'pending'}`}>{studentInsightStatus === 'approved' ? 'Đã duyệt' : 'Chưa công bố'}</span></div>{studentInsightStatus === 'idle' ? <><p>Gemini đọc điểm, thời gian và các câu sai; không tự chấm điểm hay tự gửi cho học sinh.</p><button className="primary" disabled={busy} onClick={() => void run(generateStudentInsight)}>Tạo nhận xét AI</button></> : <><textarea aria-label="Nhận xét AI cho học sinh" value={studentInsightDraft} onChange={e => { setStudentInsightDraft(e.target.value); setStudentInsightStatus('review') }} maxLength={1_100} /><p className="panel-note">Cô có thể chỉnh sửa trước khi duyệt.</p><button className="primary" disabled={busy || studentInsightDraft.trim().length < 20 || studentInsightStatus === 'approved'} onClick={() => void run(approveStudentInsight)}>{studentInsightStatus === 'approved' ? 'Đã duyệt' : 'Duyệt nhận xét'}</button></>}</article></section><section className="answer-review"><div><p className="eyebrow">Bằng chứng bài làm</p><h3>Đáp án theo từng câu</h3></div>{studentDashboard.answers.map(answer => <article className={`answer-evidence ${answer.status}`} key={answer.questionId}><div><span className={`badge ${answer.status === 'correct' ? 'approved' : 'pending'}`}>{answer.status === 'correct' ? 'Đúng' : answer.status === 'incorrect' ? 'Sai' : 'Bỏ trống'}</span><b>Câu {answer.index} · {answer.topic}</b><p>{answer.prompt}</p></div><p>Học sinh: <strong>{answer.selectedChoice || 'Bỏ trống'}</strong> · Đáp án: <strong>{answer.correctChoice}</strong></p></article>)}</section></>}</div></article>}
            </section>}{page === 'students' && resultDraft && classDashboard && <section className="result-dashboard"><section className="metric-grid"><article><span>Tỷ lệ hoàn thành</span><strong>{classDashboard.completionRate}<span>%</span></strong></article><article><span>Đã nộp</span><strong>{classDashboard.progressCounts.submitted}</strong></article><article><span>Đang làm</span><strong>{classDashboard.progressCounts.inProgress}</strong></article><article><span>Chưa bắt đầu</span><strong>{classDashboard.progressCounts.notStarted}</strong></article><article><span>Hết lượt chưa nộp</span><strong>{classDashboard.progressCounts.expired}</strong></article><article><span>Điểm trung bình</span><strong>{classDashboard.averageScore ?? '—'}{classDashboard.averageScore !== null && <span>/100</span>}</strong></article></section><section className="dashboard-grid"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">Phân bố điểm</p><h2>Kết quả cả lớp</h2></div></div><div className="bars">{classDashboard.scoreBands.map(item => <div className="bar-row" key={item.label}><span>{item.label} điểm</span><div><i style={{ width: `${classDashboard.submitted ? Math.round(item.count / classDashboard.submitted * 100) : 0}%` }} /></div><b>{item.count}</b></div>)}</div><p className="panel-note">Chỉ tính các bài đã nộp.</p></article><article className="panel"><div className="panel-heading"><div><p className="eyebrow">Phân tích chủ đề</p><h2>Độ chính xác</h2></div></div>{classDashboard.topicAccuracy.length ? <div className="bars">{classDashboard.topicAccuracy.map(item => <div className="bar-row" key={item.topic}><span>{item.topic}</span><div><i style={{ width: `${item.percent}%` }} /></div><b>{item.percent}%</b></div>)}</div> : <p>Chưa có bài nộp để phân tích.</p>}</article></section><section className="dashboard-grid bottom-grid"><article className="panel"><div className="panel-heading"><div><p className="eyebrow">Phân tích bài làm</p><h2>Câu cần dạy lại</h2></div></div>{classDashboard.hardestQuestions.slice(0, 3).map(question => <div className="hard-list" key={question.questionId}><div><strong>Câu {question.questionId}</strong><span>{question.topic}</span><b>{question.correctRate}% đúng</b></div></div>)}<p className="panel-note">Số liệu được tính từ bài nộp thật; học sinh chưa nộp không bị tính là 0 điểm.</p></article><article className="panel ai-panel"><div className="panel-heading"><div><p className="eyebrow">Trợ lý AI</p><h2>{insightStatus === 'approved' ? 'Nhận xét đã duyệt' : 'Nhận xét cần giáo viên duyệt'}</h2></div><span className={`badge ${insightStatus === 'approved' ? 'approved' : 'pending'}`}>{insightStatus === 'approved' ? 'Đã duyệt' : 'Chưa công bố'}</span></div>{insightStatus === 'idle' ? <><p>Gemini chỉ đọc số liệu tổng hợp của bài làm, không tự chấm điểm hoặc công bố nhận xét.</p><button className="primary" disabled={busy || attempts.length === 0} onClick={() => void run(generateInsight)}>Tạo bản nhận xét AI</button></> : <><textarea aria-label="Bản nhận xét AI" value={insightDraft} onChange={e => { setInsightDraft(e.target.value); setInsightStatus('review') }} maxLength={900} /><p className="panel-note">Cô chỉnh sửa và duyệt lần cuối trước khi dùng nhận xét này.</p><button className="primary" disabled={busy || insightDraft.trim().length < 20 || insightStatus === 'approved'} onClick={() => void run(approveInsight)}>{insightStatus === 'approved' ? 'Đã duyệt' : 'Duyệt nhận xét'}</button></>}</article></section></section>}
            {page === 'settings' && <section className="panel settings-panel"><h2>Thông tin lớp</h2><form onSubmit={e => { e.preventDefault(); void run(() => saveSettings(currentClass.archived)) }}><label>Tên lớp<input maxLength={80} value={settingsName} onChange={e => setSettingsName(e.target.value)} /></label><p>Mã tham gia: <strong>{currentClass.joinCode || 'Chưa có – lớp chỉ lưu trên máy'}</strong></p><div className="panel-actions"><button className="primary" disabled={busy || Boolean(fatal)}>Lưu cài đặt</button><button type="button" className="soft-button" disabled={busy || Boolean(fatal)} onClick={() => { if (window.confirm(currentClass.archived ? 'Khôi phục lớp?' : 'Lưu trữ lớp? Đề cũ vẫn được giữ lại.')) void run(() => saveSettings(!currentClass.archived)) }}>{currentClass.archived ? 'Khôi phục lớp' : 'Lưu trữ lớp'}</button></div></form></section>}
          </>}
        </>}
      </div>
    </section>}
    {notice && <p className="notice" role="status">{notice}<button className="soft-button" onClick={() => setNotice('')} aria-label="Đóng thông báo">×</button></p>}
  </main>
}
