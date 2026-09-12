export type Student = { id: string; name: string; score: number | null; status: 'submitted' | 'not_submitted'; duration: string; focus: string }

export const demoClass = { id: '11a1', name: '11A1 · Vật lý', joinCode: 'CURIO-11A1', teacher: 'Cô Mai' }

export const demoAssessment = {
  id: 'physics-01',
  title: 'Kiểm tra 45 phút · Dao động điều hòa',
  questionCount: 50,
  durationMinutes: 45,
  dueLabel: 'Hạn nộp hôm nay · 16:30',
}

export const students: Student[] = [
  { id: 'minh', name: 'Nguyễn Minh', score: 86, status: 'submitted', duration: '34 phút', focus: 'Pha dao động' },
  { id: 'lan', name: 'Trần Lan', score: 74, status: 'submitted', duration: '42 phút', focus: 'Lực kéo về' },
  { id: 'an', name: 'Lê An', score: 62, status: 'submitted', duration: '45 phút', focus: 'Năng lượng' },
  { id: 'nam', name: 'Phạm Nam', score: 58, status: 'submitted', duration: '39 phút', focus: 'Lực kéo về' },
  { id: 'ha', name: 'Vũ Hà', score: 46, status: 'submitted', duration: '44 phút', focus: 'Li độ và vận tốc' },
  { id: 'hoa', name: 'Đỗ Hoa', score: null, status: 'not_submitted', duration: '—', focus: 'Chưa nộp' },
]

export const topicStats = [
  { topic: 'Dao động điều hòa', percent: 78 },
  { topic: 'Lực kéo về', percent: 42 },
  { topic: 'Năng lượng', percent: 61 },
  { topic: 'Pha dao động', percent: 69 },
]

export const hardQuestions = [
  { id: 'Câu 18', topic: 'Lực kéo về', correctRate: 29, note: 'Nhiều em nhầm chiều lực với chiều vận tốc.' },
  { id: 'Câu 32', topic: 'Năng lượng', correctRate: 38, note: 'Cần ôn mối liên hệ giữa Wđ và Wt.' },
  { id: 'Câu 41', topic: 'Pha dao động', correctRate: 44, note: 'Cần luyện quy đổi giữa phương trình và thời điểm.' },
]

export const studentDetails: Record<string, { correct: number; incorrect: number; unanswered: number; classDelta: number; topicStats: Array<{ topic: string; percent: number }>; mistakes: Array<{ question: string; topic: string; selected: string; correct: string }> }> = {
  minh: { correct: 43, incorrect: 6, unanswered: 1, classDelta: 19, topicStats: [{ topic: 'Dao động điều hòa', percent: 90 }, { topic: 'Lực kéo về', percent: 67 }, { topic: 'Năng lượng', percent: 88 }, { topic: 'Pha dao động', percent: 82 }], mistakes: [{ question: 'Câu 18', topic: 'Lực kéo về', selected: 'B', correct: 'A' }] },
  lan: { correct: 37, incorrect: 11, unanswered: 2, classDelta: 7, topicStats: [{ topic: 'Dao động điều hòa', percent: 80 }, { topic: 'Lực kéo về', percent: 33 }, { topic: 'Năng lượng', percent: 75 }, { topic: 'Pha dao động', percent: 70 }], mistakes: [{ question: 'Câu 18', topic: 'Lực kéo về', selected: 'B', correct: 'A' }, { question: 'Câu 32', topic: 'Năng lượng', selected: 'D', correct: 'C' }] },
  an: { correct: 31, incorrect: 16, unanswered: 3, classDelta: -5, topicStats: [{ topic: 'Dao động điều hòa', percent: 70 }, { topic: 'Lực kéo về', percent: 42 }, { topic: 'Năng lượng', percent: 50 }, { topic: 'Pha dao động', percent: 64 }], mistakes: [{ question: 'Câu 32', topic: 'Năng lượng', selected: 'A', correct: 'C' }] },
  nam: { correct: 29, incorrect: 18, unanswered: 3, classDelta: -9, topicStats: [{ topic: 'Dao động điều hòa', percent: 65 }, { topic: 'Lực kéo về', percent: 25 }, { topic: 'Năng lượng', percent: 63 }, { topic: 'Pha dao động', percent: 56 }], mistakes: [{ question: 'Câu 18', topic: 'Lực kéo về', selected: 'C', correct: 'A' }] },
  ha: { correct: 23, incorrect: 22, unanswered: 5, classDelta: -21, topicStats: [{ topic: 'Dao động điều hòa', percent: 55 }, { topic: 'Lực kéo về', percent: 33 }, { topic: 'Năng lượng', percent: 50 }, { topic: 'Pha dao động', percent: 46 }], mistakes: [{ question: 'Câu 41', topic: 'Pha dao động', selected: 'A', correct: 'D' }] },
  hoa: { correct: 0, incorrect: 0, unanswered: 50, classDelta: 0, topicStats: [], mistakes: [] },
}

const topics = ['Dao động điều hòa', 'Lực kéo về', 'Năng lượng', 'Pha dao động', 'Con lắc lò xo']
export const studentQuestions = Array.from({ length: 50 }, (_, index) => ({
  id: `q${index + 1}`,
  topic: topics[Math.floor(index / 10)],
  prompt: `Câu ${index + 1}. Chọn phương án phù hợp nhất với kiến thức ${topics[Math.floor(index / 10)]}.`,
  choices: ['Phương án A', 'Phương án B', 'Phương án C', 'Phương án D'],
}))
