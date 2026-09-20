import { useEffect, useRef, useState } from 'react'
import { browserLocalPersistence, createUserWithEmailAndPassword, onAuthStateChanged, setPersistence, signInWithEmailAndPassword, signOut, updateProfile, type User } from 'firebase/auth'
import { authenticationError, registrationError } from './auth-form.js'
import { auth, firebaseConfigured } from './firebase'
import { ensureProfile } from './profile'
import './App.css'
import './workspace.css'
import './redesign.css'

type Attempt = { scorePercent: number; correct: number; incorrect: number; unanswered: number; durationSeconds: number; topicStats: { topic: string; correct: number; total: number; percent: number }[] }
type AssessmentList = { id: string; title: string; durationMinutes: number; assignment: { opensAt: string | null; closesAt: string | null }; attempt: Attempt | null }
type Assessment = { id: string; title: string; durationMinutes: number; questions: { id: string; topic: string; prompt: string; choices: string[] }[] }
type Feedback = { text: string } | null
type SaveState = 'idle' | 'saving' | 'saved' | 'offline'

function answerStorageKey(userId: string, classId: string, assessmentId: string) {
  return `curi0.attempt.${userId}.${classId}.${assessmentId}`
}

function savedAnswers(userId: string, classId: string, assessmentId: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(answerStorageKey(userId, classId, assessmentId))
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.fromEntries(Object.entries(parsed).filter(([id, choice]) => /^[A-Za-z0-9_-]{1,80}$/.test(id) && ['A', 'B', 'C', 'D'].includes(choice as string))) as Record<string, string> : {}
  } catch { return {} }
}

async function studentRequest(user: User, action: string, body: object = {}) {
  const response = await fetch('/api/student-workspace', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ action, ...body }), signal: AbortSignal.timeout(20_000) })
  const data = await response.json()
  if (!response.ok) throw Error(data?.error === 'ASSESSMENT_NOT_OPEN' ? 'Đề chưa đến giờ mở.' : data?.error === 'ASSESSMENT_CLOSED' ? 'Đề đã hết thời gian làm.' : response.status === 401 ? 'Phiên đăng nhập không hợp lệ hoặc Firebase chưa được cấu hình.' : response.status === 403 ? 'Tài khoản này không phải học sinh của lớp.' : response.status === 404 ? 'Lớp hoặc đề không còn khả dụng.' : response.status === 409 ? 'Lớp đã đóng hoặc tài khoản có vai trò khác.' : 'Không thể tải dữ liệu. Hãy thử lại.')
  return data
}

