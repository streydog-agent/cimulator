import { ResourceLimit } from './Values'

export const streamLimit = 65536
export class WaitingForInput extends Error {}

export interface ConsoleState {
  limitKiB: number
  input: string
  cursor: number
  eof: boolean
  output: string
  // Echo only keyboard input, at its original position in stdout.
  echoes: { offset: number; start: number; end: number; eof: boolean }[]
}

function checkInput(text: string, length: number, limitKiB: number) {
  if (length > limitKiB * 1024) throw new ResourceLimit('Console input exceeds ' + limitKiB + ' KiB.')
  if (/[^\x00-\xff]/.test(text)) throw new Error('Console input requires single-byte characters.')
}

export function consoleState(input = '', eof = false, limitKiB = 64): ConsoleState {
  checkInput(input, input.length, limitKiB)
  return { limitKiB, input, cursor: 0, eof, output: '', echoes: [] }
}

export function appendInput(io: ConsoleState, text: string, eof = false) {
  if (io.eof) throw new Error('Input is closed.')
  if (!text && !eof) throw new Error('Provide input or send EOF.')
  const start = io.input.length
  checkInput(text, start + text.length, io.limitKiB)
  io.input += text
  io.eof = eof
  io.echoes.push({ offset: io.output.length, start, end: io.input.length, eof })
}

export function output(io: ConsoleState, text: string) {
  if (io.output.length + text.length > io.limitKiB * 1024) throw new ResourceLimit('Console output exceeds ' + io.limitKiB + ' KiB.')
  io.output += text
}
