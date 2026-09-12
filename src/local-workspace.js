import { validateAssessmentDraft } from './assessment-draft.js'

const storageKey = 'curi0.authoring.v1'
function validate(state) {
  if (!state || !Array.isArray(state.classes) || state.classes.length > 100) throw Error('Dữ liệu soạn đề trên máy không hợp lệ; không ghi đè dữ liệu cũ.')
  const ids = state.classes.map(item => item?.id)
  if (new Set(ids).size !== ids.length) throw Error('Mã lớp bị trùng.')
  for (const item of state.classes) {
    if (typeof item.id !== 'string' || !/^local-[\w-]+$/.test(item.id) || typeof item.name !== 'string' || item.name.trim().length < 2 || item.name.length > 80 || typeof item.archived !== 'boolean' || item.joinCode !== '' || !Array.isArray(item.assessments)) throw Error('Dữ liệu lớp trên máy không hợp lệ.')
    if (new Set(item.assessments.map(draft => draft?.id)).size !== item.assessments.length) throw Error('Mã đề bị trùng.')
    for (const draft of item.assessments) {
      if (!draft || typeof draft.id !== 'string' || !/^[\w-]{1,80}$/.test(draft.id) || draft.status !== 'draft' || !validateAssessmentDraft(draft)) throw Error('Đề lưu trên máy không hợp lệ.')
    }
  }
  return state
}

// ponytail: offline authoring only, never store student records or cloud credentials here.
export function readWorkspace(storage) {
  const raw = storage.getItem(storageKey)
  return raw === null ? { classes: [] } : validate(JSON.parse(raw))
}

export function writeWorkspace(storage, state, expected) {
  if (expected && JSON.stringify(readWorkspace(storage)) !== JSON.stringify(expected)) throw Error('Dữ liệu đã thay đổi ở tab khác. Xuất đề đang soạn để giữ nội dung rồi tải lại trang; chưa ghi đè dữ liệu mới.')
  storage.setItem(storageKey, JSON.stringify(validate(state)))
}
