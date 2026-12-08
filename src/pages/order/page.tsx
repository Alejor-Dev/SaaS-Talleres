import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, ClipboardList, Copy, ExternalLink, FileText, Link2, MessageCircle, UserRound, Wrench } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { useCommand, useWorkshop } from '../../features/workshop/model'
import { request } from '../../shared/api'
import type { OrderDetails, Quote, Status } from '../../shared/contracts'
import { dateTime, money, orderNumber, parseMoney, whatsappUrl } from '../../shared/format'
import { Button, ErrorMessage, Loading, StatusBadge } from '../../shared/ui'

const advanceLabel: Partial<Record<Status, string>> = {
  recibida: 'Iniciar diagnóstico',
  reparacion: 'Marcar lista para retirar',
  lista: 'Confirmar entrega',
  presupuesto_rechazado: 'Marcar lista para devolver',
}

export function OrderPage() {
  const { id } = useParams()
  const { token, profile } = useWorkshop()
  const details = useQuery({
    queryKey: ['order', profile.workshop_id, id],
    queryFn: () => request<OrderDetails>('/workshops/' + profile.workshop_id + '/orders/' + id, token),
    refetchInterval: 15_000,
  })
  return <>
    <Link to="/ordenes" className="back"><ArrowLeft size={16} />Órdenes</Link>
    {details.isPending ? <Loading /> : details.isError ? <ErrorMessage error={details.error} /> :
      <OrderDetail key={details.data.order.id} details={details.data} />}
  </>
}

function OrderDetail({ details }: { details: OrderDetails }) {
  const { order, quotes, events } = details
  const { profile, workspace } = useWorkshop()
  const command = useCommand(order.id)
  const activeQuote = quotes[0]
  const customer = workspace.customers.find(person => person.id === order.customer_id)
  const manager = profile.role !== 'tecnico'
  const closed = order.status === 'entregada'
  const canAdvance = ['recibida', 'reparacion'].includes(order.status)
    || manager && (order.status === 'lista' || order.status === 'presupuesto_rechazado')
  const canQuote = manager && ['diagnostico', 'presupuesto', 'presupuesto_rechazado'].includes(order.status)
  function advance() {
    if (order.status === 'lista' && !window.confirm('¿Confirmás la entrega? El enlace de seguimiento dejará de funcionar.')) return
    command.mutate({ action: 'order.advance', input: { order_id: order.id, expected_status: order.status } })
  }
  return <>
    <div className="page-heading order-heading">
      <div><p className="order-kicker">{orderNumber(order.number)} <StatusBadge status={order.status} /></p>
        <h1>{order.equipment}</h1><p>{order.category} · Ingreso {dateTime(order.created_at)}</p></div>
      <div className="actions">
        {customer?.phone && <Button asChild variant="outline"><a href={whatsappUrl(customer.phone)} target="_blank" rel="noreferrer"><MessageCircle size={18} />WhatsApp</a></Button>}
        {canAdvance && <Button onClick={advance} disabled={command.isPending}>{advanceLabel[order.status]}<ArrowRight size={17} /></Button>}
      </div>
    </div>
    <ErrorMessage error={command.error} />
    <div className="detail-grid">
      <div className="detail-main">
        <section className="card padded detail-card">
          <h2><Wrench size={20} />Reparación</h2>
          <dl className="detail-data"><div><dt>Falla informada</dt><dd>{order.problem}</dd></div>
            <div><dt>Número de serie</dt><dd>{order.serial ?? 'Sin registrar'}</dd></div></dl>
          <TextEditor label="Diagnóstico" value={order.diagnosis} orderId={order.id} locked={closed} />
        </section>
        <section className="card padded detail-card">
          <h2><FileText size={20} />Presupuesto</h2>
          {activeQuote ? <div className="quote-list">
            {quotes.map(quote => <QuoteRow key={quote.id} quote={quote} current={quote.id === activeQuote.id} />)}
          </div> : <p className="muted">Todavía no hay un presupuesto publicado.</p>}
          {canQuote && <QuoteForm orderId={order.id} current={activeQuote} />}
        </section>
        <section className="card padded detail-card">
          <h2><ClipboardList size={20} />Actividad de la orden</h2>
          {!closed && <TextEditor label="Nota interna" orderId={order.id} />}
          <ol className="activity">{events.map(event => <li key={event.id}>
            <span className="activity-dot" /><div><strong>{event.message}</strong>
              <small>{event.origin === 'seguimiento' ? 'Seguimiento público' :
                workspace.members.find(member => member.user_id === event.author_id)?.name ?? 'Panel del taller'} · {dateTime(event.created_at)}</small></div>
          </li>)}</ol>
        </section>
      </div>
      <div className="detail-side">
        <section className="card padded detail-card"><h2><UserRound size={20} />Cliente y técnico</h2>
          <dl className="detail-data">
            <div><dt>Cliente</dt><dd>{customer ? <Link to={'/clientes/' + customer.id}>{customer.name}</Link> : 'No disponible'}</dd></div>
            <div><dt>WhatsApp del cliente</dt><dd>{customer?.phone ? '+' + customer.phone : 'Sin registrar'}</dd></div>
            {(!manager || closed) && <div><dt>Técnico</dt><dd>{workspace.members.find(member => member.user_id === order.technician_id)?.name ?? 'Sin asignar'}</dd></div>}
          </dl>
          {manager && !closed && <label>Técnico asignado<select value={order.technician_id ?? ''} disabled={command.isPending}
            onChange={event => command.mutate({ action: 'order.assign', input: { order_id: order.id, technician_id: event.target.value || null } })}>
            <option value="">Sin asignar</option>
            {workspace.members.filter(member => member.role === 'tecnico').map(member =>
              <option key={member.user_id} value={member.user_id}>{member.name}</option>)}
          </select></label>}
        </section>
        {manager && <TrackingActions orderId={order.id} closed={closed} phone={customer?.phone ?? null}
          issued={events.find(event => event.kind === 'enlace')?.message.endsWith('emitido') ?? false} />}
      </div>
    </div>
  </>
}