export default function StudentWorkspace({ onOpenTeacher, canOpenTeacher = true }: { onOpenTeacher: () => void; canOpenTeacher?: boolean }) {
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [ready, setReady] = useState(!auth)
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([])
  const [classId, setClassId] = useState('')
  const [assessments, setAssessments] = useState<AssessmentList[]>([])
  const [joiningCode, setJoiningCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [exam, setExam] = useState<Assessment | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [deadlineAt, setDeadlineAt] = useState(0)
  const [clockNow, setClockNow] = useState(0)
  const [result, setResult] = useState<Attempt | null>(null)
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [answerSaveState, setAnswerSaveState] = useState<SaveState>('idle')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const online = firebaseConfigured && Boolean(user)
  const currentClass = classes.find(item => item.id === classId)
  const pending = assessments.filter(item => !item.attempt).length
  const completed = assessments.filter(item => item.attempt).length
  const learnerName = displayName.trim() || user?.displayName || 'bạn'
  const autoSubmitStarted = useRef(false)
  const answerRevision = useRef(0)
  const savedRevision = useRef(0)
  const remainingSeconds = exam && deadlineAt ? Math.max(0, Math.ceil((deadlineAt - clockNow) / 1000)) : 0

  useEffect(() => auth ? onAuthStateChanged(auth, next => { setUser(next); setReady(true) }) : undefined, [])

  async function run(task: () => Promise<void>) {
    setBusy(true); setNotice('')
    try { await task() } catch (error) { const message = error instanceof Error ? error.message : 'Thao tác chưa thành công.'; setNotice(authenticationError(message) ?? message) } finally { setBusy(false) }
  }

  async function refreshClasses() {
    if (!user) return
    const data = await studentRequest(user, 'list')
    setClasses(data.classes)
    setClassId(current => current || data.classes[0]?.id || '')
  }

  async function refreshClass(nextClassId = classId) {
    if (!user || !nextClassId) return
    const data = await studentRequest(user, 'load', { classId: nextClassId })
    setAssessments(data.assessments); setClassId(nextClassId)
  }

  useEffect(() => { if (online) void run(refreshClasses) }, [online])
  useEffect(() => { if (online && classId) void run(() => refreshClass(classId)) }, [online, classId])
  useEffect(() => {
    if (!exam || !deadlineAt) return
    const interval = window.setInterval(() => setClockNow(Date.now()), 1_000)
    return () => window.clearInterval(interval)
  }, [exam, deadlineAt])

  async function join() {
    if (!user) return
    const data = await studentRequest(user, 'join', { joinCode: joiningCode, displayName: learnerName })
    setJoiningCode(''); setNotice(`Đã vào ${data.name}.`)
    await refreshClasses(); await refreshClass(data.classId)
  }

  async function open(item: AssessmentList) {
    if (!user) return
    const data = await studentRequest(user, 'open', { classId, assessmentId: item.id })
    if (data.attempt) { setResult(data.attempt); setFeedback(data.feedback ?? null); setExam(null); return }
    const serverStartedAt = Date.parse(data.startedAt)
    const serverDeadlineAt = Date.parse(data.deadlineAt)
    if (!Number.isFinite(serverStartedAt) || !Number.isFinite(serverDeadlineAt)) throw Error('Không mở được phiên làm bài. Hãy tải lại và thử lại.')
    const serverAnswers = data.answers && typeof data.answers === 'object' && !Array.isArray(data.answers) ? data.answers as Record<string, string> : {}
    const cachedAnswers = savedAnswers(user.uid, classId, item.id)
    const initialAnswers = Object.keys(serverAnswers).length ? serverAnswers : cachedAnswers
    autoSubmitStarted.current = false
    answerRevision.current = Number.isInteger(data.answerRevision) ? data.answerRevision : 0
    savedRevision.current = answerRevision.current
    setAnswerSaveState(Object.keys(initialAnswers).length ? 'saved' : 'idle')
    setClockNow(serverStartedAt); setExam(data.assessment); setAnswers(initialAnswers); setResult(null); setFeedback(null); setDeadlineAt(serverDeadlineAt)
    if (!Object.keys(serverAnswers).length && Object.keys(cachedAnswers).length) void persistAnswers(item.id, initialAnswers).catch(() => {})
  }

  async function persistAnswers(assessmentId: string, nextAnswers: Record<string, string>) {
    if (!user) return
    const revision = ++answerRevision.current
    setAnswerSaveState('saving')
    try {
      const data = await studentRequest(user, 'save', { classId, assessmentId, answers: nextAnswers, revision })
      const acceptedRevision = Number.isInteger(data.revision) ? data.revision : revision
      savedRevision.current = Math.max(savedRevision.current, acceptedRevision)
      if (revision === answerRevision.current) setAnswerSaveState('saved')
    } catch (error) {
      if (revision === answerRevision.current && savedRevision.current < revision) setAnswerSaveState('offline')
      throw error
    }
  }

  function chooseAnswer(questionId: string, choice: string) {
    if (!user || !exam || busy || remainingSeconds <= 0) return
    const next = { ...answers, [questionId]: choice }
    setAnswers(next)
    localStorage.setItem(answerStorageKey(user.uid, classId, exam.id), JSON.stringify(next))
    void persistAnswers(exam.id, next).catch(() => {})
  }

  async function submit() {
    if (!user || !exam) return
    if (remainingSeconds > 0) await persistAnswers(exam.id, answers)
    const response = await fetch('/api/grade-attempt', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` }, body: JSON.stringify({ classId, assessmentId: exam.id, answers, durationSeconds: 0 }), signal: AbortSignal.timeout(20_000) })
    const data = await response.json()
    if (!response.ok || !data.result) throw Error(data?.error === 'ASSESSMENT_TIME_EXPIRED' ? 'Đã quá thời hạn nộp bài.' : 'Chưa nộp được bài. Nội dung vẫn giữ trên màn hình để bạn thử lại.')
    localStorage.removeItem(answerStorageKey(user.uid, classId, exam.id))
    setResult(data.result); setExam(null); setDeadlineAt(0); setAnswerSaveState('idle'); setFeedback(data.feedback ?? null); await refreshClass()
  }

  useEffect(() => {
    if (!exam || remainingSeconds > 0 || busy || autoSubmitStarted.current) return
    autoSubmitStarted.current = true
    void run(submit)
  }, [exam, remainingSeconds, busy])

  async function authenticate() {
    if (!auth) throw Error('Firebase chưa cấu hình.')
    await setPersistence(auth, browserLocalPersistence)
    if (authMode === 'login') await signInWithEmailAndPassword(auth, email, password)
    else {
      const error = registrationError({ name: displayName, email, password, confirmation })
      if (error) throw Error(error)
      const credential = await createUserWithEmailAndPassword(auth, email, password)
      await updateProfile(credential.user, { displayName: displayName.trim() })
      await ensureProfile(credential.user, 'student', displayName.trim())
    }
    setPassword(''); setConfirmation('')
  }

  if (!ready) return <p className="panel">Đang kiểm tra đăng nhập…</p>
  return <main className="student-app">
    <header className="topbar">
      <a className="brand" href="#"><span>c</span> Curi0</a>
      <p className="product-label">Không gian làm bài của học sinh</p>
      {canOpenTeacher && <button className="soft-button" onClick={onOpenTeacher}>Giáo viên</button>}
      {online && <button className="soft-button" onClick={() => void run(async () => { if (auth) await signOut(auth); setClasses([]); setClassId(''); setExam(null); setDeadlineAt(0); setAnswerSaveState('idle') })}>Đăng xuất</button>}
    </header>
    {!firebaseConfigured ? <section className="login panel"><h1>Chế độ học sinh cần Firebase</h1><p>Chưa có cấu hình Firebase nên không thể tạo tài khoản, vào lớp hay làm đề thật.</p><button className="primary" onClick={onOpenTeacher}>Về trang giáo viên</button></section> : !user ? <section className="login panel">
      <h1>{authMode === 'login' ? 'Đăng nhập học sinh' : 'Đăng ký học sinh'}</h1>
      <p>{authMode === 'login' ? 'Dùng tài khoản đã tạo trong Firebase Authentication.' : 'Sau khi tạo tài khoản, nhập mã lớp do giáo viên cung cấp.'}</p>
      <form onSubmit={event => { event.preventDefault(); void run(authenticate) }}>
        {authMode === 'register' && <label>Họ tên hiển thị<input autoComplete="name" maxLength={80} required value={displayName} onChange={event => setDisplayName(event.target.value)} /></label>}
        <label>Email<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label>Mật khẩu<input type="password" minLength={8} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} required value={password} onChange={event => setPassword(event.target.value)} /></label>
        {authMode === 'register' && <label>Xác nhận mật khẩu<input type="password" minLength={8} autoComplete="new-password" required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>}
        <button className="primary" disabled={busy}>{authMode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản học sinh'}</button>
      </form>
      <button className="soft-button" disabled={busy} onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>{authMode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}</button>
    </section> : <section className="student-layout">
      <aside className="student-sidebar">
        <div className="student-identity"><span>{learnerName.slice(0, 1).toLocaleUpperCase()}</span><div><p>Học sinh</p><b>{learnerName}</b></div></div>
        <label>Lớp đang học<select aria-label="Chọn lớp" value={classId} disabled={Boolean(exam) || busy} onChange={event => setClassId(event.target.value)}><option value="">Chọn lớp…</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <form className="join-class-form" onSubmit={event => { event.preventDefault(); void run(join) }}>
          <p className="eyebrow">Tham gia lớp mới</p>
          <label>Mã tham gia lớp<input value={joiningCode} onChange={event => setJoiningCode(event.target.value.toUpperCase())} placeholder="CURIO-ABC123" /></label>
          <button className="soft-button full" disabled={busy}>Vào lớp</button>
        </form>
      </aside>
      <div className="student-workspace">
        <header className="student-welcome"><div><p className="eyebrow">Hôm nay</p><h1>Chào, {learnerName}!</h1><p>{currentClass ? `Bạn đang học tại ${currentClass.name}.` : 'Chọn hoặc tham gia một lớp để bắt đầu.'}</p></div>{exam && <button className="soft-button" disabled={busy} onClick={() => { if (window.confirm('Rời bài làm? Các câu đã chọn được lưu trên thiết bị này để bạn tiếp tục trước khi hết giờ.')) setExam(null) }}>Quay lại danh sách</button>}</header>
        {!exam && !result && <section className="student-stats" aria-label="Tổng quan bài kiểm tra"><article><span>Lớp đã tham gia</span><strong>{classes.length}</strong></article><article><span>Bài cần làm</span><strong>{pending}</strong></article><article><span>Đã hoàn thành</span><strong>{completed}</strong></article></section>}
        {!classId && <section className="panel empty-state"><h2>Chưa có lớp</h2><p>Nhập mã do giáo viên gửi ở thanh bên để vào lớp và nhận đề kiểm tra.</p></section>}
        {classId && !exam && !result && <section className="student-assessment-list"><div className="list-heading"><div><p className="eyebrow">Đề của lớp</p><h2>Việc cần làm</h2></div><span>{assessments.length} đề</span></div>{assessments.length === 0 ? <article className="panel empty-state"><h2>Chưa có đề được giao</h2><p>Giáo viên chưa giao đề. Khi có bài mới, đề sẽ xuất hiện tại đây.</p></article> : assessments.map(item => { const future = !item.attempt && Boolean(item.assignment.opensAt && Date.parse(item.assignment.opensAt) > Date.now()); return <article className="student-assessment-card" key={item.id}><div><span className={`badge ${item.attempt ? 'approved' : 'pending'}`}>{item.attempt ? `${item.attempt.scorePercent}/100` : future ? 'Sắp mở' : 'Cần hoàn thành'}</span><h2>{item.title}</h2><p>{item.durationMinutes} phút {item.attempt ? `· Đúng ${item.attempt.correct}, sai ${item.attempt.incorrect}, bỏ trống ${item.attempt.unanswered}` : item.assignment.opensAt ? `· Mở ${new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.assignment.opensAt))}` : '· Có thể làm ngay'}{item.assignment.closesAt ? ` · Hạn ${new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(item.assignment.closesAt))}` : ''}</p></div><button className="primary" disabled={busy || future} onClick={() => void run(() => open(item))}>{item.attempt ? 'Xem kết quả' : future ? 'Chưa mở' : 'Làm bài'}</button></article> })}</section>}
        {exam && <article className="student-exam-card"><div className="exam-summary"><span>{exam.questions.length} câu hỏi</span><span>Đã chọn {Object.keys(answers).length} câu</span><span>Thời gian còn {String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:{String(remainingSeconds % 60).padStart(2, '0')}</span><span>{answerSaveState === 'saving' ? 'Đang lưu đáp án…' : answerSaveState === 'saved' ? 'Đã lưu trên máy chủ' : answerSaveState === 'offline' ? 'Chưa lưu được — sẽ thử lại khi nộp' : 'Đồng hồ do máy chủ xác lập'}</span></div><p className="eyebrow">Bài kiểm tra</p><h2>{exam.title}</h2>{exam.questions.map((question, index) => <section className="student-question" key={question.id}><p className="eyebrow">Câu {index + 1} · {question.topic}</p><h3>{question.prompt}</h3><div>{question.choices.map((choice, choiceIndex) => { const key = 'ABCD'[choiceIndex]; return <label className={`choice ${answers[question.id] === key ? 'selected-choice' : ''}`} key={key}><input type="radio" name={question.id} checked={answers[question.id] === key} onChange={() => chooseAnswer(question.id, key)} /><b>{key}</b><span>{choice}</span></label> })}</div></section>)}<button className="primary submit-exam" disabled={busy} onClick={() => { if (window.confirm(`Nộp bài với ${Object.keys(answers).length}/${exam.questions.length} câu đã chọn?`)) void run(submit) }}>{remainingSeconds ? 'Nộp bài để chấm' : 'Đang tự động nộp bài…'}</button></article>}
        {result && <section className="student-result-card"><p className="eyebrow">Kết quả đã chấm</p><strong>{result.scorePercent}<small>/100</small></strong><h2>{result.correct} câu đúng · {result.incorrect} câu sai</h2><p>Bỏ trống {result.unanswered} câu · Thời gian {result.durationSeconds < 60 ? 'dưới 1 phút' : `${Math.round(result.durationSeconds / 60)} phút`}</p><div className="topic-result-list">{result.topicStats.map(topic => <p key={topic.topic}><span>{topic.topic}</span><b>{topic.correct}/{topic.total} · {topic.percent}%</b></p>)}</div>{feedback && <section className="approved-feedback"><p className="eyebrow">Nhận xét giáo viên đã duyệt</p><p>{feedback.text}</p></section>}<p className="result-note">Điểm được máy chủ chấm từ đáp án giáo viên đã khóa.</p><button className="soft-button" onClick={() => { setResult(null); setFeedback(null); void run(() => refreshClass()) }}>Quay lại danh sách đề</button></section>}
      </div>
    </section>}{notice && <p className="notice" role="status">{notice}</p>}
  </main>
}
