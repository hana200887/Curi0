import assert from 'node:assert/strict'
import test from 'node:test'
import { authenticationError, registrationError } from '../src/auth-form.js'

test('registration requires a valid email, a non-empty display name, and matching eight-character password', () => {
  assert.equal(registrationError({ name: '', email: 'student@example.com', password: 'password1', confirmation: 'password1' }), 'Nhập họ tên hiển thị, tối đa 80 ký tự.')
  assert.equal(registrationError({ name: 'Lan', email: 'invalid', password: 'password1', confirmation: 'password1' }), 'Email không hợp lệ.')
  assert.equal(registrationError({ name: 'Lan', email: 'student@example.com', password: 'short', confirmation: 'short' }), 'Mật khẩu cần ít nhất 8 ký tự.')
  assert.equal(registrationError({ name: 'Lan', email: 'student@example.com', password: 'password1', confirmation: 'password2' }), 'Xác nhận mật khẩu chưa khớp.')
  assert.equal(registrationError({ name: 'Lan', email: 'student@example.com', password: 'password1', confirmation: 'password1' }), null)
})

test('authentication failures are translated into actionable Vietnamese guidance', () => {
  assert.equal(authenticationError('Firebase: Error (auth/invalid-credential).'), 'Email hoặc mật khẩu chưa đúng.')
  assert.equal(authenticationError('auth/email-already-in-use'), 'Email này đã có tài khoản. Hãy chuyển sang Đăng nhập.')
  assert.equal(authenticationError('auth/too-many-requests'), 'Bạn đã thử quá nhiều lần. Hãy đợi ít phút rồi thử lại.')
  assert.equal(authenticationError('một lỗi khác'), null)
})
