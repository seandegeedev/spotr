// Applies database changes when production deploys. Previews may share the
// production database, so they must not change it.
import { spawnSync } from 'node:child_process'

if (process.env.VERCEL_ENV !== 'production') {
  console.log('Not a production deploy, so no database changes were applied.')
}
else {
  const { status } = spawnSync('drizzle-kit', ['migrate'], { stdio: 'inherit' })
  process.exit(status ?? 1)
}
