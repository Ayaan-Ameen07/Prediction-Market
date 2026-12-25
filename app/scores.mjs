import { execFile } from 'node:child_process'
import { resolve } from 'node:path'

const minimumMarkets=15

export async function scores(book,time){
  const assets=book.scoringAssets()
  const fills=book.fills.filter(f=>f.u>2&&assets[f.m])
  if(!fills.length)return {}
  const settlements=book.settlements.filter(s=>assets[s.m])
  const input=JSON.stringify({fills,settlements,assets,time})
  const output=await new Promise((done,fail)=>{
    const child=execFile(process.env.BM_PYTHON|| (process.platform==='win32'?'python':'python3'),
      [resolve(process.cwd(),'reputation/exchange_scores.py')],
      {encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:32*1024*1024},
      (error,stdout)=>error?fail(error):done(stdout))
    child.stdin.on('error',fail)
    child.stdin.end(input)
  })
  return JSON.parse(output)
}

export function ranking(results,u){
  const ranked=Object.entries(results)
    .filter(([,r])=>r.resolved_markets>=minimumMarkets)
    .map(([id,r])=>({
      trader:'Trader '+(Number(id)-2),me:Number(id)===u,score:r.score,
      resolved:r.resolved_markets,winRate:r.win_rate
    })).sort((a,b)=>b.score-a.score||b.resolved-a.resolved)
  return {
    reputation:results[u]||null,minimumMarkets,
    rank:ranked.findIndex(r=>r.me)+1||null,
    leaderboard:ranked.slice(0,10)
  }
}
