const $=id=>document.getElementById(id)
const money=n=>usd.format(n/100)
const safe=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const line=(a,b)=>'<div class="line"><span>'+a+'</span><b>'+b+'</b></div>'
let state,selected=1,buy=true,yes=true,busy=false,tab=false,timer,action
let online=false,poll
const market=()=>state.markets[selected-1]
const closed=m=>m.result!==undefined
const last=m=>closed(m)?(m.result?100:0):m.trades.at(-1)?.p
const chance=m=>last(m)===undefined?'—':last(m)+'%'
const holding=(m,y)=>state.positions[m.m+'-'+Number(y)]||0
const label=y=>y?'YES':'NO'
function notify(text){
  clearTimeout(timer)
  $('toast').textContent=text
  $('toast').hidden=false
  timer=setTimeout(()=>$('toast').hidden=true,4000)
}
let assetFilter='',sortIndex=0,section=0,accountRange='All',graphHover
$('tif').onchange=()=>ticket(false)
$('search').placeholder='Search by coin or target'
let browsing=true,category='All',fromPortfolio=false
let historyRange='All'
const watchKey=()=>state.shared?'bm:wallet:'+state.trader+':watch':'bm:crypto:watch'
function watched(){
  try{return new Set(JSON.parse(localStorage.getItem(watchKey())||'[]'))}
  catch{return new Set()}
}
function portfolioTotals(){
  const reserved=state.mine.reduce((sum,o)=>sum+(o.buy?o.p*o.left:0),0)
  const value=state.markets.reduce((sum,m)=>{
    const yesPrice=last(m)
    if(yesPrice==null||closed(m))return sum
    return sum+holding(m,true)*yesPrice+holding(m,false)*(100-yesPrice)
  },0)
  const total=state.cash+reserved+value
  return {value,reserved,total,change:total-100000}
}
const locked=m=>closed(m)||m.pending||!m.asset
const statusOf=m=>closed(m)?'Resolved '+label(m.result):m.pending?'Awaiting Coinbase close':m.asset?'Open':'Archived'
const coinLogo=m=>'<svg class="coin-logo" aria-hidden="true" viewBox="0 0 100 100"><use href="#coin-'+m.asset+'"/></svg>'
function art(m){
  const color={BTC:'#ffab42',ETH:'#94afff',SOL:'#54ebbe'}[m.asset]
  return '<svg class="cover" viewBox="0 0 310 130" aria-hidden="true"><rect width="310" height="130" fill="'+color+'" opacity=".1"/>'+
    '<g fill="none" stroke="'+color+'" opacity=".23">'+Array.from({length:12},(_,i)=>'<circle cx="235" cy="65" r="'+(51+i*9)+'"/>').join('')+'</g>'+
    '<use href="#coin-'+m.asset+'" x="192" y="22" width="86" height="86"/>'+
    '<text x="22" y="63" fill="'+color+'" font-size="32" font-weight="700">'+m.asset+'</text><text x="24" y="86" fill="white" font-size="13">USD MARKETS</text></svg>'
}
let feed={}
const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
function drawPrices(){
  for(const asset of ['BTC','ETH','SOL']){
    const quote=feed[asset]
    const age=quote?Math.max(0,Math.floor((Date.now()-quote.time)/1000)):Infinity
    const el=$('quote'+asset)
    el.classList.toggle('fresh',age<=15)
    el.textContent=asset+' '+(age<=15?usd.format(quote.price)+'  '+age+'s ago':quote?'Stale':'Unavailable')
    el.title=quote?'Last Coinbase trade '+new Date(quote.time).toLocaleString():'No current Coinbase trade'
  }
  refreshMetrics()
}
setInterval(drawPrices,1000)
function historyPoints(m){
  const duration={'1H':3600000,'6H':21600000,'1D':86400000,'1W':604800000}[historyRange]
  return duration?m.trades.filter(t=>t.time>=Date.now()-duration):m.trades
}
function quote(y){
  const m=market()
  const raw=Number((buy===y?m.asks:m.bids)[0]?.[0])
  return raw?(y?raw:100-raw):undefined
}
function capacity(){
  return buy?Math.floor(state.cash/(+$('price').value||100)):(state.available[selected+'-'+Number(yes)]||0)
}
function ticket(reset){
  if(!state||!market()||tab||browsing)return
  const m=market()
  $('ticket').hidden=locked(m)
  for(const [id,active] of Object.entries({buy,sell:!buy,yes,no:!yes})) $(id).setAttribute('aria-pressed',active)
  for(const y of [true,false]){
    const p=quote(y)
    $(y?'yes':'no').textContent=label(y)+'  '+(p?p+'¢':'—')
  }
  if(reset)$('price').value=quote(yes)==null&&last(m)==null?'':quote(yes)??(yes?(last(m)??50):100-(last(m)??50))
  const q=+$('qty').value,p=+$('price').value
  reviewTicket(m,q,p)
}
const cancel=o=>line((o.buy?'Buy ':'Sell ')+label(o.yes)+' · '+o.left+' @ '+o.p+'¢','<button class="link" data-cancel="'+o.id+'">Cancel</button>')
function render(reset=false){
  const m=market()
  $('balance').textContent=money(state.cash)
  $('desk').hidden=tab||browsing
  $('home').hidden=tab||!browsing
  $('back').hidden=browsing
  $('back').textContent='\u2039 '+(!browsing&&!tab&&fromPortfolio?'Portfolio':!browsing&&!tab&&assetFilter?assetName[assetFilter]+' markets':'All markets')
  $('account').hidden=!tab
  $('portfolio').classList.toggle('active',tab===true)
  $('reputation').classList.toggle('active',tab==='reputation')
  $('markets').classList.toggle('active',!tab)
  $('categories').hidden=!browsing
  if(tab){$('detail').replaceChildren();return tab==='reputation'?reputationPage():dashboard()}
  $('account').replaceChildren()
  if(browsing)return directory()
  if(!m)return
  $('detail').innerHTML='<small>'+(m.asset?coinLogo(m):'')+m.category+' &nbsp; / &nbsp; '+(statusOf(m))+'</small><h2>'+safe(m.title)+'</h2><div class="stat">'+chance(m)+' <small>YES</small></div>'+
    (!locked(m)?'<div class="snapshot"><b data-spot="'+m.asset+'" data-strike="'+m.strike+'"></b><span>Closes in <b data-clock="'+m.closesAt+'"></b></span></div>':'')+
    (m.asset?'<p>Coinbase '+m.asset+'-USD &middot; YES if the last trade in the minute ending at the stated UTC time is strictly above the strike. A tie pays NO.</p>'+
      (closed(m)?line('Settlement price','$'+m.close)+'<a href="'+safe(m.source)+'" target="_blank" rel="noopener">View Coinbase candle</a>':
        m.pending?'<p>Trading stopped. Reserved funds and shares released. Waiting for the exact closing candle.</p>':''):'')+
    graph(m.trades)+line(historyPoints(m).length+' fills · YES price',m.volume.toLocaleString()+' shares traded overall')+
    (m.canResolve&&!closed(m)?'<button id="resolve">Resolve market</button>':'')
  $('detail').insertAdjacentHTML('afterbegin','<button id="watch">'+(watched().has(m.m)?'★ Watching':'☆ Watch')+'</button>')
  drawPrices()
  bindGraph()
  $('book').innerHTML=orderDepth(m)
  $('holdings').innerHTML='<h3>Your position</h3>'+line('YES',holding(m,true))+line('NO',holding(m,false))+'<hr><h3>Open orders</h3>'+(state.mine.filter(o=>o.m===selected).map(cancel).join('')||'<small>No open orders</small>')
  ticket(reset)
}
async function sync(payload){
  if(busy||(!payload&&poll))return
  if(payload&&!online)return notify('Reconnect to submit changes.')
  const controller=new AbortController()
  if(payload){
    poll?.abort()
    busy=true
    ticket(false)
  }else poll=controller
  const timeout=setTimeout(()=>controller.abort('timeout'),payload?15000:4500)
  try{
    const response=await fetch('/api',{signal:controller.signal,...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,trader:state.trader,version:state.version,request:crypto.randomUUID()})}:{})})
    if(response.status===401&&location.pathname==='/trade'){location.replace('/');return}
    const data=await response.json()
    if(state?.shared&&data.shared&&state.trader!==data.trader){location.reload();return}
    if(controller.signal.aborted)return
    if(data.error&&response.status<500){
      $('receipt').hidden=false
      $('receipt').className='error'
      $('receipt').textContent=data.error
      notify(data.error)
      return
    }
    if(!response.ok||!data.markets)throw Error('Exchange unavailable')
    if(!data.shared&&data.markets.length&&!data.markets[0].asset){
      online=false
      $('connection').textContent='Previous demo. Open Start BoilerMarket.cmd to launch the crypto exchange.'
      return
    }
    feed=data.quotes||{}
    $('settlement').textContent=data.settlementStatus||'Reopen Start BoilerMarket.cmd for live quotes'
    drawPrices()
    const recovered=!online
    online=true
    $('connection').className=''
    $('connection').textContent=data.shared?'● Connected · Shared exchange · Trader '+data.trader:'● Connected · Local exchange'
    const initial=!state
    if(!initial&&!recovered&&!payload&&state.version===data.version&&state.scoringUnavailable===data.scoringUnavailable&&data.markets.every((m,i)=>m.pending===state.markets[i]?.pending))return
    state=data
    if(payload?.op==='create'){selected=data.markets.length;assetFilter=market().asset;category='All';fromPortfolio=false;tab=false;browsing=false;buy=yes=true;$('search').value=''}
    render(initial||payload?.op==='create')
    if(data.message){
      $('receipt').hidden=false
      $('receipt').className=''
      $('receipt').textContent=(payload.op==='order'?
        (payload.buy?'Buy ':'Sell ')+label(payload.yes)+' at '+payload.p+'¢ limit · ':'')+data.message+' · '+marketName(payload)
      notify(data.message)
    }
  }catch(e){
    if(controller.signal.aborted&&controller.signal.reason!=='timeout')return
    online=false
    $('settlement').textContent='Settlement status unavailable'
    $('connection').className='offline'
    $('connection').innerHTML=location.pathname==='/trade'?'Connection lost. Retrying automatically. <button id="retry">Retry</button>':'Disconnected. Retrying automatically. If the server stopped, reopen Start BoilerMarket.cmd. <button id="retry">Retry</button>'
    if(payload){
      $('receipt').hidden=false
      $('receipt').className='error'
      $('receipt').textContent='Submission unconfirmed. Check your portfolio after reconnecting before trying again.'
    }
  }finally{
    clearTimeout(timeout)
    if(payload)busy=false
    else if(poll===controller)poll=undefined
    if(state&&!tab&&!browsing)ticket(false)
    $('create').disabled=!online||busy
  }
}
function marketName(payload){return state.markets[(payload.m??selected)-1].title}
$('search').oninput=()=>{if(state){assetFilter='';category='All';tab=false;browsing=true;render()}}
$('price').oninput=$('qty').oninput=()=>ticket(false)
$('trade').onsubmit=e=>{
  e.preventDefault()
  if(!state||busy||tab||browsing)return
  const p=+$('price').value,q=+$('qty').value
  if($('submit').disabled||Date.now()>=market().closesAt||!window.confirm(market().title+'\n'+(buy?'Buy ':'Sell ')+q+' '+label(yes)+' at '+p+' cents limit. '+$('tif').selectedOptions[0].text+'\n'+(buy?'Maximum cost ':'Minimum proceeds if fully filled ')+money(p*q)+' in play cash.'))return
  sync({op:'order',m:selected,buy,yes,p,q,ioc:$('tif').value==='ioc'})
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(b?.id==='retry')return sync()
  if(!b||!state)return
  const d=b.dataset
  if(b.id==='reputation'||d.reputation){
    tab='reputation';browsing=false
    $('receipt').hidden=true
    render();window.scrollTo(0,0)
    return
  }
  if(d.section!==undefined){section=+d.section;dashboard();return}
  if(d.range){if(tab)accountRange=d.range;else historyRange=d.range;render();return}
  if(b.id==='watch'){
    const saved=watched()
    if(saved.has(selected))saved.delete(selected)
    else saved.add(selected)
    try{localStorage.setItem(watchKey(),JSON.stringify([...saved]));render()}
    catch{notify('Allow browser storage to save markets.')}
    return
  }
  if(d.market||d.asset||d.cat||d.account||['markets','portfolio','back','brand','overview'].includes(b.id)){
    if(d.market){
      fromPortfolio=tab
      selected=+d.market
      buy=yes=true
      historyRange='All'
      browsing=tab=false
    }else if(d.account||b.id==='portfolio'||(b.id==='back'&&!tab&&!browsing&&fromPortfolio)){
      tab=true;browsing=false
    }else{
      const returning=b.id==='back'&&!browsing&&!tab
      browsing=true;tab=false
      if(!returning){
        assetFilter=d.asset||(d.cat?assetFilter:'')
        category=d.cat||'All'
        if(!d.cat)$('search').value=''
      }
    }
    $('receipt').hidden=true
    render(true)
    window.scrollTo(0,0)
  }else if(['buy','sell','yes','no'].includes(b.id)){
    if(['buy','sell'].includes(b.id))buy=b.id==='buy'
    else yes=b.id==='yes'
    ticket(true)
  }else if(d.level){
    buy=(d.side==='asks')===yes
    $('price').value=yes?+d.level:100-d.level
    ticket(false)
  }else if(d.add||b.id==='max'){
    $('qty').value=Math.min(1000,d.add?+$('qty').value+Number(d.add):capacity())
    ticket(false)
  }else if(d.cancel){
    const o=state.mine.find(o=>o.id===+d.cancel)
    if(o)sync({op:'cancel',id:o.id,m:o.m})
  }else if(b.id==='dismiss') $('dialog').close()
  else if(['create','resolve'].includes(b.id)){
    action=b.id
    $('dialogTitle').textContent=action==='create'?'Create market':'Resolve market'
    const defaultTime=new Date(Math.ceil((Date.now()+3600000)/60000)*60000).toISOString().slice(0,16)
    $('fields').innerHTML=action==='create'?
      '<label>Asset<select id="asset"><option>BTC</option><option>ETH</option><option>SOL</option></select></label>'+
      '<label>Close above (USD)<input type="number" id="strike" min="1" max="10000000" step="1" required></label>'+
      '<label>Trading cutoff (UTC)<input id="cutoff" type="datetime-local" required value="'+defaultTime+'"></label>'+
      '<p>Coinbase one-minute close at cutoff. A tie pays NO. Missing data delays settlement.</p>':
      '<p>'+safe(market().title)+'</p><p>This closes all orders and pays $1 per winning share. This is permanent.</p><select id="result" required><option value="">Choose winner</option><option>YES</option><option>NO</option></select>'
    $('confirm').textContent=action==='create'?'Create':'Settle'
    if(action==='create'&&assetFilter)$('asset').value=assetFilter
    $('dialog').showModal()
  }
})
$('modal').onsubmit=e=>{
  e.preventDefault()
  if(busy)return
  $('dialog').close()
  sync(action==='create'?{op:action,asset:$('asset').value,strike:+$('strike').value,closesAt:Date.parse($('cutoff').value+'Z')}:{op:action,m:selected,yes:$('result').value==='YES'})
}



