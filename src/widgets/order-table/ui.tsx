import { AudioLines, ChevronRight, Smartphone, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Customer, Order } from '../../shared/contracts'
import { date, orderNumber } from '../../shared/format'
import { Empty, StatusBadge } from '../../shared/ui'

const categoryIcon = { 'Audio e instrumentos': AudioLines, 'Celulares': Smartphone, 'Electrodomésticos': Wrench }

export function OrderTable({ orders, customers, technicians }: {
  orders: Order[]; customers: Customer[]; technicians: { user_id: string; name: string }[]
}) {
  if (!orders.length) return <Empty title="No hay órdenes para mostrar" />
  return <table className="orders-table">
    <thead><tr><th>Orden</th><th>Equipo y cliente</th><th>Estado</th><th className="wide-column">Técnico</th>
      <th className="date-column">Ingreso</th><th><span className="sr-only">Detalle</span></th></tr></thead>
    <tbody>{orders.map(order => {
      const Icon = categoryIcon[order.category]
      const route = '/ordenes/' + order.id
      const number = orderNumber(order.number)
      return <tr key={order.id}>
        <th scope="row"><Link className="order-code" to={route} aria-label={number + ' · ' + order.equipment}>{number}</Link></th>
        <td><div className="device-cell"><span className="device-icon"><Icon size={18} /></span>
          <div><Link to={route} tabIndex={-1}>{order.equipment}</Link>
            <small>{customers.find(customer => customer.id === order.customer_id)?.name ?? 'Cliente'}</small></div></div></td>
        <td><StatusBadge status={order.status} /></td>
        <td className="wide-column muted">{technicians.find(member => member.user_id === order.technician_id)?.name ?? 'Sin asignar'}</td>
        <td className="date-column muted">{date(order.created_at)}</td>
        <td className="row-arrow"><Link tabIndex={-1} to={route} aria-label={'Abrir ' + number}><ChevronRight size={17} /></Link></td>
      </tr>
    })}</tbody>
  </table>
}
