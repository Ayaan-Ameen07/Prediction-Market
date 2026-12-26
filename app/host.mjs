import {inspectJournal,checkpoint} from './operations.mjs'
import {setTimeout as wait} from 'node:timers/promises'
import {join} from 'node:path'

const {SUPABASE_URL:url,SUPABASE_SECRET_KEY:key}=process.env
if(!key||!url||new URL(url).protocol!=='https:')throw Error('Missing HTTPS database configuration')
async function storage(path){
  const headers={apikey:key}
  if(key.startsWith('eyJ'))headers.Authorization='Bearer '+key
  const r=await fetch(url.replace(/\/+$/,'')+'/rest/v1/'+path,{headers,signal:AbortSignal.timeout(10000),redirect:'error'})
  if(!r.ok)throw Error('Database request failed')
  return r.json()
}
const watch=process.argv.includes('--watch')
let savedDay=''
do{
  try{
    const {rows,markets,summary}=await inspectJournal(storage)
    if(watch)console.clear()
    console.log('BoilerMarket private host',new Date().toISOString())
    console.table(markets.filter(m=>!['YES','NO'].includes(m.status)))
    console.table(summary)
    process.exitCode=summary.delayed?1:0
    const day=new Date().toISOString().slice(0,10)
    if(rows.length&&day!==savedDay&&process.argv.includes('--backup')){
      await checkpoint(join(process.cwd(),'out','private-journal'),rows)
      savedDay=day
      console.log('Journal replay verified and checkpoint saved.')
    }
  }catch{
    console.error('Host check failed. Check database connectivity, Rust, Python and backup permissions.')
    process.exitCode=1
  }
  if(watch)await wait(60000)
}while(watch)
