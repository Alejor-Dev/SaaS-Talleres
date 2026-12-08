import { createClient } from '@supabase/supabase-js'
import { newTrackingToken } from '../server/api.ts'
import { demoUsers, fixtureData } from './fixtures.ts'

const { SUPABASE_URL, SUPABASE_SECRET_KEY, DEMO_PASSWORD, DEMO_WHATSAPP } = process.env
if (!process.argv.includes('--confirm-demo') || !SUPABASE_URL || !SUPABASE_SECRET_KEY || !DEMO_PASSWORD || DEMO_PASSWORD.length < 14) {
  throw new Error('Configurá un proyecto Supabase de demo y DEMO_PASSWORD (14 caracteres mínimo). Ejecutá con --confirm-demo.')
}
if (DEMO_WHATSAPP && !/^549[0-9]{10}$/.test(DEMO_WHATSAPP)) throw new Error('DEMO_WHATSAPP debe tener formato 549 + 10 dígitos.')

const client = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
const users = new Map<string, string>()
for (let page = 1; ; page++) {
  const { data, error } = await client.auth.admin.listUsers({ page, perPage: 100 })
  if (error) throw error
  for (const user of data.users) if (user.email) users.set(user.email.toLowerCase(), user.id)
  if (data.users.length < 100) break
}
const ids: string[] = []
for (const user of demoUsers) {
  const existing = users.get(user.email)
  if (existing) {
    ids.push(existing)
    continue
  }
  const { data, error } = await client.auth.admin.createUser({ email: user.email, password: DEMO_PASSWORD, email_confirm: true })
  if (error || !data.user) throw error ?? new Error('No se creó la cuenta de demo.')
  ids.push(data.user.id)
}

const token = newTrackingToken()
const { tracking_links, ...fixtures } = fixtureData(ids, token, DEMO_WHATSAPP || null)
for (const [table, rows] of Object.entries(fixtures)) {
  const { error } = await client.from(table).upsert<Record<string, unknown>>(rows, {
    ignoreDuplicates: true, onConflict: table === 'memberships' ? 'workshop_id,user_id' : 'id',
  })
  if (error) throw error
}
const { data: sample, error: sampleError } = await client.from('orders')
  .select('status').eq('id', tracking_links[0].order_id).single()
if (sampleError || sample?.status === 'entregada') throw new Error('La orden de muestra debe seguir abierta.')
const { error } = await client.from('tracking_links').upsert(tracking_links, { onConflict: 'order_id' })
if (error) throw error
console.log('Seguimiento de muestra: /seguimiento/' + token)
