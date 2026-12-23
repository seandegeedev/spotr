import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from '../db/schema'

let db: ReturnType<typeof connect> | undefined

function connect() {
  const databaseUrl = process.env.DATABASE_URL
  if (!databaseUrl) throw createError({ statusCode: 500, message: 'DATABASE_URL is not set' })
  // Plain Postgres, so any host works. Few connections, because each server instance has its own.
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 3, idleTimeoutMillis: 10_000 })
  // A host may drop an idle connection. The pool replaces it, but an unhandled event would stop the server.
  pool.on('error', error => console.warn('Database connection lost:', error.message))
  return drizzle(pool, { schema })
}

export const useDb = () => db ??= connect()
