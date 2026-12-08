import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { createQueryCache } from '../shared/query'
import { TrackingPage } from '../pages/tracking/page'
import { Loading } from '../shared/ui'
import './styles.css'

const queryClient = createQueryCache()
const Panel = lazy(() => import('./panel'))

createRoot(document.getElementById('root')!).render(
  <StrictMode><QueryClientProvider client={queryClient}><BrowserRouter>
    <Suspense fallback={<Loading />}><Routes>
      <Route path="/seguimiento/:token" element={<TrackingPage />} />
      <Route path="/seguimiento" element={<TrackingPage />} />
      <Route path="/*" element={<Panel />} />
    </Routes></Suspense>
  </BrowserRouter></QueryClientProvider></StrictMode>,
)
