import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const routes = readdirSync('server/api', { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'))

it.each(routes)('%s checks who is calling', (file) => {
  const source = readFileSync(`server/api/${file}`, 'utf8')
  expect(source).toMatch(/export default definePrivateHandler\(|\n {2}requireAuthorization\(event, /)
})