function QuoteRow({ quote, current }: { quote: Quote; current: boolean }) {
  const label = quote.decision === 'aprobado' ? 'Aprobado' : quote.decision === 'rechazado' ? 'Rechazado' : current ? 'Pendiente' : 'Reemplazado'
  return <article className="quote-row"><div><strong>{money(quote.amount_cents)}</strong>
    <span>Versión {quote.version} · {label}</span></div><p>{quote.public_text}</p></article>
}

function TextEditor({ label, value, orderId, locked }: { label: string; value?: string | null; orderId: string; locked?: boolean }) {
  const command = useCommand(orderId)
  const isNote = label === 'Nota interna'
  const [draft, setDraft] = useState<string | null>(null)
  const content = draft ?? value ?? ''
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    command.mutate({ action: isNote ? 'order.note' : 'order.diagnosis', input: { order_id: orderId, text: content } }, {
      onSuccess: () => setDraft(null),
    })
  }
  if (locked) return <dl className="detail-data"><div><dt>{label}</dt><dd>{value ?? 'Sin registrar'}</dd></div></dl>
  return <form className="form-stack form-compact" onSubmit={submit}>
    <label>{label}<textarea value={content} rows={3} maxLength={1500} required
      onChange={event => { setDraft(event.target.value); command.reset() }} /></label>
    <ErrorMessage error={command.error} />
    {command.isSuccess && <span role="status" className="success-message">Guardado.</span>}
    <Button variant="outline" disabled={!content.trim() || (!isNote && content === value) || command.isPending}>
      {isNote ? 'Guardar nota' : 'Guardar diagnóstico'}</Button>
  </form>
}

