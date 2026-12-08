import { useState, type FormEvent } from 'react'
import { ArrowLeft, ChevronRight, Plus, Search, Users } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useCommand, useWorkshop } from '../../features/workshop/model'
import type { Customer } from '../../shared/contracts'
import { argentinePhone, initials } from '../../shared/format'
import { Button, Empty, ErrorMessage } from '../../shared/ui'
import { OrderTable } from '../../widgets/order-table/ui'

export function CustomersPage() {
  const { workspace, profile } = useWorkshop()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const customers = workspace.customers.filter(customer => customer.name.toLocaleLowerCase('es-AR').includes(search.trim().toLocaleLowerCase('es-AR')))
    .toSorted((a, b) => a.name.localeCompare(b.name))
  return <>
    <div className="page-heading"><div><h1>Clientes</h1>
      <p>Consultá los datos de contacto y el historial de reparaciones.</p></div>
      {profile.role !== 'tecnico' && <Button onClick={() => setAdding(!adding)} aria-expanded={adding}><Plus size={18} />Nuevo cliente</Button>}</div>
    {adding && <div className="card padded form-card spaced"><h2>Nuevo cliente</h2>
      <CustomerForm onSaved={id => navigate('/clientes/' + id)} onClose={() => setAdding(false)} /></div>}
    <section className="card list-card" aria-label="Directorio de clientes">
      <div className="list-heading"><div><h2><Users size={21} />Directorio</h2><p>{customers.length} clientes</p></div>
        <label className="search"><Search size={17} /><input type="search" value={search} onChange={event => setSearch(event.target.value)}
          aria-label="Buscar clientes" placeholder="Buscar cliente" /></label></div>
      {customers.length ? <ul className="customer-list">{customers.map(customer => <li key={customer.id}>
        <Link to={'/clientes/' + customer.id}><span className="avatar">{initials(customer.name)}</span>
          <strong>{customer.name}</strong><small>{workspace.orders.filter(order => order.customer_id === customer.id).length} órdenes</small><ChevronRight size={17} /></Link>
      </li>)}</ul> : <Empty title="No hay clientes para mostrar" />}
    </section>
  </>
}

export function CustomerPage() {
  const { id } = useParams()
  const { workspace, profile } = useWorkshop()
  const [editing, setEditing] = useState(false)
  const customer = workspace.customers.find(entry => entry.id === id)
  if (!customer) return <Empty title="El cliente no está disponible"><Link to="/clientes">Volver a clientes</Link></Empty>
  return <>
    <Link to="/clientes" className="back"><ArrowLeft size={16} />Clientes</Link>
    <div className="page-heading"><div><h1>{customer.name}</h1><p>{customer.phone ? '+' + customer.phone : 'Sin teléfono registrado'}</p></div>
      {profile.role !== 'tecnico' && <div className="actions">
        <Button variant="outline" onClick={() => setEditing(!editing)} aria-expanded={editing}>Editar datos</Button>
        <Button asChild><Link to={'/ordenes/nueva?cliente=' + id}><Plus size={17} />Nueva orden</Link></Button></div>}</div>
    {editing && <div className="card padded form-card spaced"><h2>Editar cliente</h2>
      <CustomerForm customer={customer} onSaved={() => setEditing(false)} onClose={() => setEditing(false)} /></div>}
    <section className="card list-card" aria-label="Historial de reparaciones">
      <div className="list-heading"><h2>Historial de reparaciones</h2></div>
      <OrderTable orders={workspace.orders.filter(order => order.customer_id === id)} customers={workspace.customers} technicians={workspace.members} />
    </section>
  </>
}

function CustomerForm({ customer, onSaved, onClose }: {
  customer?: Customer; onSaved: (id: string) => void; onClose: () => void
}) {
  const command = useCommand()
  const [error, setError] = useState<unknown>(null)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const form = new FormData(event.currentTarget)
    try {
      command.mutate({ action: 'customer.save', input: {
        id: customer?.id, name: form.get('name'), phone: argentinePhone(String(form.get('phone'))),
      } }, { onSuccess: data => onSaved(data.id) })
    } catch (error) { setError(error) }
  }
  return <form className="form-stack" onSubmit={submit}>
    <label>Nombre<input required minLength={2} maxLength={100} name="name" defaultValue={customer?.name} /></label>
    <label>WhatsApp <small>Opcional</small><input type="tel" name="phone" autoComplete="tel" defaultValue={customer?.phone ?? ''} />
      <small>Incluí el código de área, sin 0 ni 15.</small></label>
    <ErrorMessage error={error ?? command.error} />
    <div className="form-actions"><Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
      <Button disabled={command.isPending}>Guardar cliente</Button></div>
  </form>
}
