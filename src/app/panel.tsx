import { useState } from 'react'
import { QueryClientProvider, useQuery } from '@tanstack/react-query'
import { ChevronDown, ClipboardList, LayoutGrid, LogOut, Settings, Store, Users } from 'lucide-react'
import { NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom'
import { useSession } from '../features/auth/session'
import { workshopContext } from '../features/workshop/model'
import { Login } from '../pages/login/page'
import { OrdersPage, NewOrder } from '../pages/orders/page'
import { OrderPage } from '../pages/order/page'
import { CustomersPage, CustomerPage } from '../pages/customers/page'
import { SettingsPage } from '../pages/settings/page'
import { ApiError, request } from '../shared/api'
import type { Profile, Workspace } from '../shared/contracts'
import { initials } from '../shared/format'
import { createQueryCache } from '../shared/query'
import { Brand, Button, Empty, ErrorMessage, Loading } from '../shared/ui'

const roleLabel = { admin: 'Administrador', manager: 'Manager', tecnico: 'Técnico' }

export default function Panel() {
  const session = useSession()
  const navigate = useNavigate()
  async function leave() {
    await session.signOut()
    navigate('/', { replace: true })
  }
  if (session.identity === undefined) return <Loading />
  if (!session.identity) return <Login signIn={session.signIn} />
  return <PrivateSession key={session.identity.id} identity={session.identity.id} token={session.identity.token} leave={leave} />
}

function PrivateSession({ identity, token, leave }: { identity: string; token: string; leave: () => Promise<void> }) {
  const [cache] = useState(createQueryCache)
  return <QueryClientProvider client={cache}><PrivatePanel token={token} leave={leave} selectionKey={'active-workshop:' + identity} /></QueryClientProvider>
}

function PrivatePanel({ token, leave, selectionKey }: { token: string; leave: () => Promise<void>; selectionKey: string }) {
  const workshops = useQuery({ queryKey: ['workshops'], queryFn: () => request<Profile[]>('/workshops', token) })
  const [selected, setSelected] = useState(() => sessionStorage.getItem(selectionKey))
  const navigate = useNavigate()
  const profile = workshops.data?.find(item => item.workshop_id === selected) ?? workshops.data?.[0]
  const workspace = useQuery({
    queryKey: ['workspace', profile?.workshop_id],
    queryFn: () => request<Workspace>('/workshops/' + profile?.workshop_id + '/workspace', token),
    enabled: !!profile,
  })

  if (workshops.isPending) return <Loading />
  if (workshops.isError || !profile) return <main className="standalone">
    <Brand />
    <ErrorMessage error={workshops.error instanceof ApiError && workshops.error.status === 401
      ? new Error('La sesión venció. Volvé a ingresar.') : workshops.error} />
    {!profile && !workshops.isError && <Empty title="Tu cuenta todavía no tiene un taller." />}
    <Button onClick={() => void leave()}>Volver al ingreso</Button>
  </main>
  const nav = [
    { label: 'Resumen', icon: LayoutGrid, to: '/' },
    { label: 'Órdenes', icon: ClipboardList, to: '/ordenes' },
    { label: 'Clientes', icon: Users, to: '/clientes' },
    ...(profile.role === 'admin' ? [{ label: 'Configuración', icon: Settings, to: '/configuracion' }] : []),
  ]
  return <div className="panel-shell">
    <aside className="sidebar">
      <Brand />
      <div className="shop-picker">
        <div className="shop-icon"><Store size={18} /></div>
        <div><span className="shop-label">Taller activo</span><strong>{profile.workshop.name}</strong></div>
        <ChevronDown size={15} className="shop-chevron" aria-hidden="true" />
        <select aria-label="Taller activo" value={profile.workshop_id}
          onChange={event => {
            const id = event.target.value
            sessionStorage.setItem(selectionKey, id)
            setSelected(id)
            navigate('/')
          }}>
          {workshops.data?.map(item => <option value={item.workshop_id} key={item.workshop_id}>{item.workshop.name}</option>)}
        </select>
      </div>
      <nav aria-label="Panel del taller" className="main-nav">{nav.map(({ label, icon: Icon, to }) =>
        <NavLink to={to} key={to} end={to === '/'}><Icon size={19} /><span>{label}</span></NavLink>,
      )}</nav>
      <div className="account">
        <span className="avatar">{initials(profile.name)}</span>
        <div><strong>{profile.name}</strong><small>{roleLabel[profile.role]}</small></div>
        <Button variant="ghost" className="icon-button" title="Cerrar sesión" aria-label="Cerrar sesión"
          onClick={() => void leave()}><LogOut size={17} /></Button>
      </div>
    </aside>
    <div className="panel-main">
      <header className="topbar"><span><Store size={16} /> {profile.workshop.name}</span>
        <span className="topbar-role">{roleLabel[profile.role]}</span></header>
      <main className="page-content" id="contenido">
        {workspace.isPending ? <Loading /> : workspace.isError ? <ErrorMessage error={workspace.error} /> :
          <workshopContext.Provider value={{ token, profile, workspace: workspace.data }} key={profile.workshop_id}>
            <Routes>
              <Route index element={<OrdersPage overview />} />
              <Route path="ordenes" element={<Outlet />}>
                <Route index element={<OrdersPage />} />
                <Route path="nueva" element={profile.role === 'tecnico' ? <Navigate to="/ordenes" replace /> : <NewOrder />} />
                <Route path=":id" element={<OrderPage />} />
              </Route>
              <Route path="clientes" element={<CustomersPage />} />
              <Route path="clientes/:id" element={<CustomerPage />} />
              <Route path="configuracion" element={profile.role === 'admin' ? <SettingsPage /> : <Navigate to="/" replace />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </workshopContext.Provider>}
      </main>
    </div>
  </div>
}
