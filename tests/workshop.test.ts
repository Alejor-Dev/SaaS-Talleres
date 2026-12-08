import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { after, before, test } from 'node:test'
import { createApi, newTrackingToken } from '../server/api.ts'
import { demoPassword, demoUsers, workshops } from '../scripts/fixtures.ts'
import { createLocalDatabase } from '../scripts/local-database.ts'
import type { OrderDetails, Profile, Tracking, Workspace } from '../src/shared/contracts.ts'
import { argentinePhone, parseMoney } from '../src/shared/format.ts'

let local: Awaited<ReturnType<typeof createLocalDatabase>>
let server: Server
let origin: string
const [audio, mobile] = workshops
const sampleId = 'caba2026-0000-4000-8000-000000000103'
const pendingId = 'caba2026-0000-4000-8000-000000000104'
const customerId = 'caba2026-0000-4000-8000-000000000031'
const mobileCustomerId = 'caba2026-0000-4000-8000-000000000037'

before(async () => {
  local = await createLocalDatabase()
  server = createApi(() => local.database, local.login).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('API address not available')
  origin = 'http://127.0.0.1:' + address.port + '/api'
})
after(async () => {
  if (server) {
    server.close()
    await once(server, 'close')
  }
  await local?.pg.close()
})

function login(index: number) {
  const token = local.login(demoUsers[index].email, demoPassword)
  assert.ok(token)
  return token
}
function api(path: string, bearer?: string, body?: unknown) {
  return fetch(origin + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}
function command(bearer: string, action: string, input: object, workshop = audio) {
  return api('/workshops/' + workshop + '/commands/' + action, bearer, input)
}
async function json<T>(response: Response, status = 200): Promise<T> {
  const body = await response.json()
  assert.equal(response.status, status, JSON.stringify(body))
  return body as T
}
async function issue(bearer: string, id: string) {
  return (await json<{ token: string }>(await command(bearer, 'tracking.issue', { order_id: id }))).token
}
const track = (token: string) => api('/public/tracking', undefined, { token })
const decide = (token: string, quote: string, decision: string) =>
  api('/public/tracking/decision', undefined, { token, quote_id: quote, decision })

test('validates Argentine phone numbers and preserves cents', () => {
  assert.equal(parseMoney('85.000,05'), 8500005)
  assert.equal(parseMoney('2,5'), 250)
  assert.equal(parseMoney('21.474.836,48'), null)
  assert.equal(parseMoney('12.34'), null)
  assert.equal(argentinePhone('(11) 1234-9876'), '5491112349876')
  assert.equal(argentinePhone('+54 9 11 1234-9876'), '5491112349876')
  assert.throws(() => argentinePhone('0800'))
})

test('scopes reads and writes by workshop and assignment and keeps admin privileges separate', async () => {
  const manager = login(1)
  const tech = login(2)
  const admin = login(0)
  assert.equal((await api('/workshops')).status, 401)
  assert.equal((await json<Profile[]>(await api('/workshops', manager))).length, 1)
  assert.equal((await json<Profile[]>(await api('/workshops', admin))).length, 2)
  assert.equal((await api('/workshops/' + mobile + '/workspace', manager)).status, 404)
  const otherShop = await json<Workspace>(await api('/workshops/' + mobile + '/workspace', admin))
  assert.ok(otherShop.orders.every(order => order.category !== 'Audio e instrumentos'))
  const scoped = await json<Workspace>(await api('/workshops/' + audio + '/workspace', tech))
  assert.ok(scoped.orders.length > 0)
  assert.ok(scoped.orders.every(order => order.technician_id === demoUsers[2].id))
  assert.equal((await api('/workshops/' + audio + '/orders/' + pendingId, tech)).status, 404)
  assert.equal((await command(tech, 'quote.publish', { order_id: sampleId, expected_version: 1, amount_cents: 200, public_text: 'Revisión' })).status, 403)
  assert.equal((await command(manager, 'workshop.save', { name: 'Nombre', whatsapp: null })).status, 403)
  assert.equal((await command(manager, 'customer.save', { id: mobileCustomerId, name: 'Nombre', phone: null })).status, 404)
  assert.equal((await command(manager, 'order.create', {
    customer_id: mobileCustomerId, technician_id: null, category: 'Audio e instrumentos', equipment: 'Fender', serial: null, problem: 'Ruido',
  })).status, 422)
  assert.ok(await json(await command(admin, 'workshop.save', { name: 'Taller Punto Servicio', whatsapp: null }, mobile)))
  await assert.rejects(local.pg.transaction(async tx => {
    await tx.exec('set local role authenticated')
    await tx.exec('select * from public.tracking_links')
  }), { code: '42501' })
})

test('public data is explicitly allowlisted and the page API is non-indexable and uncached', async () => {
  const response = await track(local.sampleToken)
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  const data = await json<Tracking>(response)
  assert.deepEqual(Object.keys(data).sort(), ['quote', 'status', 'updated_at', 'whatsapp', 'workshop_name'])
  assert.deepEqual(Object.keys(data.quote ?? {}).sort(), ['amount_cents', 'decided_at', 'decision', 'id', 'public_text', 'published_at', 'version'])
  assert.equal(data.quote?.decision, 'aprobado')
  assert.equal(JSON.stringify(data).includes('Korg'), false)
  assert.deepEqual(await json(await track(newTrackingToken()), 404), await json(await track('inválido'), 404))
})

test('creates an order, preserves quote versions, records one decision and closes its link at delivery', async () => {
  const manager = login(1)
  const tech = login(2)
  const { id } = await json<{ id: string }>(await command(manager, 'order.create', {
    customer_id: customerId, technician_id: demoUsers[2].id, category: 'Audio e instrumentos',
    equipment: 'Equipo privado', serial: 'SERIE-1999', problem: 'Detalle privado',
  }))
  await json(await command(tech, 'order.advance', { order_id: id, expected_status: 'recibida' }))
  await json(await command(tech, 'order.diagnosis', { order_id: id, text: 'Diagnóstico interno' }))
  await json(await command(tech, 'order.note', { order_id: id, text: 'Nota interna' }))
  const first = await issue(manager, id)
  const publish = { order_id: id, expected_version: 0, amount_cents: 8199999, public_text: 'Trabajo inicial' }
  await json(await command(manager, 'quote.publish', publish))
  assert.equal((await command(manager, 'quote.publish', publish)).status, 409)
  const version1 = (await json<Tracking>(await track(first))).quote!
  await json(await command(manager, 'quote.publish', { order_id: id, expected_version: 1, amount_cents: 9000000, public_text: 'Trabajo revisado' }))
  const second = await issue(manager, id)
  assert.equal((await track(first)).status, 404)
  assert.equal((await decide(second, version1.id, 'aprobado')).status, 409)
  const version2 = (await json<Tracking>(await track(second))).quote!
  assert.equal(version2.version, 2)
  assert.equal(version2.amount_cents, 9000000)
  const results = await Promise.all([decide(second, version2.id, 'aprobado'), decide(second, version2.id, 'rechazado')])
  assert.deepEqual(results.map(response => response.status).sort(), [200, 409])
  const decision = (await json<Tracking>(results.find(response => response.ok)!)).quote!.decision!
  await json(await decide(second, version2.id, decision))
  const details = await json<OrderDetails>(await api('/workshops/' + audio + '/orders/' + id, manager))
  assert.equal(details.events.filter(event => event.kind === 'decision').length, 1)
  assert.equal(details.quotes[1].amount_cents, 8199999)
  const advance = { order_id: id, expected_status: decision === 'aprobado' ? 'reparacion' : 'presupuesto_rechazado' }
  if (decision === 'rechazado') assert.equal((await command(tech, 'order.advance', advance)).status, 409)
  await json(await command(decision === 'aprobado' ? tech : manager, 'order.advance', advance))
  assert.equal((await command(manager, 'order.advance', advance)).status, 409)
  assert.equal((await command(tech, 'order.advance', { order_id: id, expected_status: 'lista' })).status, 409)
  await json(await command(manager, 'order.advance', { order_id: id, expected_status: 'lista' }))
  assert.equal((await track(second)).status, 404)
  assert.equal((await decide(second, version2.id, decision)).status, 404)
  assert.equal((await command(manager, 'tracking.issue', { order_id: id })).status, 409)
})

test('stores a rejection and allows the manager to publish another version or revoke the link', async () => {
  const manager = login(1)
  const token = await issue(manager, pendingId)
  const version = (await json<Tracking>(await track(token))).quote!
  const data = await json<Tracking>(await decide(token, version.id, 'rechazado'))
  assert.equal(data.status, 'presupuesto_rechazado')
  assert.equal(data.quote?.decision, 'rechazado')
  await json(await command(manager, 'quote.publish', { order_id: pendingId, expected_version: 1, amount_cents: 8000000, public_text: 'Trabajo alternativo' }))
  assert.equal((await json<Tracking>(await track(token))).quote?.decision, null)
  await json(await command(manager, 'tracking.revoke', { order_id: pendingId }))
  assert.equal((await track(token)).status, 404)
})
