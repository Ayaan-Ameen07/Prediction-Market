import { maintainExchange } from './shared.mjs'

// A non-wallet identity satisfies the journal FK without impersonating a trader.
// It cannot sign in and is used only for create/resolve commands.
const identity='system:boilermarket:scheduler'
async function schedulerId(storage){
  const path='users?wallet_address=eq.'+encodeURIComponent(identity)+'&select=id'
  let [row]=await storage(path)
  if(!row){
    await storage('users?on_conflict=wallet_address',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},
      body:JSON.stringify({wallet_address:identity})
    })
    row=(await storage(path))[0]
  }
  if(!Number.isSafeInteger(row?.id)||row.id<1)throw Error('Scheduler identity unavailable')
  return row.id
}

export function startScheduler(storage){
  let actor,timer,stopped=false,failures=0
  async function tick(){
    let delay=5000
    try{
      actor??=await schedulerId(storage)
      if(stopped)return
      const action=await maintainExchange(storage,actor)
      // Catch up without overlapping writes or issuing a burst of candle requests.
      if(action)delay=1000
      if(failures)console.info('Exchange scheduler recovered')
      failures=0
    }catch(error){
      failures++
      delay=Math.min(30000,1000*2**Math.min(failures,5))
      if(failures===1||failures%10===0)
        console.error('Exchange scheduler retrying',error?.status??error?.name)
    }
    if(!stopped)timer=setTimeout(tick,delay)
  }
  void tick()
  return ()=>{stopped=true;clearTimeout(timer)}
}
