import { createHash, randomBytes } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import { z } from 'zod'
import type { Database } from './database.ts'
import { categories, statusLabels, type Membership, type Workshop, type Order, type Quote, type OrderEvent, type Customer, type Status } from '../src/shared/contracts.ts'

const uuid = z.uuid()
const phone = z.string().regex(/^549[0-9]{10}$/).nullable()
const text = (min: number, max: number) => z.string().trim().min(min).max(max)
const order = z.object({ order_id: uuid })
const commands = {
  'workshop.save': z.object({ name: text(2, 80), whatsapp: phone }),
  'customer.save': z.object({ id: uuid.optional(), name: text(2, 100), phone }),
  'order.create': z.object({
    customer_id: uuid, technician_id: uuid.nullable(), category: z.enum(categories),
    equipment: text(2, 120), problem: text(2, 1500), serial: text(1, 100).nullable(),
  }),
  'order.assign': order.extend({ technician_id: uuid.nullable() }),
  'order.advance': order.extend({ expected_status: z.enum(Object.keys(statusLabels) as Status[]) }),
  'order.note': order.extend({ text: text(1, 1500) }),
  'order.diagnosis': order.extend({ text: text(1, 1500) }),
  'quote.publish': order.extend({
    expected_version: z.number().int().nonnegative().max(2147483646),
    amount_cents: z.number().int().positive().max(2147483647),
    public_text: text(2, 800),
  }),
  'tracking.issue': order,
  'tracking.revoke': order,
}
const trackingToken = z.string().regex(/^[A-Za-z0-9_-]{43}$/)
const decisionInput = z.object({
  token: trackingToken, quote_id: uuid, decision: z.enum(['aprobado', 'rechazado']),
})
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex')
export const newTrackingToken = () => randomBytes(32).toString('base64url')

class RequestError extends Error {
  readonly status: number
  constructor(status: number) {
    super(String(status))
    this.status = status
  }
}

const messages: Record<number, string> = {
  400: 'Revisá los datos ingresados.',
  401: 'Iniciá sesión para continuar.',
  403: 'Tu cuenta no tiene permiso para esta acción.',
  404: 'El recurso no está disponible.',
  409: 'La orden o el presupuesto cambió. Revisá el estado actual.',
  413: 'La solicitud es demasiado grande.',
  422: 'Seleccioná un cliente o técnico de este taller.',
  503: 'El servicio no está disponible en este momento.',
}

export function createApi(getDatabase: () => Database, demoLogin?: (email: string, password: string) => string | null) {
  const app = express()
  const router = express.Router()
  app.disable('x-powered-by')
  app.set('etag', false)
  app.use('/api', router)

  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
    next()
  })
  router.use('/public', (_req, res, next) => {
    res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' })
    next()
  })
  router.use(express.json({ limit: '12kb' }))
  router.get('/health', (_req, res) => { res.json({ status: 'ok' }) })

  if (demoLogin) router.post('/demo/sign-in', (req, res) => {
    const { email, password } = z.object({ email: z.email(), password: text(1, 128) }).parse(req.body)
    const accessToken = demoLogin(email, password)
    if (!accessToken) throw new RequestError(401)
    res.json({ accessToken })
  })

  router.post('/public/tracking', async (req, res) => {
    const parsed = trackingToken.safeParse(req.body?.token)
    if (!parsed.success) throw new RequestError(404)
    const data = await getDatabase().tracking(tokenHash(parsed.data))
    if (!data) throw new RequestError(404)
    res.json(data)
  })

  router.post('/public/tracking/decision', async (req, res) => {
    const token = trackingToken.safeParse(req.body?.token)
    if (!token.success) throw new RequestError(404)
    const input = decisionInput.parse(req.body)
    const data = await getDatabase().tracking(tokenHash(token.data), { quoteId: input.quote_id, decision: input.decision })
    if (!data) throw new RequestError(404)
    res.json(data)
  })

  router.use(async (req, res, next) => {
    const token = req.get('authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1]
    if (!token) throw new RequestError(401)
    const db = getDatabase()
    const uid = await db.user(token)
    if (!uid) throw new RequestError(401)
    res.locals.session = { token, uid, db }
    next()
  })

  router.get('/workshops', async (_req, res) => {
    const { db, token, uid } = res.locals.session as Session
    const [workshops, memberships] = await Promise.all([
      db.rows<Workshop>(token, 'workshops', {}), db.rows<Membership>(token, 'memberships', { user_id: uid }),
    ])
    res.json(workshops.flatMap(workshop => {
      const membership = memberships.find(item => item.workshop_id === workshop.id)
      return membership ? [{ ...membership, workshop }] : []
    }).sort((a, b) => a.workshop.name.localeCompare(b.workshop.name)))
  })

  router.get('/workshops/:workshop/workspace', async (req, res) => {
    const { db, token } = res.locals.session as Session
    const id = uuid.parse(req.params.workshop)
    const [workshop] = await db.rows<Workshop>(token, 'workshops', { id })
    if (!workshop) throw new RequestError(404)
    const filters = { workshop_id: id }
    const [members, customers, orders] = await Promise.all([
      db.rows<Membership>(token, 'memberships', filters),
      db.rows<Customer>(token, 'customers', filters),
      db.rows<Order>(token, 'orders', filters),
    ])
    res.json({ workshop, members, customers, orders: orders.sort((a, b) => b.number - a.number) })
  })

  router.get('/workshops/:workshop/orders/:id', async (req, res) => {
    const { db, token } = res.locals.session as Session
    const filters = { workshop_id: uuid.parse(req.params.workshop), order_id: uuid.parse(req.params.id) }
    const [order] = await db.rows<Order>(token, 'orders', { workshop_id: filters.workshop_id, id: filters.order_id })
    if (!order) throw new RequestError(404)
    const [quotes, events] = await Promise.all([
      db.rows<Quote>(token, 'quotes', filters), db.rows<OrderEvent>(token, 'order_events', filters),
    ])
    res.json({
      order,
      quotes: quotes.sort((a, b) => b.version - a.version),
      events: events.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    })
  })

  router.post('/workshops/:workshop/commands/:action', async (req, res) => {
    const { db, token } = res.locals.session as Session
    const action = req.params.action as keyof typeof commands
    if (!Object.hasOwn(commands, action)) throw new RequestError(404)
    const workshop = uuid.parse(req.params.workshop)
    const input = commands[action].parse(req.body)
    const tracking = action === 'tracking.issue' ? newTrackingToken() : undefined
    const result = await db.command(token, workshop, action, tracking ? { ...input, token_hash: tokenHash(tracking) } : input)
    res.json(tracking ? { ...result, token: tracking } : result)
  })

  router.use((_req, _res, next) => next(new RequestError(404)))
  const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
    const code = typeof err.code === 'string' ? err.code : ''
    const status = err instanceof RequestError ? err.status
      : err instanceof z.ZodError || err.type === 'entity.parse.failed' || code.startsWith('22') || code.startsWith('23') ? 400
      : err.type === 'entity.too.large' ? 413
      : /^PT(400|403|404|409|422)$/.test(code) ? Number(code.slice(2))
      : 503
    const message = status === 404 && req.path.startsWith('/public/') ? 'Este enlace de seguimiento no está disponible.' : messages[status]
    res.status(status).json({ message })
  }
  router.use(errorHandler)
  return app
}

type Session = { db: Database; token: string; uid: string }
