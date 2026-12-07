import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

// Direct Node entry points work on Windows without a shell or extra package.
const root = fileURLToPath(new URL('../', import.meta.url))
const children = []
let stopping = false
function stop(code = 0) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
}
for (const [name, entry, args] of [
  ['API', 'node_modules/wrangler/bin/wrangler.js', ['dev', '--port', '8788']],
  ['Web', 'node_modules/vite/bin/vite.js', ['--host', '127.0.0.1']],
]) {
  const child = spawn(process.execPath, [entry, ...args], {
    cwd: root,
    stdio: ['ignore', 'inherit', 'inherit'],
    windowsHide: true,
  })
  children.push(child)
  child.on('error', (error) => {
    console.error(`[AYAN] ${name} could not start: ${error.message}`)
    stop(1)
  })
  child.on('exit', (code, signal) => {
    if (stopping) return
    console.error(`[AYAN] ${name} stopped (${signal ?? code}). Stopping development servers.`)
    stop(code || 1)
  })
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
console.info('[AYAN] Starting frontend on 5173 and API on 8788. Both are required.')
