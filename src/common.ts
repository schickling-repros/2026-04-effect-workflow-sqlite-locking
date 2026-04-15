import { ClusterWorkflowEngine, SingleRunner } from '@effect/cluster'
import { SqliteClient } from '@effect/sql-sqlite-node'
import { DurableClock, DurableDeferred, Workflow } from '@effect/workflow'
import { Duration, Effect, Layer, ManagedRuntime, Schema } from 'effect'

export const ExampleWorkflow = Workflow.make({
  name: 'ExampleWorkflow',
  payload: { requestKey: Schema.String },
  success: Schema.Struct({ finalState: Schema.Literal('completed', 'canceled') }),
  error: Schema.String,
  idempotencyKey: ({ requestKey }) => requestKey,
})

const CancellationSignal = DurableDeferred.make('ExampleWorkflowCancellationSignal', {
  success: Schema.Struct({ reason: Schema.String }),
})

export const ExampleWorkflowLayer = ExampleWorkflow.toLayer(
  Effect.fn('example.workflow')(function* () {
    while (true) {
      const waitReason = yield* DurableDeferred.raceAll({
        name: 'WaitForTickOrCancel',
        success: Schema.Literal('tick', 'cancel'),
        error: Schema.Never,
        effects: [
          DurableClock.sleep({
            name: 'Tick',
            duration: Duration.millis(50),
            inMemoryThreshold: Duration.zero,
          }).pipe(Effect.as('tick' as const)),
          DurableDeferred.await(CancellationSignal).pipe(Effect.as('cancel' as const)),
        ],
      })

      if (waitReason === 'cancel') {
        return { finalState: 'canceled' as const }
      }
    }
  }),
)

const makeLayer = (databasePath: string) => {
  const engineLayer = ClusterWorkflowEngine.layer.pipe(
    Layer.provide(
      SingleRunner.layer({ runnerStorage: 'sql' }).pipe(
        Layer.provide(SqliteClient.layer({ filename: databasePath })),
      ),
    ),
  )

  const registrationLayer = ExampleWorkflowLayer.pipe(
    Layer.provide(engineLayer),
  )

  return Layer.mergeAll(engineLayer, registrationLayer)
}

export const makeRuntime = (databasePath: string) =>
  ManagedRuntime.make(makeLayer(databasePath))

export type WorkflowRuntime = ReturnType<typeof makeRuntime>

export const startWorkflow = (runtime: WorkflowRuntime, requestKey: string) =>
  runtime.runPromise(
    ExampleWorkflow.execute({ requestKey }, { discard: true }),
  )

export const pollWorkflow = (runtime: WorkflowRuntime, executionId: string) =>
  runtime.runPromise(ExampleWorkflow.poll(executionId))

export const signalWorkflowCancellation = (
  runtime: WorkflowRuntime,
  executionId: string,
  reason: string,
) =>
  runtime.runPromise(
    DurableDeferred.succeed(CancellationSignal, {
      token: DurableDeferred.tokenFromExecutionId(CancellationSignal, {
        workflow: ExampleWorkflow,
        executionId,
      }),
      value: { reason },
    }),
  )
