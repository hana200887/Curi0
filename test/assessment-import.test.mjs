import assert from 'node:assert/strict'
import test from 'node:test'
import { validateAssessmentDraft } from '../src/assessment-draft.js'

const helpers = () => import('../src/assessment-import.js')
const block = (n = 1) => `Câu ${n}. Chọn đáp án đúng?\nA. Một\nB. Hai\nC. Ba\nD. Bốn`
const header = 'topic,prompt,A,B,C,D,answer'
const vietnameseError = (error) => error instanceof Error && /[à-ỹ]/u.test(error.message)

test('numbered import preserves multiline content and maps source numbers to sequential ids', async () => {
  const { parseQuestions } = await helpers()
  const questions = parseQuestions(`${block(7)}\n9. Nội dung\ntiếp theo\nA. dòng một\ndòng hai\nB. Hai\nC. Ba\nD. Bốn`, '7:C, 9:A', 'Vật lý')
  assert.deepEqual(questions[0], { id: 'q1', topic: 'Vật lý', prompt: 'Chọn đáp án đúng?', choices: ['Một', 'Hai', 'Ba', 'Bốn'], correctChoice: 'C' })
  assert.equal(questions[1].id, 'q2')
  assert.equal(questions[1].prompt, 'Nội dung\ntiếp theo')
  assert.equal(questions[1].choices[0], 'dòng một\ndòng hai')
  assert.equal(questions[1].correctChoice, 'A')
  assert.equal(parseQuestions(block())[0].correctChoice, '')
  assert.equal(parseQuestions(block())[0].topic, 'Chưa phân loại')
  assert.deepEqual(parseQuestions(`${block()}\r\n${block(2)}`, '1A 2C').map(q => q.correctChoice), ['A', 'C'])
})

test('numbered import rejects malformed input without dropping unmatched text', async () => {
  const { parseQuestions } = await helpers()
  for (const text of ['', 'Lời mở đầu\n' + block(), block() + '\n' + block(), block().replace('D. Bốn', ''), block().replace('D. Bốn', 'A. Bốn'), block().replace('A. Một', 'A.'), block().replace('Câu 1.', 'Câu 0.'), block() + '\nE. Năm', '1. Hỏi\nA. Một B. Hai C. Ba D. Bốn', block().replace('Câu 1.', 'Câu 01.')]) {
    assert.throws(() => parseQuestions(text), vietnameseError, text)
  }
  for (const key of ['1Z', '1A 1B', '2A', '1:A rubbish', '1A2B', '0A', '1:A,', ',1A', '1:A,,1:B']) assert.throws(() => parseQuestions(block(), key), vietnameseError)
  for (const value of [null, {}, 42]) assert.throws(() => parseQuestions(value), vietnameseError)
  assert.throws(() => parseQuestions(block(), null), vietnameseError)
  assert.throws(() => parseQuestions(block(), '', null), vietnameseError)
})

test('imports enforce question count and UTF-8 byte limits', async () => {
  const { parseQuestions, parseQuestionCsv } = await helpers()
  assert.equal(parseQuestions(Array.from({ length: 50 }, (_, i) => block(i + 1)).join('\n')).length, 50)
  assert.throws(() => parseQuestions(Array.from({ length: 51 }, (_, i) => block(i + 1)).join('\n')), vietnameseError)
  assert.throws(() => parseQuestions(block() + 'ế'.repeat(400_000)), vietnameseError)
  assert.throws(() => parseQuestions(block(), ' '.repeat(1_048_577)), vietnameseError)
  assert.throws(() => parseQuestionCsv(header + '\n' + 'ế'.repeat(400_000)), vietnameseError)
  assert.throws(() => parseQuestionCsv(header + '\n' + Array(51).fill('Toán,Hỏi gì?,1,2,3,4,A').join('\n')), vietnameseError)
})

