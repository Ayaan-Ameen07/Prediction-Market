import {mkdir,writeFile,readFile,rename} from 'node:fs/promises'
import {join} from 'node:path'
import {replay} from './exchange.mjs'
import {scores} from './scores.mjs'

export async function inspectJournal(storage,now=Date.now()){
  const rows=[]
  const [last]=await storage('bm_commands?select=seq&order=seq.desc&limit=1')
  const head=last?.seq||0
  while(rows.length<head){
    const page=await storage('bm_commands?select=seq,body&seq=gt.'+rows.length+'&seq=lte.'+head+'&order=seq.asc&limit=500')
    if(!page.length)throw Error('Incomplete journal')
    for(const {seq,body} of page){
      if(seq!==rows.length+1)throw Error('Unexpected journal sequence')
      rows.push(body)
    }
  }
  const book=replay(rows)
  const snapshot=book.view(0,now)
  const markets=snapshot.markets.filter(m=>!m.archived&&m.asset).map(m=>({
    id:m.m,asset:m.asset,strike:m.strike,cutoff:new Date(m.closesAt).toISOString(),
    status:m.result!==undefined?(m.result?'YES':'NO'):m.pending?(now>m.closesAt+90000?'Delayed':'Pending'):'Open',
    volume:m.volume,participants:m.participants
  }))
  const scored=await scores(book,rows.at(-1)?.time||now)
  return {rows,markets,summary:{commands:head,trades:book.fills.length/2,scored:Object.keys(scored).length,
    delayed:markets.filter(m=>m.status==='Delayed').length}}
}

// Seven rotating local UTC slots. Files contain only replay commands.
export async function checkpoint(directory,rows,now=new Date()){
  if(!rows.length)return
  await mkdir(directory,{recursive:true,mode:0o700})
  const path=join(directory,'journal-'+now.getUTCDay()+'.json')
  const temp=path+'.'+process.pid+'.tmp'
  const data=JSON.stringify({saved:now.toISOString(),rows})
  await writeFile(temp,data,{mode:0o600})
  const saved=JSON.parse(await readFile(temp,'utf8'))
  if(replay(saved.rows).version!==rows.length)throw Error('Replay check failed')
  await rename(temp,path)
}
