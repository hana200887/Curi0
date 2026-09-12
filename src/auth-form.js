export function registrationError({ name, email, password, confirmation }) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) return 'Nhập họ tên hiển thị, tối đa 80 ký tự.'
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) return 'Email không hợp lệ.'
  if (typeof password !== 'string' || password.length < 8) return 'Mật khẩu cần ít nhất 8 ký tự.'
  if (password !== confirmation) return 'Xác nhận mật khẩu chưa khớp.'
  return null
}

export function authenticationError(message) {
  if (typeof message !== 'string') return null
  if (message.includes('auth/invalid-credential') || message.includes('auth/wrong-password') || message.includes('auth/user-not-found')) return 'Email hoặc mật khẩu chưa đúng.'
  if (message.includes('auth/email-already-in-use')) return 'Email này đã có tài khoản. Hãy chuyển sang Đăng nhập.'
  if (message.includes('auth/too-many-requests')) return 'Bạn đã thử quá nhiều lần. Hãy đợi ít phút rồi thử lại.'
  if (message.includes('auth/network-request-failed')) return 'Không kết nối được Firebase. Kiểm tra mạng rồi thử lại.'
  return null
}
