import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
import type { Database, Filters, Table } from '../server/database.ts'
import { newTrackingToken } from '../server/api.ts'
import { demoPassword, demoUsers, fixtureData } from './fixtures.ts'

const bootstrap = `
  create schema auth;
  create table auth.users (id uuid primary key);
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to authenticated;
`

export async function createLocalDatabase() {
  const pg = new PGlite()
  await pg.exec(bootstrap)
  await pg.exec(await readFile(new URL('../supabase/migrations/20261208000000_workshop.sql', import.meta.url), 'utf8'))
  const sampleToken = newTrackingToken()
  for (const user of demoUsers) await pg.query('insert into auth.users (id) values ($1)', [user.id])
  for (const [table, rows] of Object.entries(fixtureData(demoUsers.map(user => user.id), sampleToken, null))) {
    for (const row of rows) {
      const columns = Object.keys(row)
      const placeholders = columns.map((_, index) => '$' + (index + 1))
      await pg.query(`insert into public.${table} (${columns.join(', ')}) values (${placeholders.join(', ')})`, Object.values(row))
    }
  }

  const sessions = new Map<string, { id: string; expiry: number }>()
  function userId(token: string) {
    const session = sessions.get(token)
    return session && session.expiry > Date.now() ? session.id : null
  }
  function authenticated<T>(token: string, sql: string, values: unknown[]) {
    return pg.transaction(async tx => {
      const uid = userId(token)
      if (!uid) throw Object.assign(new Error('Invalid session'), { code: 'PT403' })
      await tx.exec('set local role authenticated')
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid])
      return tx.query<T>(sql, values)
    })
  }

  const database: Database = {
    user: async token => userId(token),
    async rows<T>(token: string, table: Table, filters: Filters) {
      const keys = Object.keys(filters)
      if (keys.some(key => !['id', 'workshop_id', 'order_id', 'user_id'].includes(key))) throw new Error('Invalid column')
      const where = keys.length ? ' where ' + keys.map((key, i) => key + ' = $' + (i + 1)).join(' and ') : ''
      const { rows } = await authenticated<T>(token, 'select * from public.' + table + where, Object.values(filters))
      return JSON.parse(JSON.stringify(rows)) as T[]
    },
    async command(token, workshop, action, input) {
      const { rows } = await authenticated<{ result: { id: string } }>(
        token, 'select public.workshop_command($1, $2, $3::jsonb) as result', [workshop, action, JSON.stringify(input)],
      )
      return rows[0].result
    },
    tracking(hash, decision) {
      return pg.transaction(async tx => {
        await tx.exec('set local role service_role')
        const { rows } = decision
          ? await tx.query<{ result: unknown }>('select public.tracking_decide($1, $2, $3) as result', [hash, decision.quoteId, decision.decision])
          : await tx.query<{ result: unknown }>('select public.tracking_read($1) as result', [hash])
        return rows[0].result
      })
    },
  }
  return {
    database,
    pg,
    sampleToken,
    login(email: string, password: string) {
      const user = demoUsers.find(entry => entry.email === email.toLowerCase())
      if (!user || password !== demoPassword) return null
      const token = randomBytes(32).toString('base64url')
      sessions.set(token, { id: user.id, expiry: Date.now() + 8 * 3_600_000 })
      return token
    },
  }
}
