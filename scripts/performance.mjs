// Run with node scripts/performance.mjs after npm ci. No browser or port required.
import { serialize } from 'node:v8'
import { createServer } from 'vite'

const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, watch: null } })
try {
  const { ExecutionMachine } = await server.ssrLoadModule('/src/runtime/ExecutionMachine.ts')
  const { ExecutionHistory } = await server.ssrLoadModule('/src/execution/ExecutionHistory.ts')
  const { createSession } = await server.ssrLoadModule('/src/worker/session.ts')
  const { pack, unpack } = await server.ssrLoadModule('/src/worker/Wire.ts')
  const source = '#include <stdio.h>\nint main(){double values[1024];int i=0;while(i<200){putchar(65); i++;} return i;}'
  function workload() {
    const m = new ExecutionMachine(source), h = new ExecutionHistory(m)
    const start = performance.now()
    for (let e = m.stepForward(); e; e = m.stepForward()) h.record(m, e)
    const recorded = performance.now()
    for (let i = 0; i < 500; i++) h.restore(m, (i * 313) % h.length)
    const seek = performance.now()
    const results = { checkpoints: h.checkpointCount, checkpointBytes: h.checkpointBytes,
      recordMs: recorded - start, seek500Ms: seek - recorded }
    for (const type of ['STEP_FORWARD', 'FAST_FORWARD']) {
      const session = createSession()
      let state = session({ type: 'LOAD_PROGRAM', source })
      let packets = 0, bytes = 0
      const t = performance.now()
      while (state.type === 'STATE' && state.status !== 'completed') {
        if (++packets > 3000) throw Error('Unexpected execution status')
        const packet = pack({ type }, session({ type }), state)
        state = unpack(packet, state)
        bytes += serialize(packet).byteLength
      }
      if (state.io?.output !== 'A'.repeat(200)) throw Error('Incorrect output')
      results[type] = { packets, bytes, ms: performance.now() - t }
    }
    return results
  }
  workload() // warm up
  for (let i = 0; i < 3; i++) console.log(workload())
} finally {
  await server.close()
}
