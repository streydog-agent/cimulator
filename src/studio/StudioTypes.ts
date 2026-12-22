import type { ExecutionSnapshot } from '../runtime/ExecutionMachine'
import type { PreprocessState } from './PreprocessRecording'
import type { Cue, ExportPlan } from './Timeline'

export type StudioState = ExecutionSnapshot | PreprocessState
export interface Sample {
  before: StudioState
  after: StudioState
  cue: Cue
  cueIndex: number
  phase: 'highlight' | 'pause' | 'change' | 'hold'
  progress: number
  scroll: number
  plan: ExportPlan
}
export interface Appearance {
  theme: 'dark' | 'light' | 'white' | 'contrast'
  background?: string
  reductions: boolean
  variables: boolean
  frames: boolean
  memory: boolean
  heap: boolean
  binary: boolean
  console: boolean
  reducedMotion: boolean
}
export interface ExportJob {
  format: 'png' | 'gif' | 'zip' | 'pptx' | 'mp4'
  canvas: HTMLCanvasElement
  plan: ExportPlan
  fps: number
  loop: boolean
  holdMs: number
  currentMs: number
  signal: AbortSignal
  progress: (fraction: number) => void
  // Paint the shared canvas at this time, returning its visible caption.
  draw: (ms: number) => Promise<string>
}
