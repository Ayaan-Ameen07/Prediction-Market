import {portfolioHistory} from './portfolio.mjs'
import { quotes,scheduled } from './quotes.mjs'
import { nextSettlement,settlementStatus } from './crypto.mjs'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { binary,check,command,encode,ledger } from './exchange.mjs'
import { ranking,scores } from './scores.mjs'

// A single writer per process. The SQL commit checks the sequence across processes.
let tail=Promise.resolve(), worker, book, results, lastTime
export function sharedRequest(storage,userId,data){
  return enqueue(()=>execute(storage,userId,data))
}

export function maintainExchange(storage,actor){
  return enqueue(()=>execute(storage,actor,undefined,true))
}

export function stopExchange(){
  return enqueue(reset)
}

function enqueue(run){
  const task=tail.then(()=>run())
  tail=task.catch(()=>{})
  return task
}

function reset(){
  worker?.kill()
  worker=undefined
  book=ledger()
  results=null
  lastTime=0
}

async function apply(rows){
  if(!rows.length)return
  if(!worker){
    worker=spawn(binary,[],{windowsHide:true,stdio:['pipe','pipe','inherit']})
    worker.on('error',()=>{})
    worker.stdin.on('error',()=>{})
    worker.lines=createInterface({input:worker.stdout})[Symbol.asyncIterator]()
  }
  const proc=worker
  const offset=book.version
  const events=rows.map(()=>[])
  const timer=setTimeout(()=>proc.kill(),15000)
  try{
    proc.stdin.write(rows.map((row,i)=>encode(row,offset+i)).join('\n')+'\nflush\n')
    while(true){
      const {done,value}=await proc.lines.next()
      if(done)throw Error('Matching engine stopped')
      if(value==='done')break
      const [seq,...event]=value.split(' ')
      events[Number(seq)-offset-1].push(event)
    }
    rows.forEach((row,i)=>{
      book.apply(row,events[i])
      lastTime=Math.max(lastTime,row.time)
    })
    results=null
  }finally{clearTimeout(timer)}
}

async function execute(storage,userId,data,maintenance=false){
  check(Number.isSafeInteger(userId)&&userId>0&&Number.isSafeInteger(userId+2),'Invalid session.')
  const u=userId+2
  if(!worker||worker.exitCode!==null||worker.signalCode)reset()
  let message=''
  let tentative=false
  try{
    while(true){
      const page=await storage('bm_commands?select=seq,body&seq=gt.'+book.version+'&order=seq.asc&limit=500')
      if(!page.length)break
      if(page.some((r,i)=>r.seq!==book.version+i+1))throw Error('Missing command')
      tentative=true
      await apply(page.map(r=>r.body))
      tentative=false
      // A project may cap pages below our requested 500 rows.
    }
    // Only the server clock can issue automatic commands. Reads never write.
    const feed=quotes()
    const markets=book.view(u).markets
    const automatic=maintenance && (await nextSettlement(markets,u)??scheduled(markets,u,feed)[0])
    if(maintenance&&!automatic)return null
    if(automatic)data={version:book.version,request:crypto.randomUUID()}
    if(data){
      check(typeof data.request==='string'&&/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(data.request),'Missing request ID.')
      check(data.version===book.version,'Market updated. Review and submit again.')
      const row=automatic||command(data,u,book.view(u))
      row.time=Math.max(row.time,lastTime+1)
      if(row.op==='order')check(row.time<book.view(u).markets[row.m-1].closesAt,'Trading has ended.')
      const start=book.fills.length
      tentative=true
      await apply([row])
      const fills=book.fills.slice(start)
      results=await scores(book,lastTime)
      const changed=new Set(fills.map(f=>f.u))
      if(row.op==='resolve')for(const f of book.fills)if(f.m===row.m)changed.add(f.u)
      const snapshots=[...changed].filter(id=>results[id]).map(id=>{
        const {score,win_rate,avg_edge_ticks,n_closed_lots,performance_score,consistency_score,confidence_score}=results[id]
        return {uid:id-2,score,win_rate,avg_edge_ticks,n_closed_lots,performance_score,consistency_score,confidence_score}
      })
      const ok=await storage('rpc/bm_commit',{method:'POST',body:JSON.stringify({
        expected:data.version,actor:userId,request_id:data.request,cmd:row,executions:fills,snapshots
      })})
      check(ok===true,'Exchange changed. Refresh before resubmitting.')
      tentative=false
      if(maintenance)return row.op
      const order=book.orders[book.version]
      message=order?order.filled+' filled · '+order.left+' open'+(order.reason?' · remainder expired':''):
        ({create:'Market created',resolve:'Market settled',cancel:'Order cancelled'})[row.op]
    }
    results??=await scores(book,lastTime)
    const view=book.view(u)
    return structuredClone({...view,history:portfolioHistory(view),...ranking(results,u,book),quotes:feed,settlementStatus:settlementStatus(markets),message:automatic?'':message,shared:true,trader:userId})
  }catch(error){
    // An uncertain commit or rejected command must never leak tentative state.
    // Validation errors before dispatch leave the committed engine intact.
    if(tentative||error?.status!==400)reset()
    throw error
  }
}
