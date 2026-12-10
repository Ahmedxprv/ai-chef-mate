/**
 * `npm run dev` (from the project root) - starts the API server and the React client together.
 * Output is prefixed with [server] / [client]. Ctrl+C stops both.
 */
const { spawn } = require('node:child_process')
const path = require('node:path')

const root = path.join(__dirname, '..')
const apps = [
  { name: 'server', dir: 'server', color: '\x1b[32m' },
  { name: 'client', dir: 'client', color: '\x1b[36m' },
]
const reset = '\x1b[0m'
const children = []
let stopping = false

function prefix(app, chunk) {
  return chunk.toString().split(/\r?\n/).filter((l) => l.trim()).map((l) => `${app.color}[${app.name}]${reset} ${l}`).join('\n') + '\n'
}

for (const app of apps) {
  const child = spawn('npm run dev', { cwd: path.join(root, app.dir), shell: true, env: { ...process.env, FORCE_COLOR: '1' } })
  child.stdout.on('data', (d) => process.stdout.write(prefix(app, d)))
  child.stderr.on('data', (d) => process.stderr.write(prefix(app, d)))
  child.on('exit', (code) => {
    if (stopping) return
    console.log(`${app.color}[${app.name}]${reset} exited with code ${code} - stopping everything`)
    stopAll(code || 0)
  })
  children.push(child)
}

console.log('\nStarting AI Chef Mate...\n  API:    http://localhost:5000/api\n  App:    http://localhost:5173   (open this in your browser)\n  Stop:   Ctrl+C\n')

function stopAll(code = 0) {
  if (stopping) return
  stopping = true
  for (const c of children) {
    if (c.exitCode !== null) continue
    // On Windows the shell wrapper must be killed together with its child tree.
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else c.kill('SIGINT')
  }
  setTimeout(() => process.exit(code), 500)
}
process.on('SIGINT', () => stopAll(0))
process.on('SIGTERM', () => stopAll(0))
