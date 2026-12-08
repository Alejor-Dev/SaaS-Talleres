import { tokenHash } from '../server/api.ts'
import type { Membership } from '../src/shared/contracts.ts'

const id = (suffix: number) => 'caba2026-0000-4000-8000-' + String(suffix).padStart(12, '0')
export const workshops = [id(1), id(2)]
export const demoUsers = [
  { id: id(11), email: 'admin@bancodetaller.example', name: 'Valentina Ríos' },
  { id: id(12), email: 'manager@bancodetaller.example', name: 'Bruno Costa' },
  { id: id(13), email: 'tecnico@bancodetaller.example', name: 'Lucía Méndez' },
  { id: id(14), email: 'tecnico2@bancodetaller.example', name: 'Julián Torres' },
]
export const demoPassword = 'taller-demo-2026'

export function fixtureData(users: string[], sampleToken: string, whatsapp: string | null) {
  const [audio, mobile] = workshops
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
  const membership = (workshop_id: string, user: number, role: Membership['role']) => ({
    workshop_id, user_id: users[user], name: demoUsers[user].name, role,
  })
  const customer = (n: number, workshop_id: string, name: string) => ({ id: id(n), workshop_id, name, phone: null })
  const order = (n: number, shop: string, person: number, tech: number | null, category: string, equipment: string,
    status: string, days: number, problem: string) => ({
    id: id(n), workshop_id: shop, customer_id: id(person), technician_id: tech === null ? null : users[tech],
    category, equipment, status, created_at: ago(days), updated_at: ago(days / 2), problem,
  })
  const orders = [
    order(101, audio, 31, 2, 'Audio e instrumentos', 'Amplificador Vox AC15', 'entregada', 8, 'El amplificador pierde volumen por momentos.'),
    order(102, audio, 32, 3, 'Audio e instrumentos', 'Consola Yamaha MG12XU', 'lista', 5, 'El canal 3 tiene ruido al mover el fader.'),
    order(103, audio, 33, 2, 'Audio e instrumentos', 'Sintetizador Korg Minilogue', 'reparacion', 4, 'Varias teclas dejan de responder intermitentemente.'),
    order(104, audio, 34, 3, 'Audio e instrumentos', 'Bafle activo JBL EON610', 'presupuesto', 3, 'Se enciende, pero no reproduce sonido.'),
    order(105, audio, 35, 2, 'Audio e instrumentos', 'Pedal Boss DD-7', 'diagnostico', 2, 'La señal se corta al activar el efecto.'),
    order(106, audio, 31, null, 'Audio e instrumentos', 'Interfaz Focusrite Scarlett 2i2', 'recibida', 1, 'La computadora no detecta la interfaz.'),
    order(107, mobile, 36, 3, 'Electrodomésticos', 'Cafetera Oster PrimaLatte', 'diagnostico', 2, 'No toma agua del depósito.'),
    order(108, mobile, 37, 3, 'Celulares', 'Samsung Galaxy A54', 'recibida', 1, 'El conector de carga hace falso contacto.'),
  ]
  const quotes = [
    { id: id(201), workshop_id: audio, order_id: id(101), version: 1, amount_cents: 4800000, public_text: 'Revisión y ajuste del circuito.', decision: 'aprobado', published_at: ago(6), decided_at: ago(5) },
    { id: id(202), workshop_id: audio, order_id: id(102), version: 1, amount_cents: 6850000, public_text: 'Reemplazo del control y prueba de funcionamiento.', decision: 'aprobado', published_at: ago(4), decided_at: ago(3) },
    { id: id(203), workshop_id: audio, order_id: id(103), version: 1, amount_cents: 8200000, public_text: 'Limpieza de contactos, reemplazo de dos membranas y prueba de funcionamiento.', decision: 'aprobado', published_at: ago(3), decided_at: ago(2) },
    { id: id(204), workshop_id: audio, order_id: id(104), version: 1, amount_cents: 9500000, public_text: 'Reparación de la etapa de alimentación y prueba de salida.', decision: null, published_at: ago(2), decided_at: null },
  ]
  return {
    workshops: [
      { id: audio, name: 'Taller La Frecuencia', whatsapp },
      { id: mobile, name: 'Taller Punto Servicio', whatsapp },
    ],
    memberships: [membership(audio, 0, 'admin'), membership(audio, 1, 'manager'),
      membership(audio, 2, 'tecnico'), membership(audio, 3, 'tecnico'),
      membership(mobile, 0, 'admin'), membership(mobile, 3, 'tecnico')],
    customers: [
      customer(31, audio, 'Martín Álvarez'), customer(32, audio, 'Camila Díaz'), customer(33, audio, 'Nicolás Herrera'),
      customer(34, audio, 'Sofía Morales'), customer(35, audio, 'Mateo Suárez'), customer(36, mobile, 'Luciana Acosta'),
      customer(37, mobile, 'Pablo Núñez'),
    ],
    orders,
    quotes,
    order_events: [
      ...orders.map((entry, index) => ({
        id: id(300 + index), workshop_id: entry.workshop_id, order_id: entry.id, kind: 'estado',
        message: 'Equipo recibido', origin: 'panel', author_id: users[0], created_at: entry.created_at,
      })),
      ...quotes.map((quote, index) => ({
        id: id(320 + index), workshop_id: quote.workshop_id, order_id: quote.order_id, kind: 'presupuesto',
        message: 'Presupuesto v1 publicado', origin: 'panel', author_id: users[0], created_at: quote.published_at,
      })),
      ...quotes.filter(quote => quote.decided_at).map((quote, index) => ({
        id: id(330 + index), workshop_id: quote.workshop_id, order_id: quote.order_id, kind: 'decision',
        message: 'Presupuesto v1 aprobado', origin: 'seguimiento', author_id: null, created_at: quote.decided_at,
      })),
    ],
    tracking_links: [{ order_id: id(103), token_hash: tokenHash(sampleToken) }],
  }
}
