import { setTimeout as sleep } from 'node:timers/promises'
import { makeRuntime, startWorkflow } from './common.js'

const databasePath = process.argv[2]
if (!databasePath) throw new Error('databasePath is required')

const runtime = makeRuntime(databasePath)
const executionId = await startWorkflow(runtime, 'sqlite-lock-repro')
console.log(JSON.stringify({ executionId }))

const close = async () => {
  await runtime.dispose()
}

process.on('SIGINT', () => {
  void close().finally(() => process.exit(0))
})
process.on('SIGTERM', () => {
  void close().finally(() => process.exit(0))
})

while (true) {
  await sleep(1000)
}
