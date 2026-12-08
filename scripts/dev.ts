import { createServer } from 'vite'
import { createApi } from '../server/api.ts'
import { createSupabaseDatabase } from '../server/database.ts'
import { createLocalDatabase } from './local-database.ts'

try { process.loadEnvFile() } catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

const live = process.argv.includes('--supabase')
if (!live) process.env.VITE_LOCAL_DEMO = '1'
const local = live ? undefined : await createLocalDatabase()
const database = local?.database ?? createSupabaseDatabase()
const api = createApi(() => database, local?.login)
const vite = await createServer({
  server: { host: '127.0.0.1', port: 5173, strictPort: true, headers: { 'Cache-Control': 'no-store' } },
  plugins: [{
    name: 'workshop-local-api',
    configureServer(server) {
      server.middlewares.use(api)
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/seguimiento/')) {
          res.setHeader('X-Robots-Tag', 'noindex, nofollow')
          res.setHeader('Referrer-Policy', 'no-referrer')
        }
        next()
      })
    },
  }],
})
await vite.listen()
vite.printUrls()
if (local) console.log('Seguimiento de muestra: http://127.0.0.1:5173/seguimiento/' + local.sampleToken)
