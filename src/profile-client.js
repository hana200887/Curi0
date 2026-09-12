const errorMessage = (status, code) => {
  if (status === 401 || code === 'AUTHENTICATION_REQUIRED') return 'Phiên xác thực đang được làm mới. Hãy thử lại.'
  if (status === 409 || code === 'ROLE_CONFLICT') return 'Tài khoản này đã được thiết lập với vai trò khác.'
  if (status === 400) return 'Thông tin tài khoản chưa hợp lệ.'
  return 'Máy chủ chưa thể thiết lập vai trò tài khoản. Hãy thử lại.'
}

export async function establishProfile({ getIdToken, role, displayName, fetchImpl = fetch, wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)) }) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response
    try {
      response = await fetchImpl('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await getIdToken(true)}` },
        body: JSON.stringify({ role, displayName }),
        signal: AbortSignal.timeout(20_000),
      })
    } catch {
      throw Error('Máy chủ chưa thể thiết lập vai trò tài khoản. Hãy thử lại.')
    }
    const body = await response.json().catch(() => ({}))
    if (response.ok && (body.role === 'teacher' || body.role === 'student')) return { role: body.role }
    if (response.status === 401 && attempt === 0) { await wait(300); continue }
    throw Error(errorMessage(response.status, body.error))
  }
  throw Error('Phiên xác thực đang được làm mới. Hãy thử lại.')
}