test('CSV supports BOM, CRLF, quoted commas, newlines and escaped quotes losslessly', async () => {
  const { parseQuestionCsv, exportQuestionCsv } = await helpers()
  const questions = parseQuestionCsv('\uFEFF' + header + '\r\n"Vật lý","Hỏi, ""vì sao""\r\ntiếp?","Một, hai",Ba,Bốn,Năm,C\r\n')
  assert.equal(questions[0].prompt, 'Hỏi, "vì sao"\r\ntiếp?')
  assert.equal(questions[0].choices[0], 'Một, hai')
  assert.deepEqual(parseQuestionCsv(exportQuestionCsv(questions)), questions)
  assert.equal(parseQuestionCsv(header + '\nToán,Hỏi gì?,1,2,3,4,')[0].correctChoice, '')
})

test('CSV rejects malformed syntax, schema and invalid answers', async () => {
  const { parseQuestionCsv } = await helpers()
  for (const text of ['', header, header.replace('topic', 'other') + '\na,b,c,d,e,f,A', header + '\na,b,c,d,e,f,Z', header + '\na,b,c,d,e,A', header + '\na,b,c,d,e,f,A,extra', header + '\n"a,b,c,d,e,f,A', header + '\n"a"x,b,c,d,e,f,A', header + '\na"x,b,c,d,e,f,A', header + '\ra,b,c,d,e,f,A', header + '\na,b,,d,e,f,A', header + '\na,b,c,d,e,f,A\n\n']) assert.throws(() => parseQuestionCsv(text), vietnameseError)
})

test('CSV export rejects spreadsheet formulas across every text column', async () => {
  const { parseQuestions, exportQuestionCsv, parseQuestionCsv } = await helpers()
  const question = parseQuestions(block(), '1A')[0]
  for (const dangerous of ['=1+1', '+SUM(1)', '-1', '@SUM(1)', '\t=1', '\r=1', '\n=1', '  =1']) {
    for (const field of ['topic', 'prompt']) assert.throws(() => exportQuestionCsv([{ ...question, [field]: dangerous }]), vietnameseError)
    for (let i = 0; i < 4; i++) assert.throws(() => exportQuestionCsv([{ ...question, choices: question.choices.map((c, j) => i === j ? dangerous : c) }]), vietnameseError)
  }
  for (const value of [null, [], [{}], [{ ...question, choices: ['1'] }], [{ ...question, correctChoice: 'Z' }]]) assert.throws(() => exportQuestionCsv(value), vietnameseError)
  assert.deepEqual(parseQuestionCsv(exportQuestionCsv([question])), [question])
})

test('draft validator rejects prototype names and non-string ids', () => {
  const question = { id: 'q1', topic: 'Vật lý', prompt: 'Chọn đáp án?', choices: ['Một', 'Hai', 'Ba', 'Bốn'], correctChoice: 'A' }
  const draft = { title: 'Bài kiểm tra', durationMinutes: 15, questions: [question] }
  assert.ok(validateAssessmentDraft(draft))
  for (const id of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 1, null, undefined, { toString: () => 'q1' }]) assert.equal(validateAssessmentDraft({ ...draft, questions: [{ ...question, id }] }), null)
})

test('import through draft validation and publication preserves content and separates keys', async () => {
  const { parseQuestions, parseQuestionCsv, exportQuestionCsv } = await helpers()
  const { publishAssessment, gradeAttempt } = await import('../src/assessment.js')
  const questions = parseQuestionCsv(exportQuestionCsv(parseQuestions(block(), '1B')))
  const draft = { title: 'Bài kiểm tra', durationMinutes: 15, questions }
  const validated = validateAssessmentDraft(draft)
  assert.deepEqual(validated.answerKeys, { q1: 'B' })
  const published = publishAssessment({ ...draft, id: 'demo' }, 'class1')
  assert.equal(published.studentQuestions[0].correctChoice, undefined)
  assert.equal(gradeAttempt({ questions: published.questionSnapshot }, { q1: 'B' }, 10).scorePercent, 100)
  assert.equal(validateAssessmentDraft({ ...draft, questions: parseQuestions(block()) }), null)
})

test('draft validator rejects sparse choices', () => {
  const choices = ['Một', 'Hai', 'Ba', 'Bốn']
  delete choices[1]
  assert.equal(validateAssessmentDraft({ title: 'Bài kiểm tra', durationMinutes: 15, questions: [{ id: 'q1', topic: 'Vật lý', prompt: 'Chọn đáp án?', choices, correctChoice: 'A' }] }), null)
})
