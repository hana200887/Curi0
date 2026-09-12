export default async function handler(request, response) {
  if (request.method !== 'POST') return response.status(405).json({ error: 'METHOD_NOT_ALLOWED' })
  return response.status(410).json({ error: 'ENDPOINT_RETIRED', message: 'Dùng /api/teacher-workspace.' })
}
