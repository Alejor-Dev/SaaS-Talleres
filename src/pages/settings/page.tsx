import { useState, type FormEvent } from 'react'
import { Store } from 'lucide-react'
import { useCommand, useWorkshop } from '../../features/workshop/model'
import { argentinePhone } from '../../shared/format'
import { Button, ErrorMessage } from '../../shared/ui'

export function SettingsPage() {
  const { workspace } = useWorkshop()
  const command = useCommand()
  const [error, setError] = useState<unknown>(null)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    const form = new FormData(event.currentTarget)
    try {
      command.mutate({ action: 'workshop.save', input: {
        name: form.get('name'), whatsapp: argentinePhone(String(form.get('whatsapp'))),
      } })
    } catch (error) { setError(error) }
  }
  return <>
    <div className="page-heading"><div><h1>Configuración</h1><p>Administrá el nombre comercial y el contacto del taller.</p></div></div>
    <section className="card padded form-card"><h2><Store size={20} />Datos del taller</h2>
      <form className="form-stack" onSubmit={submit} onChange={() => { setError(null); command.reset() }}>
        <label>Nombre comercial<input required minLength={2} maxLength={80} name="name" defaultValue={workspace.workshop.name} /></label>
        <label>WhatsApp del taller<input name="whatsapp" type="tel" defaultValue={workspace.workshop.whatsapp ?? ''} />
          <small>Este número aparece como contacto en el seguimiento público.</small></label>
        <ErrorMessage error={error ?? command.error} />
        {command.isSuccess && !error && <p className="success-message" role="status">Datos guardados.</p>}
        <div className="form-actions"><Button disabled={command.isPending}>Guardar cambios</Button></div>
      </form>
    </section>
  </>
}