function expiry(m){
  return new Date(m.closesAt).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
}
const signed=n=>(n<0?'-':'+')+money(Math.abs(n))
const depth=m=>[...m.bids,...m.asks].reduce((a,[,q])=>a+q,0)
const assetName={BTC:'Bitcoin',ETH:'Ethereum',SOL:'Solana'}
function refreshMetrics(){
  if(state&&!tab&&!browsing&&Date.now()>=market()?.closesAt)$('submit').disabled=true
  for(const el of document.querySelectorAll('[data-clock]')){
    const seconds=Math.max(0,Math.ceil((+el.dataset.clock-Date.now())/1000))
    const clock=[Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60].map(n=>String(n).padStart(2,'0')).join(':')
    el.textContent=seconds?(seconds>=86400?Math.floor(seconds/86400)+'d ':'')+clock:'Closed'
  }
  for(const el of document.querySelectorAll('[data-spot]')){
    const q=feed[el.dataset.spot]
    const diff=q?.price-Number(el.dataset.strike)
    el.textContent=q&&Date.now()-q.time<16000?usd.format(q.price)+(el.dataset.strike?'  /  '+usd.format(Math.abs(diff))+(diff<0?' below':diff>0?' above':' at')+' target':''):'Price unavailable'
  }
}
function assetCard(asset,markets){
  const open=markets.filter(m=>m.asset===asset&&!locked(m)).sort((a,b)=>a.closesAt-b.closesAt)
  const volume=open.reduce((sum,m)=>sum+m.volume,0)
  return '<button class="feature" data-asset="'+asset+'" aria-label="View '+assetName[asset]+' markets">'+art({asset})+
    '<span class="body"><strong>'+assetName[asset]+'</strong><span class="spot" data-spot="'+asset+'"></span>'+
    '<span class="asset-stats">'+line('Open markets',open.length)+line('Volume',volume.toLocaleString()+' shares')+line('Book size',open.reduce((n,m)=>n+depth(m),0).toLocaleString()+' shares')+
    line('Next close',open.length?'<span data-clock="'+open[0].closesAt+'"></span>':'&mdash;')+'</span>'+
    '<span class="explore">View markets <span aria-hidden="true">&rarr;</span></span></span></button>'
}
function directory(){
  const saved=watched(),query=$('search').value.trim().toLowerCase()
  const filters=['All','Hourly','Daily','Weekly','Custom','Watchlist','Closed']
  const options=['Closing soon','Most traded','Deepest book','Newest']
  // Old local journals start with six synthetic demo books. Keep their
  // positions accessible from Portfolio without promoting them in discovery.
  const legacy=m=>!state.shared&&m.m<=6&&!m.series&&m.trades.length>=48&&m.trades[0].time===m.time
  const all=state.markets.filter(m=>m.asset&&!m.archived&&!legacy(m))
  const visible=all.filter(m=>(!assetFilter||assetFilter===m.asset)&&(category==='Closed'?locked(m):category==='Watchlist'?saved.has(m.m):!locked(m)&&(category==='All'||(m.series||'Custom')===category))
    &&(m.title+' '+assetName[m.asset]).toLowerCase().includes(query))
  visible.sort([(a,b)=>a.closesAt-b.closesAt,(a,b)=>b.volume-a.volume,(a,b)=>depth(b)-depth(a),(a,b)=>b.time-a.time][sortIndex])
  const home=!assetFilter&&category==='All'&&!query
  const coins=Object.keys(assetName)
  $('categories').innerHTML='<button id="overview" class="'+(home?'active':'')+'">Overview</button>'+
    coins.map(asset=>'<button data-asset="'+asset+'" class="'+(assetFilter===asset?'active':'')+'">'+assetName[asset]+'</button>').join('')+
    (!assetFilter?'<button data-cat="Watchlist" class="'+(category==='Watchlist'?'active':'')+'">Watchlist</button>':'')
  $('filters').hidden=home
  $('filters').innerHTML=home?'':filters.map(c=>'<button data-cat="'+c+'" aria-pressed="'+(category===c)+'">'+c+'</button>').join('')
  $('heading').textContent=home?'Crypto markets':assetFilter?assetName[assetFilter]+' markets':query?'Search results':category
  if(home){
    $('list').innerHTML='<div class="cards">'+coins.map(asset=>assetCard(asset,all)).join('')+'</div>'
  }else{
    $('heading').insertAdjacentHTML('beforeend','<select id="sorting" aria-label="Sort contracts">'+options.map((o,i)=>'<option '+(i===sortIndex?'selected':'')+'>'+o+'</option>').join('')+'</select>')
    $('sorting').onchange=e=>{sortIndex=e.target.selectedIndex;directory()}
    $('list').innerHTML=coins.map(asset=>{
      const rows=visible.filter(m=>m.asset===asset)
      if(!rows.length)return ''
      return '<article class="group"><h3>'+coinLogo({asset})+assetName[asset]+' <small>'+asset+' / USD</small><span data-spot="'+asset+'"></span></h3>'+
        '<div class="contract columns"><span>Target &amp; expiry</span><span>Closes in</span><span>Volume</span><span>Book size</span><span>Last YES</span><span>Last NO</span></div>'+
        rows.map(m=>'<button class="contract" data-market="'+m.m+'"><span>Above '+usd.format(m.strike)+'<small>'+(m.series||'Custom')+' &middot; '+expiry(m)+'</small></span>'+
          (locked(m)?'<span>'+statusOf(m)+'</span>':'<span data-clock="'+m.closesAt+'"></span>')+
          '<span>'+m.volume.toLocaleString()+'</span><span>'+depth(m).toLocaleString()+'</span>'+
          [true,false].map(y=>'<b class="'+(y?'gain':'loss')+'">'+(m.trades.length?(y?m.trades.at(-1).p:100-m.trades.at(-1).p)+'&cent;':'&mdash;')+'</b>').join('')+'</button>').join('')+'</article>'
    }).join('')||'<article>No contracts match this view.</article>'
  }
  const t=portfolioTotals()
  $('rail').innerHTML='<button class="summary" data-account="1"><small>PLAY PORTFOLIO &nearr;</small><strong>'+money(t.total)+'</strong>'+signed(t.change)+' all time'+line('Buying power',money(state.cash))+line('Reserved',money(t.reserved))+'</button>'+
    '<article><h3>Market activity</h3>'+line('Open contracts',all.filter(m=>!locked(m)).length)+line('Your open orders',state.mine.length)+line('Watchlist',all.filter(m=>saved.has(m.m)).length)+
    '<hr><small>Volume counts traded shares. Book size counts open shares on both sides.</small>'+'</article>'
  refreshMetrics()
}
function orderDepth(m){
  const high=Math.max(1,...[...m.asks,...m.bids].map(x=>x[1]))
  const side=k=>m[k].map(([p,q])=>'<button data-level="'+p+'" data-side="'+k+'" class="depth '+k+'" style="--size:'+100*q/high+'%"><b>'+p+'&cent;</b><span>'+q+'</span><span>'+money(p*q)+'</span></button>')
  const asks=side('asks').reverse(),bids=side('bids')
  return '<h3>YES order book</h3><div class="depth columns"><span>Price</span><span>Shares</span><span>Total</span></div>'+
    (asks.join('')||'<p>No asks</p>')+line('Spread',asks.length&&bids.length?(m.asks[0][0]-m.bids[0][0])+'&cent;':'&mdash;')+(bids.join('')||'<p>No bids</p>')
}
function reviewTicket(m,q,p){
  const valid=Number.isInteger(q)&&q>0&&q<=1000&&Number.isInteger(p)&&p>0&&p<100
  const enough=q<=capacity()
  const crossing=buy?quote(yes)<=p:quote(yes)>=p
  const ownCross=state.mine.some(o=>{
    if(o.m!==m.m||(yes===buy)===(o.yes===o.buy))return false
    const limit=o.yes===yes?o.p:100-o.p
    return buy?limit<=p:limit>=p
  })
  const ioc=$('tif').value==='ioc'
  const issue=$('price').value===''?'Choose the most you will pay to buy or the least you will accept to sell.':!valid?'Enter a limit from 1 to 99 cents and 1 to 1,000 whole shares.':!enough?(buy?'Insufficient buying power.':'Not enough available shares.'):''
  $('estimate').innerHTML=issue?'<p class="'+($('price').value===''?'hint':'loss')+'">'+issue+'</p>':
    (buy?line('Maximum cost',money(q*p))+line('Winning payout',money(q*100))+line('Profit if correct',signed(q*(100-p)))+line('Maximum loss',money(q*p))+line('Return if correct',((100-p)*100/p).toFixed(1)+'%'):line('Minimum proceeds',money(q*p))+line('Available shares',capacity()))+
    '<small>Assumes a full fill at your limit. '+(ownCross?'Your own order is in range. Self-trades are prevented. ':crossing?'May fill immediately. ':'No crossing quote. ')+(ioc?'Unfilled shares expire.':'Unfilled shares rest on the book.')+'</small>'
  $('submit').disabled=!!issue||!online||busy||locked(m)||Date.now()>=m.closesAt
  $('submit').textContent=busy?'Submitting...':'Review '+(buy?'buy ':'sell ')+label(yes)
}


