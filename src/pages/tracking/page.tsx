import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Activity, ArrowRight, Check, Clock3, FileText, Link2Off, MessageCircle, Store } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { ApiError, request } from '../../shared/api'
import type { Decision, Status, Tracking } from '../../shared/contracts'
import { dateTime, money, whatsappUrl } from '../../shared/format'
import { Brand, Button, ErrorMessage, Loading, StatusBadge } from '../../shared/ui'

const descriptions: Partial<Record<Status, string>> = {
  recibida: 'El taller recibió tu equipo. El próximo paso es el diagnóstico.',
  diagnostico: 'El taller está revisando tu equipo para preparar el presupuesto.',
  presupuesto: 'Ya podés revisar el presupuesto y responder desde esta página.',
  presupuesto_rechazado: 'El taller recibió tu respuesta. Comunicate si necesitás coordinar el retiro.',
  reparacion: 'El taller está trabajando en la reparación.',
  lista: 'Tu equipo está listo para retirar. Coordiná el retiro con el taller.',
}

export function TrackingPage() {
  const { token } = useParams()
  const key = ['tracking', token]
  const cache = useQueryClient()
  const [intent, setIntent] = useState<{ choice: Decision; quote: string } | null>(null)
  const [feedback, setFeedback] = useState('')
  const tracking = useQuery({
    queryKey: key, queryFn: () => request<Tracking>('/public/tracking', undefined, { token }),
    enabled: !!token, staleTime: 0, gcTime: 0, refetchInterval: 20_000,
  })
  const decision = useMutation({
    mutationFn: ({ choice, quote }: { choice: Decision; quote: string }) =>
      request<Tracking>('/public/tracking/decision', undefined, { token, decision: choice, quote_id: quote }),
    onSuccess: data => { cache.setQueryData(key, data); setIntent(null); setFeedback('Tu decisión quedó registrada.') },
    onError: error => {
      if (error instanceof ApiError && [404, 409].includes(error.status)) {
        setIntent(null)
        void cache.invalidateQueries({ queryKey: key })
      }
    },
  })

  useEffect(() => {
    const title = document.title
    document.title = 'Seguimiento de reparación · Banco de Taller'
    return () => { document.title = title }
  }, [])

  const data = tracking.data
  const quote = data?.quote
  const unavailable = !token || tracking.error instanceof ApiError && tracking.error.status === 404
  const awaiting = data?.status === 'presupuesto' && !!quote && !quote.decision
  const activeIntent = awaiting && intent?.quote === quote.id ? intent : null

  return <div className="tracking-shell">
    <header className="tracking-top"><div><Brand /><span>Seguimiento</span></div></header>
    <main className="tracking-main">
      {unavailable ? <section className="card tracking-card tracking-unavailable">
        <div className="surface-icon"><Link2Off size={24} /></div>
        <h1>Este enlace no está disponible</h1>
        <p>Si necesitás consultar por tu reparación, comunicate con el taller por el canal habitual.</p>
      </section> : tracking.isPending ? <Loading /> : tracking.isError ? <section className="card tracking-card">
        <h1>Seguimiento de reparación</h1><ErrorMessage error={tracking.error} />
        <Button variant="outline" onClick={() => void tracking.refetch()}>Volver a intentar</Button>
      </section> : data && <>
        <div className="tracking-title"><span><Store size={17} />{data.workshop_name}</span>
          <h1>Seguimiento de reparación</h1></div>
        <section className="card tracking-card">
          <div className="tracking-card-title"><span className="surface-icon"><Activity size={24} /></span><div><h2>Estado actual</h2>
            <StatusBadge status={data.status} /></div></div>
          <p>{descriptions[data.status]}</p>
          <small className="tracking-update"><Clock3 size={16} />Actualizado el {dateTime(data.updated_at)}</small>
        </section>
        {quote && <section className="card tracking-card">
          <h2><FileText size={20} />Presupuesto</h2>
          <strong className="tracking-money">{money(quote.amount_cents)} <small>ARS</small></strong>
          <p>{quote.public_text}</p>
          <div className="tracking-update">Versión {quote.version} · {dateTime(quote.published_at)}</div>
          {quote.decision && <p className="decision-result"><Check size={17} />Presupuesto {quote.decision}{quote.decided_at ? ' · ' + dateTime(quote.decided_at) : ''}</p>}
          {awaiting && !activeIntent && <div className="actions mt-action">
            <Button onClick={() => { decision.reset(); setIntent({ choice: 'aprobado', quote: quote.id }) }}>Aprobar presupuesto <ArrowRight size={17} /></Button>
            <Button variant="outline" onClick={() => { decision.reset(); setIntent({ choice: 'rechazado', quote: quote.id }) }}>Rechazar presupuesto</Button>
          </div>}
          {activeIntent && <form className="confirmation box" onSubmit={event => {
            event.preventDefault()
            decision.mutate(activeIntent)
          }}>
            <strong>¿Confirmás que querés {activeIntent.choice === 'aprobado' ? 'aprobar' : 'rechazar'} el presupuesto?</strong>
            <div className="actions"><Button type="button" variant="outline" disabled={decision.isPending} onClick={() => setIntent(null)}>Cancelar</Button>
              <Button variant={activeIntent.choice === 'aprobado' ? 'primary' : 'danger'} disabled={decision.isPending}>
                {decision.isPending ? 'Guardando…' : activeIntent.choice === 'aprobado' ? 'Confirmar aprobación' : 'Confirmar rechazo'}</Button>
            </div>
          </form>}
          <ErrorMessage error={decision.error} />
          {feedback && <p className="success-message" role="status">{feedback}</p>}
        </section>}
        {data.whatsapp && <Button asChild variant="outline" className="tracking-contact"><a href={whatsappUrl(data.whatsapp)} target="_blank" rel="noreferrer">
          <MessageCircle size={19} />Escribir al taller por WhatsApp</a></Button>}
      </>}
    </main>
  </div>
}
