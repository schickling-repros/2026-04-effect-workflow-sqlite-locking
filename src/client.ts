import { setTimeout as sleep } from 'node:timers/promises'
import { makeRuntime, pollWorkflow, signalWorkflowCancellation } from './common.js'

const databasePath = process.argv[2]
const executionId = process.argv[3]
const mode = process.argv[4] ?? 'poll'
if (!databasePath || !executionId) throw new Error('databasePath and executionId are required')

const attempts = Number(process.argv[5] ?? '20')

for (let index = 0; index < attempts; index += 1) {
  const runtime = makeRuntime(databasePath)
  try {
    if (mode === 'cancel' && index === Math.floor(attempts / 2)) {
      await signalWorkflowCancellation(runtime, executionId, 'requested')
      console.log(JSON.stringify({ event: 'cancel-sent', index }))
    } else {
      const result = await pollWorkflow(runtime, executionId)
      console.log(JSON.stringify({ event: 'poll', index, tag: result?._tag ?? 'undefined' }))
    }
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'error',
        index,
        error: String(error),
        stack: error instanceof Error ? error.stack : null,
      }),
    )
    process.exit(1)
  } finally {
    await runtime.dispose()
  }
  await sleep(10)
}
