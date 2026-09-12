const MAX_BYTES = 1_048_576
const LABELS = ['A', 'B', 'C', 'D']
const HEADER = ['topic', 'prompt', ...LABELS, 'answer']

function checkText(text) {
  if (typeof text !== 'string') throw new Error('Dữ liệu phải là văn bản.')
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES) throw new Error('Dữ liệu vượt quá giới hạn 1 MiB.')
}

function checkCount(count) {
  if (count < 1 || count > 50) throw new Error('Đề phải có từ 1 đến 50 câu hỏi.')
}

function questionFromCells(cells, index) {
  if (cells.length !== 7 || cells.some(cell => typeof cell !== 'string') || cells.slice(0, 6).some(cell => !cell.trim()) || !['', ...LABELS].includes(cells[6])) {
    throw new Error(`Câu ${index + 1}: cần chủ đề, nội dung, đủ A–D và đáp án A–D hoặc để trống.`)
  }
  return { id: `q${index + 1}`, topic: cells[0], prompt: cells[1], choices: cells.slice(2, 6), correctChoice: cells[6] }
}

function answerMap(text, numbers) {
  checkText(text)
  const result = new Map()
  if (!text.trim()) return result
  if (!/^[1-9]\d*\s*:?\s*[A-D](?:(?:\s*,\s*|\s+)[1-9]\d*\s*:?\s*[A-D])*$/u.test(text.trim())) throw new Error('Khóa đáp án không hợp lệ; dùng 1A 2C hoặc 1:A, 2:C.')
  for (const match of text.matchAll(/([1-9]\d*)\s*:?\s*([A-D])/gu)) {
    const number = Number(match[1])
    if (!numbers.has(number)) throw new Error(`Khóa đáp án chứa số câu không tồn tại: ${match[1]}.`)
    if (result.has(number)) throw new Error(`Khóa đáp án bị trùng câu ${number}.`)
    result.set(number, match[2])
  }
  return result
}

/** Numbered text requires each A.–D. marker on its own line. */
export function parseQuestions(text, answerText = '', topic = 'Chưa phân loại') {
  checkText(text)
  checkText(topic)
  if (!topic.trim()) throw new Error('Chủ đề không được để trống.')
  const questions = []
  const numbers = new Set()
  let current
  let field = 'prompt'
  for (const line of text.replace(/^\uFEFF/u, '').replace(/\r\n/g, '\n').split('\n')) {
    if (line.includes('\r')) throw new Error('Xuống dòng không hợp lệ; dùng LF hoặc CRLF.')
    const heading = line.match(/^\s*(?:Câu )?([1-9]\d*)\.\s*(.*)$/u)
    const option = line.match(/^\s*([A-D])\.\s*(.*)$/u)
    if (heading) {
      const number = Number(heading[1])
      if (!Number.isSafeInteger(number) || numbers.has(number)) throw new Error('Số câu không hợp lệ hoặc bị trùng.')
      numbers.add(number)
      current = { number, prompt: heading[2], options: {} }
      questions.push(current)
      checkCount(questions.length)
      field = 'prompt'
    } else if (!current) {
      if (line.trim()) throw new Error('Văn bản phải bắt đầu bằng Câu 1. hoặc 1.')
    } else if (option) {
      if (Object.hasOwn(current.options, option[1])) throw new Error(`Câu ${current.number}: lựa chọn ${option[1]} bị trùng.`)
      field = option[1]
      current.options[field] = option[2]
    } else {
      if (/^\s*(?:Câu\b|\d+\.|[A-Z]\.)/u.test(line)) throw new Error('Số câu hoặc nhãn lựa chọn không hợp lệ.')
      if (field === 'prompt') current.prompt += '\n' + line
      else current.options[field] += '\n' + line
    }
  }
  checkCount(questions.length)
  const keys = answerMap(answerText, numbers)
  return questions.map((question, index) => questionFromCells([
    topic, question.prompt.trim(), ...LABELS.map(label => question.options[label]?.trim()), keys.get(question.number) ?? '',
  ], index))
}

function csvRows(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  let closed = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') { cell += '"'; i++ }
      else { quoted = false; closed = true }
      continue
    }
    if (closed && ![',', '\r', '\n'].includes(char)) throw new Error('CSV có ký tự thừa sau dấu ngoặc kép.')
    if (char === '"') {
      if (cell) throw new Error('CSV có dấu ngoặc kép không hợp lệ.')
      quoted = true
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(cell)
      cell = ''
      closed = false
      if (char !== ',') {
        if (char === '\r' && text[++i] !== '\n') throw new Error('CSV phải xuống dòng bằng LF hoặc CRLF.')
        rows.push(row)
        row = []
        if (rows.length > 51) throw new Error('CSV vượt quá 50 câu hỏi.')
      }
    } else cell += char
  }
  if (quoted) throw new Error('CSV chưa đóng dấu ngoặc kép.')
  if (row.length || cell || closed) rows.push([...row, cell])
  return rows
}

export function parseQuestionCsv(text) {
  checkText(text)
  const [header, ...rows] = csvRows(text.replace(/^\uFEFF/u, ''))
  if (!header || header.length !== HEADER.length || header.some((cell, index) => cell !== HEADER[index])) throw new Error('CSV cần tiêu đề topic,prompt,A,B,C,D,answer.')
  checkCount(rows.length)
  return rows.map(questionFromCells)
}

/** Reject formula-like cells; CSV does not store ids, which are regenerated q1…qN. */
export function exportQuestionCsv(questions) {
  if (!Array.isArray(questions)) throw new Error('Danh sách câu hỏi không hợp lệ.')
  checkCount(questions.length)
  const rows = Array.from(questions, (question, index) => {
    if (!question || !Array.isArray(question.choices) || question.choices.length !== 4) throw new Error('Câu hỏi phải có đủ bốn lựa chọn.')
    const cells = [question.topic, question.prompt, ...question.choices, question.correctChoice]
    questionFromCells(cells, index)
    return cells.map(cell => {
      checkText(cell)
      // Control prefixes can conceal formulas from a spreadsheet's cell parser.
      // eslint-disable-next-line no-control-regex
      if (/^[\s\u0000-\u001f]*[=+\-@]/u.test(cell) || /^[\t\r\n]/u.test(cell)) throw new Error('Không thể xuất ô có nguy cơ công thức bảng tính.')
      return '"' + cell.replace(/"/g, '""') + '"'
    }).join(',')
  })
  const csv = [HEADER.join(','), ...rows].join('\r\n')
  checkText(csv)
  return csv
}
