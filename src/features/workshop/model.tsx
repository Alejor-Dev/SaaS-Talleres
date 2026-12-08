import { createContext, useContext } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Profile, Workspace } from '../../shared/contracts'
import { request } from '../../shared/api'

type WorkshopContext = { token: string; profile: Profile; workspace: Workspace }
export const workshopContext = createContext<WorkshopContext | null>(null)

export function useWorkshop() {
  const value = useContext(workshopContext)
  if (!value) throw new Error('Falta el contexto del taller.')
  return value
}

export function useCommand(orderId?: string) {
  const { token, profile } = useWorkshop()
  const id = profile.workshop_id
  const cache = useQueryClient()
  return useMutation({
    mutationFn: ({ action, input }: { action: string; input: Record<string, unknown> }) =>
      request<{ id: string; token?: string }>('/workshops/' + id + '/commands/' + action, token, input),
    onSettled: async (_result, error, command) => {
      if (error && (!(error instanceof Error) || !('status' in error) || error.status !== 409)) return
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['workspace', id] }),
        orderId ? cache.invalidateQueries({ queryKey: ['order', id, orderId] }) : Promise.resolve(),
        command.action === 'workshop.save' ? cache.invalidateQueries({ queryKey: ['workshops'] }) : Promise.resolve(),
      ])
    },
  })
}
