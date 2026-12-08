import serverless from 'serverless-http'
import { createApi } from '../../server/api'
import { createSupabaseDatabase, type Database } from '../../server/database'

let db: Database | undefined
export const handler = serverless(createApi(() => db ??= createSupabaseDatabase()))
