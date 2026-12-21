import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "highlighting", test: /node_modules\/(@lezer|@codemirror\/lang-cpp)\// },
            { name: "editor", test: /node_modules\/(@codemirror|codemirror)\// },
          ],
        },
      },
    },
  },
  base: './',
})
