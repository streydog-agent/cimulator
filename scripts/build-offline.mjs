import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import react from '@vitejs/plugin-react'

// Keep the Pages entry point and UI, but embed both workers and all lazy chunks.
const result = await build({
  configFile: false,
  plugins: [react()],
  resolve: {
    alias: [{ find: /^(?:\.\/|\.\.\/worker\/)constructors$/, replacement: resolve('src/worker/embedded.ts') }],
  },
  define: { 'process.env.NODE_ENV': '"production"' },
  build: {
    write: false,
    lib: { entry: 'src/main.tsx', name: 'Cimulator', formats: ['iife'] },
    cssCodeSplit: false,
  },
})
const files = (Array.isArray(result) ? result[0] : result).output
const script = files.find(f => f.type === 'chunk')
const style = files.find(f => f.fileName.endsWith('.css'))
if (files.length !== 2 || !script || !style || script.imports.length || script.dynamicImports.length) {
  throw Error('Expected one self-contained script and stylesheet.')
}
const template = await readFile('index.html', 'utf8')
const entry = '<script type="module" src="/src/main.tsx"></script>'
if (!template.includes(entry)) throw Error('Missing application entry in index.html')
const html = template
  .replace('</head>', () => '<style>' + style.source.replace(/<\/style/gi, '<\\/style') + '</style></head>')
  .replace(entry, () => '<script>' + script.code.replace(/<\/script/gi, '<\\/script') + '</script>')
await mkdir('offline', { recursive: true })
await writeFile('offline/Cimulator.html', html)
console.log('offline/Cimulator.html', Buffer.byteLength(html), 'bytes')
