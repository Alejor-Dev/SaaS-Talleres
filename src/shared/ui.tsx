import type { ComponentProps } from 'react'
import { Slot } from '@radix-ui/react-slot'
import { Activity, AlertCircle } from 'lucide-react'
import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { statusLabels, type Status } from './contracts'

export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)) }

export function Button({ asChild, variant = 'primary', className, ...props }: ComponentProps<'button'> & {
  asChild?: boolean; variant?: 'primary' | 'outline' | 'ghost' | 'danger'
}) {
  const Comp = asChild ? Slot : 'button'
  return <Comp className={cn('button', 'button-' + variant, className)} {...props} />
}

export function Brand() {
  return <div className="brand"><span className="brand-icon"><Activity size={24} strokeWidth={2.3} /></span>
    <span>Banco de Taller</span></div>
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={'badge badge-' + status}><i aria-hidden="true" />{statusLabels[status]}</span>
}

export function ErrorMessage({ error }: { error: unknown }) {
  if (!error) return null
  return <div className="error-message" role="alert"><AlertCircle size={17} />
    <span>{error instanceof Error ? error.message : 'Ocurrió un error. Volvé a intentar.'}</span>
  </div>
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="empty"><strong>{title}</strong>{children && <p>{children}</p>}</div>
}

export function Loading() {
  return <div className="empty" role="status"><span className="spinner" /> Cargando…</div>
}
