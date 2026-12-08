import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export interface Database {
  user(token: string): Promise<string | null>
  rows<T>(token: string, table: Table, filters: Filters): Promise<T[]>
  command(token: string, workshop: string, action: string, input: Record<string, unknown>): Promise<{ id: string }>
  tracking(hash: string, decision?: { quoteId: string; decision: 'aprobado' | 'rechazado' }): Promise<unknown>
}

export type Table = 'workshops' | 'memberships' | 'orders' | 'customers' | 'quotes' | 'order_events'
export type Filters = Record<string, string>

export function createSupabaseDatabase(): Database {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  const serverKey = process.env.SUPABASE_SECRET_KEY
  if (!url || !key || !serverKey) throw new Error('Falta configurar Supabase en el servidor')
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
  const server = createClient(url, serverKey, options)
  const client = (token: string) => createClient(url, key, { ...options, accessToken: async () => token })

  async function rpc(db: SupabaseClient, fn: string, params: Record<string, unknown>) {
    const { data, error } = await db.rpc(fn, params)
    if (error) throw error
    return data
  }

  return {
    async user(token) {
      const { data, error } = await createClient(url, key, options).auth.getUser(token)
      if (error && error.status && error.status >= 500) throw error
      return data.user?.id ?? null
    },
    async rows<T>(token: string, table: Table, filters: Filters) {
      const result: T[] = []
      for (let offset = 0; ; offset += 500) {
        let query = client(token).from(table).select('*')
        for (const [key, value] of Object.entries(filters)) query = query.eq(key, value)
        const sorted = query.order(table === 'memberships' ? 'user_id' : 'id')
        if (table === 'memberships') sorted.order('workshop_id')
        const { data, error } = await sorted.range(offset, offset + 499)
        if (error) throw error
        result.push(...data as T[])
        if (data.length < 500) return result
      }
    },
    command: (token, workshop, action, input) =>
      rpc(client(token), 'workshop_command', { p_workshop: workshop, p_action: action, p_input: input }),
    tracking: (hash, decision) => decision
      ? rpc(server, 'tracking_decide', { p_hash: hash, p_quote: decision.quoteId, p_decision: decision.decision })
      : rpc(server, 'tracking_read', { p_hash: hash }),
  }
}