function portfolioHistory(){
  // Reprice existing inventory on each public fill. Account fills change inventory
  // at that same price, so only previously held shares contribute to the move.
  const lots=new Map(),events=[],series=[]
  let value=100000,realized=0
  const id=(m,y)=>m+'-'+Number(y)
  const touched=new Set(state.fills.map(f=>f.m))
  for(const m of state.markets)if(touched.has(m.m))for(const t of m.trades)events.push({...t,kind:0})
  for(const f of state.fills)events.push({...f,kind:1})
  for(const p of state.payouts)events.push({...p,kind:2})
  events.sort((a,b)=>a.time-b.time||(a.taker??Infinity)-(b.taker??Infinity)||a.n-b.n||a.kind-b.kind)
  let started=false
  for(const e of events){
    if(!e.kind){
      for(const side of [true,false]){
        const l=lots.get(id(e.m,side)),mark=side?e.p:100-e.p
        if(l){value+=l.q*(mark-l.mark);l.mark=mark}
      }
    }else{
      const key=id(e.m,e.yes)
      const l=lots.get(key)||{q:0,cost:0,mark:e.price,m:e.m,yes:e.yes}
      if(e.kind===2){
        realized+=e.amount-l.cost
        value+=e.amount-l.mark*l.q
        lots.delete(key)
      }else if(e.buy){
        l.cost+=e.q*e.price;l.q+=e.q;lots.set(key,l)
      }else{
        const basis=l.cost*e.q/l.q
        realized+=e.q*e.price-basis
        l.q-=e.q;l.cost-=basis
        if(!l.q)lots.delete(key)
      }
      started=true
    }
    if(started){
      if(series.at(-1)?.time===e.time)series.pop()
      series.push({time:e.time,p:value})
    }
  }
  return {series,realized,lots:[...lots.values()]}
}
function graph(data,account=false){
  const range=account?accountRange:historyRange
  const now=Date.now(),span={'1H':36e5,'6H':216e5,'1D':864e5,'1W':6048e5,'1M':2592e6}[range]
  const begin=span?now-span:data[0]?.time
  const points=data.filter(t=>t.time>=begin)
  if(account&&span){
    const previous=data.findLast(t=>t.time<begin)
    if(previous)points.unshift({time:begin,p:previous.p})
  }
  const tabs='<div class="ranges">'+(account?['1D','1W','1M','All']:['1H','6H','1D','1W','All']).map(r=>'<button data-range="'+r+'" aria-pressed="'+(r===range)+'">'+r+'</button>').join('')+'<output id="readout"></output></div>'
  if(!points.length)return tabs+'<div class="blank">'+(account?'Your value history starts with your first fill.':data.length?'No trades in this period.':'No trades yet. Be the first to trade.')+'</div>'
  const min=account?points.reduce((v,t)=>Math.min(v,t.p),Infinity)-1:0
  const max=account?points.reduce((v,t)=>Math.max(v,t.p),-Infinity)+1:100
  const x=t=>10+580*(t.time-begin)/Math.max(1,now-begin),y=p=>185-165*(p-min)/(max-min)
  const path=points.map((t,i)=>(i?'L':'M')+x(t)+' '+y(t.p)).join(' ')+(account?'H590':'')
  const end=points.at(-1),format=p=>account?money(p):p+'%'
  graphHover={points,format,x,y}
  return tabs+'<svg id="curve" viewBox="0 0 680 215" role="img" aria-label="'+(account?'Portfolio value':'YES probability')+'"><defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="#24d29f" stop-opacity=".24"/><stop offset="1" stop-color="#24d29f" stop-opacity="0"/></linearGradient></defs>'+
    [min,(min+max)/2,max].map(v=>'<path d="M10 '+y(v)+'H590" stroke="#373b42" stroke-dasharray="5 5"/><text x="598" y="'+(y(v)+4)+'">'+format(v)+'</text>').join('')+
    '<path d="'+path+'V185H'+x(points[0])+'Z" fill="url(#wash)"/><path d="'+path+'" stroke="#24d29f" fill="none" stroke-width="2.6"/><circle id="marker" cx="'+(account?590:x(end))+'" cy="'+y(end.p)+'" r="5" fill="#24d29f"/><text x="10" y="208">'+new Date(begin).toLocaleString()+'</text><text x="590" y="208" text-anchor="end">Now</text></svg>'
}
function bindGraph(){
  const svg=$('curve')
  if(!svg)return
  const {points,x,format}=graphHover
  const marker=$('marker'),start=marker.getAttribute('cx'),top=marker.getAttribute('cy')
  svg.onpointermove=e=>{
    const cursor=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse()).x
    const t=points.findLast(t=>x(t)<=cursor)||points[0]
    $('readout').textContent=format(t.p)+' / '+new Date(t.time).toLocaleString()
    marker.setAttribute('cx',x(t));marker.setAttribute('cy',graphHover.y(t.p))
  }
  svg.onpointerleave=()=>{marker.setAttribute('cx',start);marker.setAttribute('cy',top);$('readout').textContent=''}
}
function dashboard(){
  const t=portfolioTotals(),{lots,series,realized}=portfolioHistory()
  const link=i=>'<button class="link" data-market="'+i+'">'+safe(state.markets[i-1].title)+'</button>'
  const stamp=o=>'<small>'+new Date(o.time).toLocaleString()+'</small>'
  const groups=[
    ['Positions',lots.map(l=>'<div class="lot">'+link(l.m)+line(l.q+' '+label(l.yes)+' at '+(l.cost/l.q).toFixed(2)+'&cent; avg',money(l.q*l.mark)+' value')+line('Cost '+money(l.cost)+' / Mark '+l.mark+'&cent;',signed(l.q*l.mark-l.cost))+'</div>')],
    ['Orders',state.mine.map(o=>link(o.m)+cancel(o))],
    ['Fills',[...state.fills].reverse().map(o=>link(o.m)+line((o.buy?'Bought ':'Sold ')+o.q+' '+label(o.yes)+' @ '+o.price+'&cent;',money(o.q*o.price))+stamp(o))],
    ['Settlements',[...state.payouts].reverse().map(o=>link(o.m)+line(o.q+' '+label(o.yes),money(o.amount)+' paid')+stamp(o))]
  ]
  const span={'1D':864e5,'1W':6048e5,'1M':2592e6}[accountRange]
  const baseline=span?(series.findLast(t=>t.time<=Date.now()-span)?.p??100000):100000
  const change=t.total-baseline
  const period=accountRange==='All'?'all time':'past '+accountRange.toLowerCase()
  $('account').innerHTML='<div><small>PLAY PORTFOLIO</small><h1>'+money(t.total)+'</h1><strong class="'+(change<0?'loss':'gain')+'">'+signed(change)+(baseline?' ('+(change*100/baseline).toFixed(2)+'%)':'')+' '+period+'</strong>'+
    graph(series,true)+'<div class="ranges">'+groups.map(([k,items],i)=>'<button data-section="'+i+'" aria-pressed="'+(i===section)+'">'+k+' ('+items.length+')</button>').join('')+'</div><article>'+(groups[section][1].join('<hr>')||'No '+groups[section][0].toLowerCase()+' yet.')+'</article></div>'+
    '<aside><article><h3>Buying power</h3>'+line('Available',money(state.cash))+line('Reserved',money(t.reserved))+line('Positions',money(t.value))+'<hr>'+line('Realized P&amp;L',signed(realized))+line('Unrealized P&amp;L',signed(t.change-realized))+'<small>Average cost basis. Open shares use the most recent trade, which can differ from the price available now.</small></article>'+
    '<article><h3>Allocation</h3>'+['BTC','ETH','SOL'].map(asset=>{
      const v=lots.filter(l=>state.markets[l.m-1].asset===asset).reduce((s,l)=>s+l.q*l.mark,0)
      return line(coinLogo({asset})+asset,money(v))+'<meter min="0" max="'+(t.total||1)+'" value="'+v+'"></meter>'
    }).join('')+line('Cash incl. reserves',money(state.cash+t.reserved))+'</article><button class="summary" data-reputation="1"><small>REPUTATION &nearr;</small>'+scoreSummary()+'</button></aside>'
  bindGraph()
}

