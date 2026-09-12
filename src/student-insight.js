function whole(value, maximum = Number.MAX_SAFE_INTEGER) {
  return Number.isInteger(value) && value >= 0 && value <= maximum
}

export function buildStudentInsightInput(source) {
  const title = typeof source?.assessmentTitle === 'string' ? source.assessmentTitle.trim() : ''
  const attempt = source?.attempt
  if (!title || title.length > 120 || !attempt || !whole(attempt.scorePercent, 100) || !whole(attempt.durationSeconds, 10_800) || !Array.isArray(attempt.topicStats) || !Array.isArray(source?.errors)) return null
  const topicStats = attempt.topicStats.slice(0, 12).map((item) => ({ topic: item.topic, correct: item.correct, total: item.total, percent: item.percent })).filter((item) => typeof item.topic === 'string' && item.topic.length <= 80 && whole(item.correct, 50) && whole(item.total, 50) && item.total > 0 && item.correct <= item.total && whole(item.percent, 100))
  const errorEvidence = source.errors.slice(0, 8).map((item) => ({ questionId: item.questionId, topic: item.topic, prompt: item.prompt, selectedChoice: item.selectedChoice, correctChoice: item.correctChoice })).filter((item) => typeof item.questionId === 'string' && typeof item.topic === 'string' && typeof item.prompt === 'string' && item.prompt.length <= 700 && ['A', 'B', 'C', 'D'].includes(item.selectedChoice) && ['A', 'B', 'C', 'D'].includes(item.correctChoice))
  if (!topicStats.length) return null
  return { assessmentTitle: title, scorePercent: attempt.scorePercent, durationMinutes: Math.round(attempt.durationSeconds / 60), topicStats, errorEvidence }
}

export async function generateStudentInsightDraft(source, { apiKey, model = 'gemini-2.5-flash', fetchImpl = fetch }) {
  const input = buildStudentInsightInput(source)
  if (!input) return { error: 'INVALID_STUDENT_INSIGHT_INPUT' }
  if (!apiKey) return { error: 'AI_NOT_CONFIGURED' }
  const weakest = input.topicStats.slice().sort((left, right) => left.percent - right.percent)[0]
  const prompt = [
    'Viết bản nhận xét tiếng Việt tối đa 150 từ cho GIÁO VIÊN xem trước, dựa duy nhất trên kết quả kiểm tra dưới đây.',
    'Nêu một điểm làm tốt, một nội dung cần ôn, và một hoạt động dạy học tiếp theo. Không suy luận về tính cách, năng lực bẩm sinh, sức khỏe hay hoàn cảnh. Không bịa dữ liệu và không gọi học sinh bằng tên.',
    `Đề: ${input.assessmentTitle}. Điểm: ${input.scorePercent}/100. Thời gian: ${input.durationMinutes} phút.`,
    `Kết quả chủ đề: ${input.topicStats.map((item) => `${item.topic} ${item.correct}/${item.total} (${item.percent}%)`).join('; ')}.`,
    `Dấu vết câu sai: ${input.errorEvidence.map((item) => `${item.questionId}: ${item.prompt}; chọn ${item.selectedChoice}, đáp án ${item.correctChoice}, chủ đề ${item.topic}`).join('; ') || 'không có.'}`,
    `Ưu tiên ban đầu: ${weakest.topic} (${weakest.percent}%).`,
  ].join('\n')
  try {
    const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 220, thinkingConfig: { thinkingBudget: 0 } } }),
      signal: AbortSignal.timeout(12_000),
    })
    if (!response.ok) return { error: 'AI_UNAVAILABLE' }
    const draft = (await response.json().catch(() => null))?.candidates?.[0]?.content?.parts?.find((part) => typeof part?.text === 'string')?.text?.replace(/\s+/g, ' ').trim().slice(0, 1_100)
    const evidence = [
      ...input.topicStats.filter((item) => item.percent === weakest.percent).slice(0, 1).map((item) => `Chủ đề ${item.topic}: ${item.correct}/${item.total} (${item.percent}%).`),
      ...input.errorEvidence.slice(0, 3).map((item) => `Câu ${item.questionId}: chọn ${item.selectedChoice}, đáp án ${item.correctChoice}.`),
    ]
    return draft ? { draft, status: 'teacher_review_required', evidence } : { error: 'AI_INVALID_RESPONSE' }
  } catch {
    return { error: 'AI_UNAVAILABLE' }
  }
}
