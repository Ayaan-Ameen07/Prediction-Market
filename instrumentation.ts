export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NEXT_PHASE === 'phase-production-build') return
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) return
  const host = globalThis as typeof globalThis & { bmScheduler?: () => void }
  if (host.bmScheduler) return
  const { supabaseRequest } = await import('./src/lib/storage')
  const { startScheduler } = await import('./app/scheduler.mjs')
  host.bmScheduler ??= startScheduler(supabaseRequest)
}
