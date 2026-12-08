export const categories = ['Audio e instrumentos', 'Celulares', 'Electrodomésticos'] as const
export const statusLabels = {
  recibida: 'Recibida',
  diagnostico: 'En diagnóstico',
  presupuesto: 'Esperando aprobación',
  presupuesto_rechazado: 'Presupuesto rechazado',
  reparacion: 'En reparación',
  lista: 'Lista para retirar',
  entregada: 'Entregada',
} as const
export type Status = keyof typeof statusLabels
export type Role = 'tecnico' | 'manager' | 'admin'
export type Decision = 'aprobado' | 'rechazado'
export type Category = (typeof categories)[number]
export type Workshop = { id: string; name: string; whatsapp: string | null }
export type Membership = { workshop_id: string; user_id: string; name: string; role: Role }
export type Profile = Membership & { workshop: Workshop }
export type Customer = { id: string; name: string; phone: string | null }
export type Order = {
  id: string
  number: number
  customer_id: string
  technician_id: string | null
  category: Category
  equipment: string
  serial: string | null
  problem: string
  diagnosis: string | null
  status: Status
  created_at: string
  updated_at: string
}
export type Quote = {
  id: string
  version: number
  amount_cents: number
  public_text: string
  decision: Decision | null
  published_at: string
  decided_at: string | null
}
export type OrderEvent = {
  id: string
  kind: string
  message: string
  origin: 'panel' | 'seguimiento'
  author_id: string | null
  created_at: string
}
export type Workspace = {
  workshop: Workshop
  members: Membership[]
  customers: Customer[]
  orders: Order[]
}
export type OrderDetails = { order: Order; quotes: Quote[]; events: OrderEvent[] }
export type Tracking = {
  workshop_name: string
  whatsapp: string | null
  status: Exclude<Status, 'entregada'>
  updated_at: string
  quote: Quote | null
}
