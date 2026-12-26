import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {replay} from './exchange.mjs'
import {portfolioHistory} from './portfolio.mjs'
import {inbox} from './activity.mjs'
import {ranking} from './scores.mjs'

test('shared UI shows one public trade, a private alert, history and safe profile text',async()=>{
  const book=replay([{op:'create',u:3,asset:'BTC',m:1,title:'BTC',strike:20,closesAt:Date.now()+60000,time:100},
    {op:'order',u:3,m:1,buy:true,yes:true,q:10,p:60,time:101},
    {op:'order',u:4,m:1,buy:true,yes:false,q:10,p:40,time:102}])
  const v=book.view(3)
  assert.equal(v.markets[0].participants,2)
  assert.equal(book.view(5).fills.length,0)
  const data={...v,shared:true,trader:1,prefs:{scores:[],watched:[],seen:0},alerts:inbox(v),history:portfolioHistory(v),
    ...ranking({3:{avg_edge_ticks:2,score:72,win_rate:.8,opponents:2,resolved_markets:15}},3,book),profiles:{1:{avatar:1,username:'Ayaan',bio:'<b>sample</b>'}}}
  const els={}
  const el=id=>els[id]??={value:'',innerHTML:'',classList:{toggle(){}},setAttribute(){},getAttribute(){},replaceChildren(){},showModal(){},insertAdjacentHTML(_,html){this.innerHTML+=html}}
  const ctx=vm.createContext({console,AbortController,fetch:async()=>({ok:true,json:async()=>data}),setTimeout,clearTimeout,setInterval(){},
    document:{getElementById:el,addEventListener(){},querySelectorAll:()=>[]},location:{pathname:'/trade'}})
  vm.runInContext(readFileSync(new URL('./ui.js',import.meta.url),'utf8'),ctx)
  await new Promise(r=>setImmediate(r))
  assert.equal(vm.runInContext('online',ctx),true)
  assert.match(el('rail').innerHTML,/Latest trades/)
  assert.match(el('alertRows').innerHTML,/Bought 10 YES/)
  assert.equal(el('unread').textContent,1)
  vm.runInContext('tab=true;section=4;render()',ctx)
  assert.match(el('historyRows').innerHTML,/10 YES/)
  vm.runInContext("tab='reputation';render();showTrader(0)",ctx)
  assert.match(el('profileContent').innerHTML,/&lt;b&gt;sample/)
  assert.match(el('account').innerHTML,/Founding Trader/)
})



