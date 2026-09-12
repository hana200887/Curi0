function whole(value) {
  return Number.isInteger(value) && value >= 0
}

export function buildInsightInput({ assessmentTitle, dashboard }) {
  if (typeof assessmentTitle !== 'string' || !assessmentTitle.trim() || assessmentTitle.length > 120) return null
  if (!dashboard || !whole(dashboard.submitted) || !whole(dashboard.notSubmitted) || !whole(dashboard.averageScore) || dashboard.averageScore > 100 || !Array.isArray(dashboard.hardestQuestions)) return null
  const hardestTopics = dashboard.hardestQuestions.slice(0, 3).map((item) => ({ questionId: item.questionId, topic: item.topic, correctRate: item.correctRate })).filter((item) => typeof item.questionId === 'string' && item.questionId.length <= 80 && typeof item.topic === 'string' && item.topic.length <= 80 && whole(item.correctRate) && item.correctRate <= 100)
  return { assessmentTitle: assessmentTitle.trim(), submitted: dashboard.submitted, notSubmitted: dashboard.notSubmitted, averageScore: dashboard.averageScore, hardestTopics }
}

export async function generateInsightDraft(rawInput, { apiKey, model = 'gemini-2.5-flash', fetchImpl = fetch }) {
  const input = buildInsightInput(rawInput)
  if (!input) return { error: 'INVALID_INSIGHT_INPUT' }
  if (!apiKey) return { error: 'AI_NOT_CONFIGURED' }
  const prompt = [
    'Bạn là trợ lý cho giáo viên. Viết bản nhận xét tiếng Việt ngắn tối đa 120 từ dựa duy nhất trên số liệu được cung cấp.',
    'Không đánh giá tính cách, năng lực bẩm sinh hoặc nguyên nhân tâm lý của học sinh. Không bịa dữ liệu, không chấm điểm lại.',
    'Nêu một ưu tiên dạy lại có thể kiểm chứng từ chủ đề/câu có tỷ lệ đúng thấp. Kết thúc bằng một gợi ý hành động cho giáo viên.',
    `Đề: ${input.assessmentTitle}`,
    `Đã nộp: ${input.submitted}; chưa nộp: ${input.notSubmitted}; điểm trung bình: ${input.averageScore}%.`,
    `Điểm cần chú ý: ${input.hardestTopics.map((item) => `${item.topic} (${item.correctRate}% đúng)`).join('; ') || 'không có dữ liệu câu hỏi.'}`,
  ].join('\n')
  try {
    const response = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 180, thinkingConfig: { thinkingBudget: 0 } } }),
      signal: AbortSignal.timeout(12_000),
    })
    if (!response.ok) return { error: 'AI_UNAVAILABLE' }
    const text = (await response.json().catch(() => null))?.candidates?.[0]?.content?.parts?.find((part) => typeof part?.text === 'string')?.text?.replace(/\s+/g, ' ').trim().slice(0, 900)
    const evidence = input.hardestTopics.map((item) => `Câu ${item.questionId} · ${item.topic}: ${item.correctRate}% đúng.`)
    return text ? { draft: text, status: 'teacher_review_required', evidence } : { error: 'AI_INVALID_RESPONSE' }
  } catch {
    return { error: 'AI_UNAVAILABLE' }
  }
}
