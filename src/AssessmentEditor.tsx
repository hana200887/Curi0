import { useEffect, useState } from 'react'
import type { Draft } from './local-workspace.js'
import { parseQuestions, parseQuestionCsv, exportQuestionCsv, type Question } from './assessment-import.js'
import { validateAssessmentDraft } from './assessment-draft.js'

export function downloadCsv(questions: Question[]) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', exportQuestionCsv(questions)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'curi0-de-kiem-tra.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadDraft(draft: Draft) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'curi0-ban-nhap.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const emptyQuestion = (): Question => ({ id: crypto.randomUUID(), prompt: '', topic: '', choices: ['', '', '', ''], correctChoice: '' })
export const newDraft = (): Draft => ({ id: crypto.randomUUID(), title: '', durationMinutes: 45, questions: [], status: 'draft' })

export default function AssessmentEditor({ initial, onSave, onClose, busy }: {
  initial: Draft; onSave: (draft: Draft) => Promise<void>; onClose: () => void; busy: boolean
}) {
  const [draft, setDraft] = useState(initial)
  const [text, setText] = useState('')
  const [keys, setKeys] = useState('')
  const [topic, setTopic] = useState('Chưa phân loại')
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState(false)
  const [importing, setImporting] = useState(false)
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial) || text.length > 0 || keys.length > 0
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const updateQuestion = (index: number, change: Partial<Question>) => setDraft(current => ({ ...current, questions: current.questions.map((question, i) => i === index ? { ...question, ...change } : question) }))
  function importQuestions(questions: Question[]) {
    if (draft.questions.length && !window.confirm('Thay thế các câu đang soạn bằng nội dung vừa nhập?')) return
    setDraft(current => ({ ...current, questions }))
    setText('')
    setKeys('')
    setMessage(`Đã nhập ${questions.length} câu. Kiểm tra nội dung và chọn đáp án còn thiếu trước khi lưu.`)
  }
  async function importFile(file?: File) {
    if (!file) return
    setImporting(true)
    try {
      if (file.size > 256_000 || !/\.(csv|json)$/i.test(file.name)) throw Error('Chỉ nhận CSV UTF-8 hoặc JSON, tối đa 256 KB.')
      const content = await file.text()
      if (/\.json$/i.test(file.name)) {
        const backup = JSON.parse(content)
        const valid = validateAssessmentDraft(backup)
        if (!valid) throw Error('Bản sao lưu không phải đề hợp lệ.')
        if (dirty && !window.confirm('Thay thế bản đang soạn bằng đề từ bản sao lưu?')) return
        setDraft({ id: initial.id, status: 'draft', title: valid.title, durationMinutes: valid.durationMinutes, questions: valid.studentQuestions.map(question => ({ ...question, correctChoice: valid.answerKeys[question.id] })) })
        setText(''); setKeys(''); setMessage('Đã khôi phục nội dung từ JSON. Nhấn lưu để giữ đề.')
      } else importQuestions(parseQuestionCsv(content))
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Không đọc được tệp.') } finally { setImporting(false) }
  }
  async function save() {
    if (!validateAssessmentDraft(draft)) return setMessage('Chưa lưu: tên đề 8–120 ký tự, 1–50 câu, mỗi câu cần chủ đề (2–80 ký tự), nội dung (5–700), đủ A–D và đáp án đúng. Thời gian 5–180 phút.')
    try { await onSave(draft) } catch (error) { setMessage(error instanceof Error ? error.message : 'Chưa lưu được. Nội dung vẫn được giữ trên màn hình.') }
  }
  return <section className="editor"><fieldset disabled={busy || importing} className="editor-fields">
    <div className="workspace-head"><div><p className="eyebrow">Soạn đề • 1–50 câu</p><h1>{initial.title ? 'Chỉnh sửa đề' : 'Tạo đề kiểm tra'}</h1></div><button className="soft-button" disabled={busy} onClick={() => { if (!dirty || window.confirm('Rời trang và bỏ các thay đổi chưa lưu?')) onClose() }}>Quay lại danh sách</button></div>
    <div className="form-grid panel"><label>Tên đề<input maxLength={120} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} placeholder="Kiểm tra chương Dao động" /></label><label>Thời gian (phút)<input type="number" min={5} max={180} value={draft.durationMinutes} onChange={e => setDraft({ ...draft, durationMinutes: Number(e.target.value) })} /></label></div>
    <details className="panel import-panel" open={draft.questions.length === 0}>
      <summary>Nhập nhanh từ Word hoặc CSV</summary>
      <p>Dán văn bản từ Word theo mẫu dưới đây. Mỗi lựa chọn A–D trên một dòng; không nhập ảnh hoặc công thức dạng ảnh.</p>
      <pre>{'Câu 1. Lực kéo về hướng về đâu?\nA. Vị trí cân bằng\nB. Biên dương\nC. Biên âm\nD. Theo vận tốc'}</pre>
      <label>Nội dung đề<textarea rows={8} maxLength={200000} value={text} onChange={e => setText(e.target.value)} /></label>
      <div className="form-grid"><label>Đáp án nhanh<input value={keys} maxLength={500} onChange={e => setKeys(e.target.value)} placeholder="1A 2C 3B" /></label><label>Chủ đề mặc định<input value={topic} maxLength={80} onChange={e => setTopic(e.target.value)} /></label></div>
      <div className="panel-actions"><button className="soft-button" onClick={() => { try { importQuestions(parseQuestions(text, keys, topic)) } catch (error) { setMessage(error instanceof Error ? error.message : 'Không đọc được đề.') } }}>Đọc nội dung đã dán</button><button className="soft-button" onClick={() => { try { downloadCsv([{ id: 'q1', topic: 'Dao động', prompt: 'Lực kéo về hướng về đâu?', choices: ['Vị trí cân bằng', 'Biên dương', 'Biên âm', 'Theo vận tốc'], correctChoice: 'A' }]) } catch { setMessage('Không xuất được tệp mẫu.') } }}>Tải mẫu CSV</button><label className="file-label">Nhập CSV / JSON<input type="file" accept=".csv,.json,text/csv,application/json" onChange={e => { void importFile(e.target.files?.[0]); e.target.value = '' }} /></label></div>
    </details>
    <div className="panel-actions"><button className="soft-button" onClick={() => setPreview(!preview)}>{preview ? 'Tiếp tục chỉnh sửa' : 'Xem trước nội dung'}</button><button className="soft-button" onClick={() => downloadDraft(draft)}>Sao lưu JSON</button><span>{draft.questions.length}/50 câu</span></div>
    {draft.questions.map((question, index) => <article className="panel question-editor" key={question.id}>
      <div className="panel-heading"><h2>Câu {index + 1}</h2>{!preview && <button className="soft-button" onClick={() => { if (window.confirm(`Xóa câu ${index + 1} khỏi bản đang soạn?`)) setDraft({ ...draft, questions: draft.questions.filter((_, i) => i !== index) }) }}>Xóa câu {index + 1}</button>}</div>
      {preview ? <><p className="question-text">{question.prompt}</p>{question.choices.map((choice, i) => <p key={i}>{'ABCD'[i]}. {choice}</p>)}<p className="badge">Đáp án giáo viên: {question.correctChoice || 'Chưa chọn'} · {question.topic}</p></> : <>
        <label>Chủ đề câu {index + 1}<input maxLength={80} value={question.topic} onChange={e => updateQuestion(index, { topic: e.target.value })} /></label>
        <label>Nội dung câu {index + 1}<textarea maxLength={700} value={question.prompt} onChange={e => updateQuestion(index, { prompt: e.target.value })} /></label>
        <div className="form-grid">{question.choices.map((choice, i) => <label key={i}>Câu {index + 1} – {'ABCD'[i]}<input maxLength={180} value={choice} onChange={e => updateQuestion(index, { choices: question.choices.map((old, j) => j === i ? e.target.value : old) })} /></label>)}</div>
        <label>Đáp án đúng câu {index + 1}<select value={question.correctChoice} onChange={e => updateQuestion(index, { correctChoice: e.target.value })}><option value="">Chọn đáp án</option>{['A', 'B', 'C', 'D'].map(key => <option key={key}>{key}</option>)}</select></label>
      </>}
    </article>)}
    <div className="editor-footer"><button className="soft-button" disabled={draft.questions.length >= 50 || busy} onClick={() => { setPreview(false); setDraft({ ...draft, questions: [...draft.questions, emptyQuestion()] }) }}>+ Thêm câu thủ công</button><button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu bản nháp'}</button></div>
    {message && <p className="inline-message" role="status">{message}</p>}
  </fieldset></section>
}
