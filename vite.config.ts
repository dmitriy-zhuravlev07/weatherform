import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Dev-only: lets the sound prep page (tools/sounds.html) write its processed loops
 * into public/sounds. Never part of the production build.
 */
function soundPrepSaver(): Plugin {
  const outDir = join(process.cwd(), 'public', 'sounds')
  const maxBytes = 2 * 1024 * 1024
  return {
    name: 'wf-sound-prep-saver',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__wf/save', async (req, res) => {
        const name = new URL(req.url ?? '', 'http://x').searchParams.get('name') ?? ''
        if (req.method !== 'POST' || !/^(?:[a-z][\w-]*\.mp3|report\.json)$/.test(name)) {
          res.writeHead(400).end('Invalid sound output')
          return
        }
        if (req.socket.remoteAddress !== '127.0.0.1' || req.headers.origin !== `http://${req.headers.host}`) {
          res.writeHead(403).end('Open the sound tool on the local server')
          return
        }
        const size = Number(req.headers['content-length'])
        if (!Number.isSafeInteger(size) || size < 1 || size > maxBytes) {
          res.writeHead(413).end('Sound output must be at most 2 MiB')
          return
        }
        try {
          const chunks: Buffer[] = []
          for await (const chunk of req) chunks.push(chunk)
          await mkdir(outDir, { recursive: true })
          await writeFile(join(outDir, name), Buffer.concat(chunks))
          res.end('ok')
        } catch {
          if (!res.destroyed) res.writeHead(500).end('Could not save sound output')
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  // Relative base: the build works from any folder or sub-path of a static host.
  base: './',
  plugins: [react(), mode === 'sound-prep' && soundPrepSaver()],
  assetsInclude: ['**/*.glsl'],
  // One self-contained bundle (three + R3F + app, ~580 kB gzipped) is fine for a single-page piece.
  build: { chunkSizeWarningLimit: 2000 },
  // Polling: the native watcher on this drive sometimes misses rapid successive saves.
  // Raw sound sources are big and never change — keep the poller off them.
  server: {
    host: mode === 'sound-prep' ? '127.0.0.1' : undefined,
    port: 5173,
    strictPort: true,
    watch: { usePolling: true, interval: 150, ignored: ['**/sounds-src/**'] },
  },
}))
