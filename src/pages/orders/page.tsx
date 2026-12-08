import { useState, type FormEvent } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, CircleCheck, ClipboardList, FileClock, PackageCheck, Plus, Search, Wrench } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useCommand, useWorkshop } from '../../features/workshop/model'
import { categories, statusLabels, type Status } from '../../shared/contracts'
import { orderNumber } from '../../shared/format'
import { Button, ErrorMessage } from '../../shared/ui'
import { OrderTable } from '../../widgets/order-table/ui'

const metrics = [
  { label: 'Recibidas', statuses: ['recibida'], icon: ArrowDownToLine, tone: 'blue' },
  { label: 'En el banco', statuses: ['diagnostico', 'reparacion'], icon: Wrench, tone: 'violet' },
  { label: 'Por aprobar', statuses: ['presupuesto'], icon: FileClock, tone: 'amber' },
  { label: 'Listas para retirar', statuses: ['lista'], icon: PackageCheck, tone: 'green' },
] as const

export function OrdersPage({ overview = false }: { overview?: boolean }) {
  const { profile, workspace } = useWorkshop()
  const [params, setParams] = useSearchParams()
  const search = params.get('q') ?? ''
  const filter = params.get('estado') ?? 'todas'
  const available = workspace.orders
  const visible = available.filter(order => {
    const customer = workspace.customers.find(person => person.id === order.customer_id)?.name
    const haystack = [order.equipment, customer, orderNumber(order.number)].join(' ').toLocaleLowerCase('es-AR')
    return (filter === 'todas' || order.status === filter ||
      (filter === 'banco' && (['diagnostico', 'reparacion'] as Status[]).includes(order.status))) &&
      haystack.includes(search.trim().toLocaleLowerCase('es-AR'))
  })
  function update(name: string, value: string) {
    setParams(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(name, value)
      else next.delete(name)
      return next
    }, { replace: true })
  }
  return <>
    <div className="page-heading">
      <div><h1>{overview ? 'Resumen del taller' : 'Órdenes de reparación'}</h1>
        <p>{profile.role === 'tecnico' ? 'Consultá las reparaciones que tenés asignadas.' : 'Consultá el estado de cada equipo, desde el ingreso hasta la entrega.'}</p></div>
      {profile.role !== 'tecnico' && <Button asChild><Link to="/ordenes/nueva"><Plus size={19} />Nueva orden</Link></Button>}
    </div>

    {overview && <div className="metric-grid">{metrics.map(({ label, statuses, icon: Icon, tone }) =>
      <Link key={label} className="metric" to={'/ordenes?estado=' + (statuses.length > 1 ? 'banco' : statuses[0])}>
        <span className={'metric-icon tone-' + tone}><Icon size={19} /></span>
        <ArrowRight size={17} className="metric-arrow" />
        <strong>{available.filter(order => (statuses as readonly Status[]).includes(order.status)).length}</strong>
        <span className="metric-label">{label}</span>
      </Link>)}</div>}

    <section className="card list-card" aria-label={overview ? 'Órdenes recientes' : 'Órdenes'}>
      <div className="list-heading">
        <div><h2><ClipboardList size={21} />{overview ? 'Órdenes recientes' : 'Todas las órdenes'}</h2><p>{visible.length} {visible.length === 1 ? 'orden' : 'órdenes'}</p></div>
        <div className="filters">
          <label className="search"><Search size={17} /><input type="search" aria-label="Buscar órdenes" placeholder="Orden, equipo o cliente" value={search}
            onChange={event => update('q', event.target.value)} /></label>
          <select aria-label="Filtrar por estado" value={filter} onChange={event => update('estado', event.target.value === 'todas' ? '' : event.target.value)}>
            <option value="todas">Todos los estados</option>
            {Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            <option value="banco">En el banco</option>
          </select>
        </div>
      </div>
      <OrderTable orders={overview ? visible.slice(0, 7) : visible} customers={workspace.customers} technicians={workspace.members} />
      {overview && <div className="list-footer"><Button asChild variant="ghost"><Link to="/ordenes">Ver todas las órdenes <ArrowRight size={16} /></Link></Button></div>}
    </section>
  </>
}

export function NewOrder() {
  const { workspace } = useWorkshop()
  const [params] = useSearchParams()
  const command = useCommand()
  const navigate = useNavigate()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    command.mutate({ action: 'order.create', input: {
      customer_id: form.get('customer'), category: form.get('category'), equipment: form.get('equipment'),
      serial: String(form.get('serial')).trim() || null, technician_id: form.get('technician') || null, problem: form.get('problem'),
    } }, { onSuccess: result => navigate('/ordenes/' + result.id) })
  }
  return <>
    <Link to="/ordenes" className="back"><ArrowLeft size={16} />Órdenes</Link>
    <div className="page-heading"><div><h1>Nueva orden</h1><p>Registrá los datos del equipo al recibirlo.</p></div></div>
    <section className="card padded form-card">
      <form onSubmit={submit} className="form-stack">
        <div className="form-title"><h2>Recepción del equipo</h2><Link to="/clientes">Administrar clientes <ArrowRight size={15} /></Link></div>
        <div className="form-grid">
          <label>Cliente<select required name="customer" defaultValue={params.get('cliente') ?? ''}>
            <option value="" disabled>Seleccioná un cliente</option>
            {workspace.customers.toSorted((a, b) => a.name.localeCompare(b.name)).map(customer =>
              <option key={customer.id} value={customer.id}>{customer.name}</option>)}
          </select></label>
          <label>Categoría<select name="category" required>
            {categories.map(category => <option key={category}>{category}</option>)}
          </select></label>
          <label>Equipo<input name="equipment" required minLength={2} maxLength={120} placeholder="Marca y modelo" /></label>
          <label>Número de serie <small>Opcional</small><input name="serial" maxLength={100} /></label>
        </div>
        <label>Falla informada<textarea name="problem" required minLength={2} maxLength={1500} rows={4} /></label>
        <label>Técnico<select name="technician"><option value="">Sin asignar</option>
          {workspace.members.filter(member => member.role === 'tecnico').map(member =>
            <option key={member.user_id} value={member.user_id}>{member.name}</option>)}
        </select></label>
        <ErrorMessage error={command.error} />
        <div className="form-actions"><Button asChild variant="outline"><Link to="/ordenes">Cancelar</Link></Button>
          <Button disabled={command.isPending}><CircleCheck size={17} />Guardar orden</Button></div>
      </form>
    </section>
  </>
}
