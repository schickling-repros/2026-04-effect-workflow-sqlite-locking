import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const root = resolve(import.meta.dirname, '..')
const tsxBin = resolve(root, 'node_modules/.bin/tsx')
const workdir = mkdtempSync(join(tmpdir(), 'effect-sqlite-workflow-repro-'))
const databasePath = join(workdir, 'workflow.sqlite')

const worker = spawn(tsxBin, ['src/worker.ts', databasePath], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
})

let executionId: string | null = null
let sawLockedWarning = false
let sawPersistenceWarning = false
worker.stdout.on('data', (chunk) => {
  const text = String(chunk)
  if (text.includes('database is locked')) sawLockedWarning = true
  if (text.includes('PersistenceError')) sawPersistenceWarning = true
  process.stdout.write(`[worker] ${text}`)
  const match = text.match(/"executionId":"([^"]+)"/)
  if (match) executionId = match[1]!
})
worker.stderr.on('data', (chunk) => {
  const text = String(chunk)
  if (text.includes('database is locked')) sawLockedWarning = true
  if (text.includes('PersistenceError')) sawPersistenceWarning = true
  process.stderr.write(`[worker-stderr] ${text}`)
})

for (let attempt = 0; attempt < 100; attempt += 1) {
  if (executionId) break
  await sleep(100)
}
if (!executionId) throw new Error('worker did not publish executionId')

const clients = Array.from({ length: 4 }, (_, index) =>
  spawn(
    tsxBin,
    ['src/client.ts', databasePath, executionId!, index === 0 ? 'cancel' : 'poll', '20'],
    {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  ),
)

const exitCodes = await Promise.all(
  clients.map(
    (child, index) =>
      new Promise<number>((resolveExit) => {
        child.stdout.on('data', (chunk) => {
          const text = String(chunk)
          if (text.includes('database is locked')) sawLockedWarning = true
          if (text.includes('PersistenceError')) sawPersistenceWarning = true
          process.stdout.write(`[client-${index}] ${text}`)
        })
        child.stderr.on('data', (chunk) => {
          const text = String(chunk)
          if (text.includes('database is locked')) sawLockedWarning = true
          if (text.includes('PersistenceError')) sawPersistenceWarning = true
          process.stderr.write(`[client-${index}-stderr] ${text}`)
        })
        child.on('exit', (code) => resolveExit(code ?? -1))
      }),
  ),
)

worker.kill('SIGTERM')
await new Promise<void>((resolveExit) => worker.on('exit', () => resolveExit()))

console.log(JSON.stringify({ databasePath, exitCodes }))
if (exitCodes.some((code) => code !== 0)) process.exit(1)
if (!sawLockedWarning || !sawPersistenceWarning) {
  console.error(
    JSON.stringify({
      ok: false,
      message: 'expected SQLite locking warning was not observed',
      sawLockedWarning,
      sawPersistenceWarning,
    }),
  )
  process.exit(1)
}
console.error(
  JSON.stringify({
    ok: false,
    message: 'reproduced SQLite persistence warning under concurrent workflow access',
    sawLockedWarning,
    sawPersistenceWarning,
  }),
)
process.exit(1)
