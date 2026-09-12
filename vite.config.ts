import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

const apiDirectory = fileURLToPath(new URL('./api/', import.meta.url))
const routes = new Set([
  'health', 'grade-attempt',
  'ai-insight', 'approve-insight', 'student-insight', 'approve-student-insight', 'teacher-workspace', 'student-workspace', 'profile',
])
type ApiResponse = ServerResponse & { status(code: number): ApiResponse; json(value: object): ApiResponse }
type ApiHandler = (request: IncomingMessage & { body: unknown }, response: ApiResponse) => unknown

function sendJson(response: ServerResponse, status: number, body: object) {
  response.statusCode = status
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.end(JSON.stringify(body))
}

async function readJson(request: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    bytes += buffer.length
    if (bytes > 256 * 1024) throw new Error('REQUEST_TOO_LARGE')
    chunks.push(buffer)
  }
  try { return bytes ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined } catch { throw new Error('INVALID_JSON') }
}

function apiPlugin(): Plugin {
  return {
    name: 'curi0-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const pathname = (request.url ?? '').split('?')[0]
        if (!pathname.startsWith('/api/')) return next()
        const route = pathname.slice(5)
        if (!routes.has(route)) return sendJson(response, 404, { error: 'NOT_FOUND' })
        let body: unknown
        try { body = await readJson(request) } catch (error) {
          const large = error instanceof Error && error.message === 'REQUEST_TOO_LARGE'
          return sendJson(response, large ? 413 : 400, { error: large ? 'REQUEST_TOO_LARGE' : 'INVALID_REQUEST' })
        }
        try {
          const { default: handler } = await import(pathToFileURL(resolve(apiDirectory, `${route}.js`)).href) as { default: ApiHandler }
          const apiResponse = Object.assign(response, {
            status(code: number) { response.statusCode = code; return apiResponse },
            json(value: object) { sendJson(response, response.statusCode, value); return apiResponse },
          })
          await handler(Object.assign(request, { body }), apiResponse)
        } catch {
          if (!response.headersSent) sendJson(response, 500, { error: 'API_UNAVAILABLE' })
          else response.end()
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  for (const key of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'FIREBASE_SERVICE_ACCOUNT_JSON']) {
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key]
  }
  return { plugins: [react(), apiPlugin()] }
})
