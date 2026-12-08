import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { chromium, expect as playwrightExpect } from '@playwright/test'

const origin = 'http://127.0.0.1:5173'
const expect = playwrightExpect.configure({ timeout: 20_000 })
const video = process.argv.find(argument => argument.startsWith('--video='))?.slice(8)
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : 'chromium' })
const context = await browser.newContext({
  viewport: { width: 1280, height: 845 },
  recordVideo: video ? { dir: 'test-results/video', size: { width: 1280, height: 845 } } : undefined,
})
const page = await context.newPage()
page.setDefaultTimeout(10_000)
const recording = page.video()
let completed = false
const errors: string[] = []
const pause = (ms = 2200) => video ? page.waitForTimeout(ms) : Promise.resolve()
page.on('pageerror', error => errors.push(error.message))
page.on('dialog', dialog => void dialog.accept())

try {
  await page.goto(origin)
  await expect(page.getByRole('heading', { name: 'Ingresá al taller' })).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Correo electrónico')).toBeFocused()
  await pause(1500)
  await page.getByRole('button', { name: 'Entrar como admin' }).click()
  await expect(page.getByRole('heading', { name: 'Resumen del taller' })).toBeVisible()
  await expect(page.getByText('Bafle activo JBL EON610')).toBeVisible()
  await pause()
  await mkdir('test-results', { recursive: true })
  await page.screenshot({ path: 'test-results/panel.png' })
  await page.getByLabel('Taller activo').selectOption({ label: 'Taller Punto Servicio' })
  await expect(page.getByText('Samsung Galaxy A54')).toBeVisible()
  await expect(page.getByText('Bafle activo JBL EON610')).toHaveCount(0)
  await page.getByLabel('Taller activo').selectOption({ label: 'Taller La Frecuencia' })
  await expect(page.getByText('Bafle activo JBL EON610')).toBeVisible()
  await page.getByRole('link', { name: 'Nueva orden' }).click()
  await page.getByRole('combobox', { name: 'Cliente', exact: true }).selectOption({ label: 'Camila Díaz' })
  await page.getByLabel('Equipo', { exact: true }).fill('Amplificador Orange Crush 35RT')
  await page.getByLabel('Falla informada').fill('El control de volumen genera ruido al moverlo.')
  await page.getByRole('combobox', { name: 'Técnico', exact: true }).selectOption({ label: 'Lucía Méndez' })
  await pause(1400)
  await page.getByRole('button', { name: 'Guardar orden' }).click()
  await expect(page.getByRole('heading', { name: 'Amplificador Orange Crush 35RT' })).toBeVisible()
  const orderUrl = page.url()
  await page.getByRole('button', { name: 'Iniciar diagnóstico' }).click()
  await expect(page.getByText('En diagnóstico', { exact: true })).toBeVisible()
  await page.getByLabel('Diagnóstico', { exact: true }).fill('Potenciómetro desgastado.')
  await page.getByRole('button', { name: 'Guardar diagnóstico' }).click()
  await expect(page.getByText('Guardado.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Preparar presupuesto' }).click()
  await page.getByLabel('Importe (ARS)').fill('62.500')
  await page.getByLabel('Descripción para el cliente').fill('Reemplazo del control de volumen y prueba de funcionamiento.')
  await pause(1400)
  await page.getByRole('button', { name: 'Publicar presupuesto' }).click()
  await expect(page.getByText('Versión 1 · Pendiente')).toBeVisible()
  await page.getByRole('button', { name: 'Generar enlace', exact: true }).click()
  const input = page.getByLabel('Enlace para compartir')
  await expect(input).toBeVisible()
  const trackingUrl = await input.inputValue()

  const mobile = await browser.newPage({ viewport: { width: 390, height: 820 } })
  try {
    const publicPage = await mobile.goto(trackingUrl)
    assert.equal(publicPage?.headers()['x-robots-tag'], 'noindex, nofollow')
    assert.equal(publicPage?.headers()['cache-control'], 'no-store')
    assert.equal(publicPage?.headers()['referrer-policy'], 'no-referrer')
    await expect(mobile.getByRole('heading', { name: 'Seguimiento de reparación' })).toBeVisible()
    await expect(mobile.getByText('Camila Díaz')).toHaveCount(0)
    await expect(mobile.getByText('Amplificador Orange Crush 35RT')).toHaveCount(0)
    assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await mobile.screenshot({ path: 'test-results/seguimiento-movil.png', fullPage: true })
    await mobile.getByRole('button', { name: 'Aprobar presupuesto' }).focus()
    await mobile.keyboard.press('Enter')
    await expect(mobile.getByRole('button', { name: 'Confirmar aprobación' })).toBeVisible()
  } finally {
    await mobile.close()
  }
  await page.goto(trackingUrl)
  await expect(page.getByRole('heading', { name: 'Seguimiento de reparación' })).toBeVisible()
  await pause(2400)
  await page.getByRole('button', { name: 'Aprobar presupuesto' }).click()
  await expect(page.getByRole('button', { name: 'Confirmar aprobación' })).toBeVisible()
  await pause(1000)
  await page.getByRole('button', { name: 'Confirmar aprobación' }).click()
  await expect(page.getByText('Tu decisión quedó registrada.')).toBeVisible()
  await expect(page.getByText('En reparación', { exact: true })).toBeVisible()
  await pause()

  await page.goto(orderUrl)
  await page.getByRole('button', { name: 'Marcar lista para retirar' }).click()
  await expect(page.getByRole('button', { name: 'Confirmar entrega' })).toBeVisible()
  await page.getByRole('button', { name: 'Confirmar entrega' }).click()
  await expect(page.getByText('El enlace venció al registrar la entrega.')).toBeVisible()
  await pause()
  await page.goto(trackingUrl)
  await expect(page.getByRole('heading', { name: 'Este enlace no está disponible' })).toBeVisible()
  await pause()
  assert.deepEqual(errors, [])
  completed = true
  console.log('Validado: recepción, diagnóstico, publicación, acceso móvil por teclado, aprobación, entrega y vencimiento.')
} finally {
  await context.close()
  if (recording && video && completed) {
    await mkdir(dirname(video), { recursive: true })
    await recording.saveAs(video)
  }
  await browser.close()
}
