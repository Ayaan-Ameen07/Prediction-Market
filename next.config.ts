import type { NextConfig } from 'next'

const id = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID?.trim()
if (id && !/^[0-9a-f]{32}$/i.test(id)) {
  throw new Error('Invalid Reown project ID. Leave NEXT_PUBLIC_REOWN_PROJECT_ID blank for browser wallets.')
}
const nextConfig: NextConfig = {}

export default nextConfig
