import { expect, test } from '@playwright/test'

test.skip(process.env.RUN_LIVE_E2E !== '1', 'Set RUN_LIVE_E2E=1 to create real Firebase users and data.')

test('teacher assigns one question and sees the student result', async ({ browser }) => {
  test.setTimeout(120_000)

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const password = `Curi0-${runId}!`
  const teacherEmail = `curi0.teacher.${runId}@example.com`
  const studentEmail = `curi0.student.${runId}@example.com`
  const teacherName = `Giáo viên Live ${runId}`
  const studentName = `Học sinh Live ${runId}`
  const className = `Lớp Live ${runId}`
  const assessmentName = `Đề Live ${runId}`

  const teacherContext = await browser.newContext()
  const studentContext = await browser.newContext()
  const teacher = await teacherContext.newPage()
  const student = await studentContext.newPage()

  try {
    await teacher.goto('/')
    await teacher.getByRole('button', { name: 'Chưa có tài khoản? Đăng ký' }).click()
    await teacher.getByLabel('Họ tên hiển thị').fill(teacherName)
    await teacher.getByLabel('Email').fill(teacherEmail)
    await teacher.getByLabel('Mật khẩu', { exact: true }).fill(password)
    await teacher.getByLabel('Xác nhận mật khẩu').fill(password)
    await teacher.getByRole('button', { name: 'Tạo tài khoản giáo viên' }).click()
    const teacherRoleButton = teacher.getByRole('button', { name: 'Tôi là giáo viên' })
    try { await teacherRoleButton.waitFor({ state: 'visible', timeout: 30_000 }); await teacherRoleButton.click(); await expect(teacherRoleButton).toBeHidden({ timeout: 30_000 }) } catch { /* some environments establish the role during registration */ }
    await expect(teacher.getByRole('heading', { name: 'Đề kiểm tra' })).toBeVisible({ timeout: 30_000 })

    await teacher.getByLabel('Tên lớp mới').fill(className)
    await teacher.getByRole('button', { name: '+ Tạo lớp' }).click()
    await expect(teacher.getByRole('button', { name: '+ Tạo đề mới' })).toBeEnabled()
    await teacher.getByRole('button', { name: '+ Tạo đề mới' }).click()
    await teacher.getByLabel('Tên đề').fill(assessmentName)
    await teacher.getByLabel('Nội dung đề').fill('Câu 1. Thủ đô của Việt Nam là gì?\nA. Hà Nội\nB. Huế\nC. Đà Nẵng\nD. Thành phố Hồ Chí Minh')
    await teacher.getByLabel('Đáp án nhanh').fill('1A')
    await teacher.getByLabel('Chủ đề mặc định').fill('Địa lý')
    await teacher.getByRole('button', { name: 'Đọc nội dung đã dán' }).click()
    await expect(teacher.getByRole('heading', { name: 'Câu 1' })).toBeVisible()
    await teacher.getByRole('button', { name: 'Lưu bản nháp' }).click()
    await expect(teacher.getByRole('heading', { name: assessmentName })).toBeVisible()

    teacher.once('dialog', dialog => dialog.accept())
    await teacher.getByRole('button', { name: 'Giao cho lớp' }).click()
    await expect(teacher.getByText('Đã giao · khóa đáp án')).toBeVisible()
    await teacher.getByRole('navigation', { name: 'Quản lý lớp' }).getByRole('button', { name: 'Học sinh' }).click()
    const joinCode = (await teacher.getByText('Mã tham gia lớp:').locator('strong').textContent())?.trim()
    expect(joinCode).toMatch(/^CURIO-[A-Z0-9]{6}$/)

    await student.goto('/')
    await student.getByRole('button', { name: 'Học sinh', exact: true }).click()
    await student.getByRole('button', { name: 'Chưa có tài khoản? Đăng ký' }).click()
    await student.getByLabel('Họ tên hiển thị').fill(studentName)
    await student.getByLabel('Email').fill(studentEmail)
    await student.getByLabel('Mật khẩu', { exact: true }).fill(password)
    await student.getByLabel('Xác nhận mật khẩu').fill(password)
    await student.getByRole('button', { name: 'Tạo tài khoản học sinh' }).click()
    const studentRoleButton = student.getByRole('button', { name: 'Tôi là học sinh' })
    try { await studentRoleButton.waitFor({ state: 'visible', timeout: 30_000 }); await studentRoleButton.click(); await expect(studentRoleButton).toBeHidden({ timeout: 30_000 }) } catch { /* some environments establish the role during registration */ }
    await expect(student.getByRole('heading', { name: `Chào, ${studentName}!` })).toBeVisible({ timeout: 30_000 })

    await student.getByLabel('Mã tham gia lớp').fill(joinCode!)
    await student.getByRole('button', { name: 'Vào lớp' }).click()
    await expect(student.getByText(`Bạn đang học tại ${className}.`)).toBeVisible()
    await expect(student.getByRole('heading', { name: assessmentName })).toBeVisible()
    await student.getByRole('button', { name: 'Làm bài' }).click()
    await student.getByRole('radio').first().check()
    await expect(student.getByText('Đã lưu trên máy chủ')).toBeVisible({ timeout: 20_000 })
    student.once('dialog', dialog => dialog.accept())
    await student.getByRole('button', { name: 'Nộp bài để chấm' }).click()
    await expect(student.getByText('Kết quả đã chấm')).toBeVisible({ timeout: 30_000 })
    await expect(student.locator('.student-result-card')).toContainText('100/100')

    await teacher.reload()
    await expect(teacher.getByRole('heading', { name: assessmentName })).toBeVisible({ timeout: 30_000 })
    await teacher.getByRole('button', { name: 'Kết quả' }).click()
    await expect(teacher.getByRole('heading', { name: `Kết quả: ${assessmentName}` })).toBeVisible()
    await expect(teacher.getByText('1 bài nộp · Điểm trung bình: 100/100')).toBeVisible()
    await expect(teacher.getByText('Tỷ lệ hoàn thành').locator('..')).toContainText('100%')
    await expect(teacher.getByRole('heading', { name: 'Kết quả cả lớp' })).toBeVisible()
    await expect(teacher.getByRole('heading', { name: 'Độ chính xác' })).toBeVisible()
    await expect(teacher.getByRole('button', { name: new RegExp(studentName) })).toContainText('100')
    await teacher.screenshot({ path: 'test-results/live-dashboard.png', fullPage: true })
  } finally {
    await Promise.all([teacherContext.close(), studentContext.close()])
  }
})
