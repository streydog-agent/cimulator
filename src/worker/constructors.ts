export function interpreterWorker() {
  return new Worker(new URL('./interpreter.worker.ts', import.meta.url), { type: 'module' })
}

export function preprocessWorker() {
  return new Worker(new URL('./preprocess.worker.ts', import.meta.url), { type: 'module' })
}
