import { getSession, hasTrustedOrigin, supabaseRequest } from '@/lib/auth/server'
import { sharedRequest } from '../shared.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handle(request: Request) {
  const reply = (body: unknown, status = 200) => Response.json(body, {
    status, headers: { 'Cache-Control': 'private, no-store' }
  })
  try {
    const write = request.method === 'POST'
    if (write && (!hasTrustedOrigin(request) || request.headers.get('content-type') !== 'application/json')) {
      return reply({ error: 'Invalid origin or content type.' }, 403)
    }
    const session = await getSession()
    if (!session) return reply({ error: 'Please sign in again.' }, 401)
    let data
    if (write) {
      const body = await request.text()
      if (body.length > 4096) return reply({ error: 'Request too large.' }, 413)
      data = JSON.parse(body)
      if (!data || data.trader !== session.userId) return reply({error:'Session changed.'},401)
    }
    return reply(await sharedRequest(supabaseRequest, session.userId, data))
  } catch (error) {
    if (error instanceof SyntaxError) return reply({error:'Invalid request.'},400)
    if (error instanceof Error && 'status' in error && error.status === 400) {
      return reply({error:error.message},400)
    }
    console.error('Exchange unavailable',error instanceof Error ? error.name : 'unknown')
    return reply({error:'Exchange unavailable.'},503)
  }
}
export { handle as GET, handle as POST }
