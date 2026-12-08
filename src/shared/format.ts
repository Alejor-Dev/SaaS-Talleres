const moneyFormat = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS' })
const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'America/Argentina/Buenos_Aires' })
const dateTimeFormat = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires',
})
export const money = (cents: number) => moneyFormat.format(cents / 100)
export const date = (value: string) => dateFormat.format(new Date(value))
export const dateTime = (value: string) => dateTimeFormat.format(new Date(value))
export const orderNumber = (value: number) => 'OT-' + String(value).padStart(4, '0')
export const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()
export const whatsappUrl = (phone: string, message?: string) =>
  'https://wa.me/' + phone + (message ? '?text=' + encodeURIComponent(message) : '')

export function parseMoney(value: string) {
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(value.trim())) return null
  const [pesos, cents = ''] = value.trim().replaceAll('.', '').split(',')
  const total = Number(pesos) * 100 + Number(cents.padEnd(2, '0'))
  return Number.isSafeInteger(total) && total > 0 && total <= 2147483647 ? total : null
}

export function argentinePhone(value: string) {
  const digits = value.replace(/[\s()+-]/g, '')
  if (!digits) return null
  if (/^\d{10}$/.test(digits)) return '549' + digits
  if (/^549\d{10}$/.test(digits)) return digits
  throw new Error('Ingresá un celular con código de área, sin 0 ni 15.')
}