function QuoteForm({ orderId, current }: { orderId: string; current?: Quote }) {
  const [base, setBase] = useState<Quote | null | undefined>()
  const [error, setError] = useState<unknown>(null)
  const command = useCommand(orderId)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const data = new FormData(event.currentTarget)
    const amount = parseMoney(String(data.get('amount')))
    if (amount === null) { setError(new Error('Ingresá un importe válido en pesos, por ejemplo 85.000,50.')); return }
    command.mutate({ action: 'quote.publish', input: {
      order_id: orderId, expected_version: base?.version ?? 0, amount_cents: amount, public_text: data.get('public_text'),
    } }, { onSuccess: () => setBase(undefined) })
  }
  if (base === undefined) return <Button type="button" variant="outline" className="mt-action" onClick={() => setBase(current ?? null)}>
    {current ? 'Preparar nueva versión' : 'Preparar presupuesto'}</Button>
  return <form className="form-stack form-compact quote-form" onSubmit={submit}>
    <label>Importe (ARS)<input name="amount" inputMode="decimal" required placeholder="85.000,00" /></label>
    <label>Descripción para el cliente<textarea name="public_text" required minLength={2} maxLength={800} rows={3} defaultValue={base?.public_text} />
      <small>Este texto será público. Describí solo el trabajo y los repuestos.</small></label>
    <ErrorMessage error={error ?? command.error} />
    <div className="actions"><Button type="button" variant="outline" onClick={() => { setBase(undefined); setError(null); command.reset() }}>Cancelar</Button>
      <Button disabled={command.isPending}>Publicar presupuesto</Button></div>
  </form>
}

function TrackingActions({ orderId, closed, phone, issued }: { orderId: string; closed: boolean; phone: string | null; issued: boolean }) {
  const [token, setToken] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState<unknown>(null)
  const command = useCommand(orderId)
  const link = token ? location.origin + '/seguimiento/' + token : ''
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setCopyError(null) }
    catch { setCopyError(new Error('Seleccioná la dirección y copiala manualmente.')) }
  }
  function change(action: 'tracking.issue' | 'tracking.revoke') {
    if (issued && !window.confirm(action === 'tracking.issue'
      ? '¿Generar otro enlace? El anterior dejará de funcionar.' : '¿Revocar el enlace actual?')) return
    command.mutate({ action, input: { order_id: orderId } }, {
      onSuccess: result => { setToken(result.token ?? ''); setCopied(false); setCopyError(null) },
    })
  }
  return <section className="card padded detail-card">
    <h2><Link2 size={20} />Seguimiento público</h2>
    <p className="muted">{closed ? 'El enlace venció al registrar la entrega.' : issued
      ? 'El cliente puede consultar la orden con el enlace vigente.' : 'Generá un enlace para compartir el estado y el presupuesto.'}</p>
    {!closed && <>
      <div className="actions mt-action">
        <Button onClick={() => change('tracking.issue')} disabled={command.isPending} variant="outline">
          {issued ? 'Generar otro enlace' : 'Generar enlace'}</Button>
        {issued && <Button variant="ghost" disabled={command.isPending} onClick={() => change('tracking.revoke')}>Revocar</Button>}
      </div>
      {link && <div className="share box">
        <label>Enlace para compartir<input value={link} readOnly onFocus={event => event.currentTarget.select()} /></label>
        <div className="actions">
          <Button type="button" variant="outline" onClick={() => void copy()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copiado' : 'Copiar'}</Button>
          <Button asChild variant="ghost"><a href={link} target="_blank" rel="noreferrer"><ExternalLink size={16} />Abrir</a></Button>
          {phone && <Button asChild variant="ghost"><a href={whatsappUrl(phone, 'Hola, podés seguir tu reparación acá: ' + link)}
            target="_blank" rel="noreferrer"><MessageCircle size={16} />Compartir</a></Button>}
        </div>
      </div>}
      <ErrorMessage error={copyError ?? command.error} />
    </>}
  </section>
}
