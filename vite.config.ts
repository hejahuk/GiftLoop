import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwind()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'firebase-core',
              test: /node_modules[/\\]@firebase[/\\](app|logger|component|util|webchannel-wrapper)[/\\]/,
              priority: 10,
            },
            { name: 'firestore', test: /node_modules[/\\]@firebase[/\\]firestore[/\\]/ },
          ],
        },
      },
    },
  },
})
