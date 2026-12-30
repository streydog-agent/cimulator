import type { ClockSample, ClockState } from '../runtime/ClockState'

// A recorded step represents one visible stop. Its raw event ID may skip
// literal evaluations. Step zero is the state before the first operation.
export interface Operation {
  readonly eventId: number
  readonly type: string
  readonly nodeId?: number
  readonly sample?: Readonly<ClockSample>
  readonly advanceMs?: number
}

export interface RecordedInput {
  readonly step: number
  readonly text: string
  readonly eof: boolean
}

export interface Recording<T> {
  readonly clock?: Readonly<ClockState>
  readonly runId: string
  readonly revision: number
  readonly view: 'execution' | 'preprocess'
  readonly source: string
  readonly implicitExterns?: readonly number[]
  readonly files: Readonly<Record<string, string>>
  readonly inputs: readonly RecordedInput[]
  readonly operations: readonly Operation[]
  read(step: number, signal?: AbortSignal): T
}