sync()
setInterval(()=>{if(!document.hidden)sync()},3000)

function scoreSummary(){
  if(state.scoringUnavailable)return '<span>Score unavailable. Retrying automatically.</span>'
  const r=state.reputation
  const minimum=state.minimumMarkets||15
  const count=r?.resolved_markets||0
  return '<strong>'+(r?r.score.toFixed(2):'&mdash;')+' <small>/ 100</small></strong>'+
    '<span>'+(state.rank?'Rank #'+state.rank+' &middot; '+count+' resolved markets':count+' / '+minimum+' resolved markets')+'</span>'+
    '<meter min="0" max="'+minimum+'" value="'+Math.min(count,minimum)+'" aria-label="Leaderboard progress"></meter>'
}

function reputationPage(){
  const r=state.reputation
  const minimum=state.minimumMarkets||15
  const percent=n=>(n*100).toFixed(1)+'%'
  const edge=n=>(n>0?'+':'')+n.toFixed(2)+'&cent;'
  const leaders=state.minimumMarkets?state.leaderboard:[]
  const components=[
    ['Performance',60,r?.performance_score,'Average gain or loss per share. Breaking even scores 50.'],
    ['Consistency',25,r?.consistency_score,'Percentage of closed shares sold or settled above cost.'],
    ['Experience',15,r?.confidence_score,'Closed share volume with diminishing returns.']
  ]
  const guide=state.scoringUnavailable?'Trading history is preserved while scoring is unavailable.':
    !state.minimumMarkets?'Reopen Start BoilerMarket.cmd to load the updated ranking rules.':
    !r?'Your first sale or settlement starts your score. Unfilled orders and open positions earn no points.':
    state.rank?'You qualify for the leaderboard.':'Your score is provisional until you reach '+minimum+' resolved markets.'
  const breakdown=components.map(([name,weight,points,help])=>
    '<div class="component">'+line(name+' &middot; '+weight+'%',points==null?'&mdash;':points.toFixed(1)+' / 100')+
    '<meter min="0" max="100" value="'+(points??0)+'" aria-label="'+name+'"></meter><small>'+help+'</small></div>').join('')
  const assets=Object.keys(assetName).map(asset=>{
    const a=r?.by_asset?.[asset]
    return '<div class="metric-row"><b>'+coinLogo({asset})+asset+'</b><span>'+(a?.resolved_markets??0)+'</span><span>'+(a?percent(a.win_rate):'&mdash;')+'</span><b>'+(a?a.score.toFixed(2):'&mdash;')+'</b></div>'
  }).join('')
  const recent=(r?.recent||[]).map(lot=>{
    const m=state.markets[lot.m-1]
    return '<div class="closure">'+line(safe(m.title),'<span class="'+(lot.edge<0?'loss':'gain')+'">'+edge(lot.edge)+'/share</span>')+
      '<small>'+new Date(lot.time).toLocaleString()+' &middot; '+(lot.reason==='SELL'?'Sold':'Settled')+' '+lot.quantity+' '+lot.side+'</small></div>'
  }).join('')
  const board=leaders.map((leader,i)=>'<div class="metric-row">'+
    '<b class="'+(leader.me?'gain':'')+'">#'+(i+1)+' '+(leader.me?'You':safe(leader.trader))+'</b><span>'+leader.resolved+'</span><span>'+percent(leader.winRate)+'</span><b>'+leader.score.toFixed(2)+'</b></div>').join('')
  const columns=title=>'<div class="metric-row columns"><span>'+title+'</span><span>Resolved</span><span>Win rate</span><span>Score</span></div>'
  $('account').innerHTML='<div class="rep"><h1>Reputation</h1><article class="summary">'+
    '<small>TRADING SCORE</small>'+scoreSummary()+'<p>'+guide+'</p>'+
    line('Weighted win rate',r?percent(r.win_rate):'&mdash;')+line('Average edge per share',r?edge(r.avg_edge_ticks):'&mdash;')+'</article>'+
    '<article><h3>By asset</h3>'+columns('Asset')+assets+'</article>'+
    '<article><h3>Recent sales and settlements</h3>'+(recent||'<small>No scored trades yet.</small>')+'</article>'+
    '<article><h3>'+(state.shared?'Shared':'Local')+' leaderboard</h3>'+
    (board?columns('Trader')+board:'<small>'+(state.scoringUnavailable||!state.minimumMarkets?'Rankings unavailable.':'No traders have qualified yet.')+'</small>')+
    '<p>Top 10 traders with fills in at least '+minimum+' distinct resolved markets. Each market counts once, including when you exit early.</p></article></div>'+
    '<aside class="rep"><article><h3>How you score</h3>'+breakdown+
    '<hr><p>Sales and settlements are weighted by shares and recency. A trade closed 30 days ago has half the weight of one closed today.</p>'+
    '<p>Scores measure trading results using average cost. No forecast or confidence input is needed.</p></article></aside>'
}
