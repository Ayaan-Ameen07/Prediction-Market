import { allow, limited, readBody, TooLarge } from '@/lib/limits.mjs'
import { getSession, hasTrustedOrigin, supabaseRequest } from '@/lib/auth/server'
import { sharedRequest } from '../shared.mjs'
import { readProfiles } from '../profiles.mjs'
import { preferences, preferenceArgs, inbox } from '../activity.mjs'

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
    if (!write && !allow('read:'+session.userId,120)) return limited()
    let data
    if (write) {
      if (!allow('trade:'+session.userId,60)) return limited()
      const body = await readBody(request,4096)
      if (body.length > 4096) return reply({ error: 'Request too large.' }, 413)
      data = JSON.parse(body)
      if (!data || data.trader !== session.userId) return reply({error:'Session changed.'},401)
      if (data.op === 'create' && !allow('create:'+session.userId,3)) return limited()
      if (data.op === 'create' && process.env.BM_PAUSE_CREATION === '1')
        return reply({error:'Custom market creation is paused.'},403)
      if (data.op === 'order' && process.env.BM_PAUSE_ORDERS === '1')
        return reply({error:'New orders are paused. You can still cancel open orders.'},403)
    }
    const view = await sharedRequest(supabaseRequest, session.userId, data)
    if (write) return reply(view)
    const [profiles, prefs] = await Promise.all([
      readProfiles(supabaseRequest,session.userId,[...view.leaderboard,...Object.values(view.boards).flat(),...view.winners]).catch(()=>undefined),
      preferences(supabaseRequest,preferenceArgs(session.userId)).catch(()=>undefined)
    ])
    return reply({...view, profiles, prefs, alerts:inbox(view,prefs?.scores)})
  } catch (error) {
    if (error instanceof TooLarge) return reply({error:'Request too large.'},413)
    if (error instanceof SyntaxError) return reply({error:'Invalid request.'},400)
    if (error instanceof Error && 'status' in error && error.status === 400) {
      return reply({error:error.message},400)
    }
    console.error('Exchange unavailable',error instanceof Error ? error.name : 'unknown')
    return reply({error:'Exchange unavailable.'},503)
  }
}
export { handle as GET, handle as POST }
