import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

export function scores(book,time){
  const fills=book.fills.filter(f=>f.u>2)
  if(!fills.length)return {}
  const result=spawnSync(process.env.BM_PYTHON|| (process.platform==='win32'?'python':'python3'),
    [resolve(process.cwd(),'reputation/exchange_scores.py')],{
      input:JSON.stringify({fills,settlements:book.settlements,time}),
      encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:32*1024*1024
    })
  if(result.status!==0)throw result.error||Error(result.stderr)
  return JSON.parse(result.stdout)
}

export function ranking(results,u){
  const leaderboard=Object.entries(results).map(([id,r])=>({
    trader:'Trader '+(Number(id)-2),me:Number(id)===u,score:r.score,lots:r.n_closed_lots
  })).sort((a,b)=>b.score-a.score)
  return {reputation:results[u]||null,leaderboard:leaderboard.slice(0,10)}
}
