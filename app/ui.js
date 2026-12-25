const $=id=>document.getElementById(id)
const money=n=>'$'+(n/100).toFixed(2)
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
let browsing=true,category='Trending'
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
const nameOf=m=>safe(m.asset?m.asset+' > $'+m.strike.toLocaleString('en-US'):m.title)
const locked=m=>closed(m)||m.pending||!m.asset
const statusOf=m=>closed(m)?'Resolved '+label(m.result):m.pending?'Awaiting Coinbase close':m.asset?'Open':'Archived'
const coinLogo=m=>'<svg class="coin-logo" aria-hidden="true" viewBox="0 0 100 100"><use href="#coin-'+m.asset+'"/></svg>'
function art(m){
  const color={BTC:'#ffab42',ETH:'#94afff',SOL:'#54ebbe'}[m.asset]
  return '<svg class="cover" viewBox="0 0 310 130" aria-hidden="true"><rect width="310" height="130" fill="'+color+'" opacity=".1"/>'+
    '<g fill="none" stroke="'+color+'" opacity=".23">'+Array.from({length:12},(_,i)=>'<circle cx="235" cy="65" r="'+(51+i*9)+'"/>').join('')+'</g>'+
    '<use href="#coin-'+m.asset+'" x="192" y="22" width="86" height="86"/>'+
    '<text x="22" y="63" fill="'+color+'" font-size="32" font-weight="700">'+m.asset+'</text><text x="24" y="86" fill="white" font-size="13">USD CLOSE</text></svg>'
}
function spark(m){
  const ps=m.trades.slice(-48).map(t=>t.p)
  if(ps.length<2)return '<span class="empty">Awaiting trades</span>'
  const lo=Math.min(...ps)-2,hi=Math.max(...ps)+2
  const y=p=>6+64*(hi-p)/(hi-lo)
  return '<svg class="spark" viewBox="0 0 240 78" aria-hidden="true">'+[hi,Math.round((lo+hi)/2),lo].map(p=>'<path stroke="#303439" stroke-dasharray="2 3" d="M0 '+y(p)+'h205"/><text x="212" y="'+(y(p)+4)+'">'+p+'%</text>').join('')+
    '<polyline stroke="#20d6a0" fill="none" stroke-width="2" points="'+ps.map((p,i)=>i*200/(ps.length-1)+','+y(p)).join(' ')+'"/><circle fill="#20d6a0" cx="200" cy="'+y(ps.at(-1))+'" r="3"/></svg>'
}
function delta(m){
  if(!m.trades.length)return ''
  const n=last(m)-m.trades.slice(-48)[0].p
  return '<em class="'+(n<0?'down':'')+'">'+(n<0?'▼ ':'▲ ')+Math.abs(n)+' pts</em>'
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
    if(state&&market()?.asset===asset&&$('reference')){
      $('reference').textContent=age<=15?usd.format(quote.price)+' vs '+usd.format(market().strike)+' target':'Price unavailable'
    }
  }
}
setInterval(drawPrices,1000)
function list(){
  const all=state.markets.filter(m=>m.asset&&!m.archived&&(!m.series||state.quotes)).sort((a,b)=>Number(locked(a))-Number(locked(b))||Number(!!b.series)-Number(!!a.series)||a.closesAt-b.closesAt)
  const query=$('search').value.trim().toLowerCase()
  const saved=watched()
  const filtered=all.filter(m=>(category==='Trending'||m.series===category||m.category===category||(category==='Watchlist'&&saved.has(m.m)))&&m.title.toLowerCase().includes(query))
  $('categories').innerHTML=['Trending','Watchlist','Hourly','Daily','Weekly',...new Set(all.map(m=>m.category))].map(c=>'<button data-cat="'+c+'" class="'+(category===c?'active':'')+'">'+c+'</button>').join('')
  $('ticker').innerHTML=all.filter(m=>!locked(m)).map(m=>'<button data-market="'+m.m+'">'+nameOf(m)+' &nbsp;'+chance(m)+' '+delta(m)+'</button>').join('')
  $('heading').textContent=query?'Search results':category==='Trending'?'Crypto markets':category
  const featured=filtered.filter(m=>!locked(m)).slice(0,3)
  const other=filtered.filter(m=>!featured.includes(m))
  const volume=m=>'<small>'+(m.series|| (!state.shared&&m.m<=6?'Demo':'Custom'))+' &middot; '+(saved.has(m.m)?'★ &nbsp;':'')+m.volume.toLocaleString()+' shares traded</small>'
  $('list').innerHTML='<div class="cards">'+featured.map(m=>'<button class="feature" data-market="'+m.m+'">'+art(m)+'<span class="body"><strong>'+safe(m.title)+'</strong><span class="legend">● <span>Yes</span> '+chance(m)+'</span>'+spark(m)+volume(m)+'</span></button>').join('')+'</div>'+
    (featured.length&&other.length?'<h2>More markets</h2>':'')+'<div class="more">'+other.map(m=>'<article><button class="title" data-market="'+m.m+'"><small>'+coinLogo(m)+m.category+'</small><strong>'+safe(m.title)+'</strong></button>'+
    (locked(m)?statusOf(m):'<div class="pair"><button data-market="'+m.m+'" data-pick="yes">Yes '+chance(m)+'</button><button data-market="'+m.m+'" data-pick="no">No '+(last(m)==null?'—':100-last(m)+'%')+'</button></div>')+volume(m)+'</article>').join('')+'</div>'+(!filtered.length?'<p>No markets found. Try a different category or search.</p>':'')
  if(category==='Watchlist'&&!saved.size)$('list').innerHTML='<p>Open a market and select ☆ Watch to save it here on this browser.</p>'
  $('rail').innerHTML='<button class="summary" data-account="1"><small>PLAY PORTFOLIO</small><strong>'+money(portfolioTotals().total)+'</strong><span>'+money(state.cash)+' available · '+state.mine.length+' open orders ›</span></button><h2>Most traded</h2>'+
    [...all].filter(m=>!locked(m)).sort((a,b)=>b.volume-a.volume).slice(0,4).map(m=>'<button class="mini" data-market="'+m.m+'"><span>'+coinLogo(m)+nameOf(m)+'</span><strong>'+chance(m)+' '+delta(m)+'</strong>'+spark(m)+'</button>').join('')
}
function historyPoints(m){
  const duration={'1H':3600000,'1D':86400000,'1W':604800000}[historyRange]
  return duration?m.trades.filter(t=>t.time>=Date.now()-duration):m.trades
}
function chart(m){
  const controls='<div class="ranges">'+['1H','1D','1W','All'].map(r=>'<button data-range="'+r+'" aria-pressed="'+(r===historyRange)+'">'+r+'</button>').join('')+'<output id="point"></output></div>'
  const points=historyPoints(m)
  if(!points.length)return controls+'<p>No trades during this period.</p>'
  if(points.length===1)return controls+'<p>One fill at '+points[0].p+'¢ · '+new Date(points[0].time).toLocaleString()+'</p>'
  const prices=points.map(t=>t.p),lo=Math.max(0,Math.min(...prices)-3),hi=Math.min(100,Math.max(...prices)+3)
  const path=prices.map((p,i)=>(i?'L':'M')+(i*480/(points.length-1))+' '+(155-145*(p-lo)/(hi-lo))).join(' ')
  return controls+'<svg id="plot" viewBox="0 0 530 180" role="img" aria-label="YES prices by execution, '+lo+' to '+hi+' percent"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#14a37b" stop-opacity=".22"/><stop offset="1" stop-color="#14a37b" stop-opacity="0"/></linearGradient></defs>'+
    [0,1,2].map(i=>'<path d="M0 '+(10+i*72.5)+'h480" stroke="#dedfdc" stroke-dasharray="4 4"/><text x="490" y="'+(15+i*72.5)+'">'+Math.round(hi-i*(hi-lo)/2)+'%</text>').join('')+
    '<path d="'+path+' L480 167 H0 Z" fill="url(#fade)"/><path d="'+path+'" fill="none" stroke="#098562" stroke-width="3" stroke-linejoin="round"/></svg>'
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
  if(!state||!market())return
  const m=market()
  $('ticket').hidden=locked(m)
  for(const [id,active] of Object.entries({buy,sell:!buy,yes,no:!yes})) $(id).setAttribute('aria-pressed',active)
  for(const y of [true,false]){
    const p=quote(y)
    $(y?'yes':'no').textContent=label(y)+'  '+(p?p+'¢':'—')
  }
  if(reset)$('price').value=quote(yes)??(yes?(last(m)??50):100-(last(m)??50))
  const q=+$('qty').value,p=+$('price').value
  $('estimate').innerHTML=line(buy?'Maximum cost':'Minimum if fully sold',money(q*p))+
    (buy?line('Payout if correct¹',money(q*100))+'<small>¹ If all shares fill and win.</small>':line('Available shares',capacity()))
  $('submit').textContent=(buy?'Buy ':'Sell ')+label(yes)+' · '+q+' shares'
  $('submit').disabled=busy||!online||locked(m)
  if(busy)$('submit').textContent='Submitting…'
  if(!online)$('submit').textContent='Waiting for connection'
}
const cancel=o=>line((o.buy?'Buy ':'Sell ')+label(o.yes)+' · '+o.left+' @ '+o.p+'¢','<button class="link" data-cancel="'+o.id+'">Cancel</button>')
function render(reset=false){
  const m=market()
  $('balance').textContent=money(state.cash)
  $('desk').hidden=tab||browsing
  $('home').hidden=tab||!browsing
  $('back').hidden=!tab&&browsing
  $('strip').hidden=tab||!browsing
  $('account').hidden=!tab
  $('heading').textContent=tab?'Portfolio':'Markets'
  $('portfolio').classList.toggle('active',tab)
  $('markets').classList.toggle('active',!tab)
  list()
  if(!m){
    $('list').innerHTML='<p>Waiting for fresh Coinbase prices. You can also create a binary market.</p>'
    $('account').innerHTML='<article>'+line('Available cash',money(state.cash))+'</article>'
    return
  }
  $('detail').innerHTML='<small>'+(m.asset?coinLogo(m):'')+m.category+' &nbsp; / &nbsp; '+(statusOf(m))+'</small><h2>'+safe(m.title)+'</h2><div class="stat">'+chance(m)+' <small>YES</small></div>'+
    (m.asset&&!locked(m)?'<div class="line"><span>'+m.asset+' USD</span><b id="reference"></b></div>':'')+
    (m.asset?'<p>Coinbase '+m.asset+'-USD &middot; YES if the last trade in the minute ending at the stated UTC time is strictly above the strike. A tie pays NO.</p>'+
      (closed(m)?line('Settlement price','$'+m.close)+'<a href="'+safe(m.source)+'" target="_blank" rel="noopener">View Coinbase candle</a>':
        m.pending?'<p>Trading stopped. Reserved funds and shares released. Waiting for the exact closing candle.</p>':''):'')+
    chart(m)+line(historyPoints(m).length+' fills · YES price',m.volume.toLocaleString()+' shares traded overall')+
    (m.canResolve&&!closed(m)?'<button id="resolve">Resolve market</button>':'')
  $('detail').insertAdjacentHTML('afterbegin','<button id="watch">'+(watched().has(m.m)?'★ Watching':'☆ Watch')+'</button>')
  drawPrices()
  const plot=$('plot')
  if(plot){
    const points=historyPoints(m)
    plot.onpointermove=e=>{
      const bounds=plot.getBoundingClientRect()
      const ratio=Math.max(0,Math.min(1,(e.clientX-bounds.left)*530/(bounds.width*480)))
      const t=points[Math.round(ratio*(points.length-1))]
      $('point').textContent=t.p+'¢ · '+t.q+' shares · '+new Date(t.time).toLocaleString()
    }
    plot.onpointerleave=()=>$('point').textContent=''
  }
  $('book').innerHTML='<h3>Order book · YES</h3><div class="pair">'+['bids','asks'].map(k=>'<div><small>'+k+' / shares</small>'+
    (m[k].slice(0,5).map(([p,q])=>'<button class="level '+k+'" data-level="'+p+'" data-side="'+k+'"><b>'+p+'¢</b>'+q+'</button>').join('')||'<p>Empty</p>')+'</div>').join('')+'</div>'
  $('holdings').innerHTML='<h3>Your position</h3>'+line('YES',holding(m,true))+line('NO',holding(m,false))+'<hr><h3>Open orders</h3>'+(state.mine.filter(o=>o.m===selected).map(cancel).join('')||'<small>No open orders</small>')
  ticket(reset)
  const title=i=>'<button class="link" data-market="'+i+'">'+safe(state.markets[i-1].title)+'</button>'
  const positions=state.markets.filter(x=>holding(x,true)||holding(x,false))
  const settled=state.markets.filter(x=>closed(x)&&state.fills.some(f=>f.m===x.m))
  const profit=settled.map(x=>state.fills.filter(f=>f.m===x.m).reduce((sum,f)=>sum+(f.buy?-1:1)*f.q*f.price,0)
    +state.payouts.filter(o=>o.m===x.m).reduce((sum,o)=>sum+o.amount,0))
  const totals=portfolioTotals()
  $('account').innerHTML='<article>'+line('Portfolio value',money(totals.total))+
    line('Total P&L',(totals.change<0?'−':'+')+money(Math.abs(totals.change)))+
    line('Open positions at last trade',money(totals.value))+
    line('Available cash',money(state.cash))+line('Reserved for orders',money(totals.reserved))+
    line('Profitable settled markets',profit.filter(x=>x>0).length+' / '+profit.length)+
    line('Net on settled markets',money(profit.reduce((a,b)=>a+b,0)))+'</article>'+
    [['Positions',positions.map(x=>line(title(x.m),holding(x,true)+' YES · '+holding(x,false)+' NO'))],
     ['Open orders',state.mine.map(o=>title(o.m)+cancel(o))],
     ['Settlements',state.payouts.slice().reverse().map(o=>line(title(o.m),o.q+' '+label(o.yes)+' · '+money(o.amount)))],
     ['Trade history',state.fills.slice().reverse().map(o=>line(title(o.m),(o.buy?'Bought ':'Sold ')+o.q+' '+label(o.yes)+' @ '+o.price+'¢'))]]
    .map(([name,items])=>'<article><h3>'+name+'</h3>'+(items.join('')||'<small>Nothing here yet</small>')+'</article>').join('')
  if(state.leaderboard){
    const score=state.reputation
    $('account').insertAdjacentHTML('afterbegin','<article><h3>Reputation</h3>'+
      (score?line('Your score',score.score+' / 100')+line('Weighted win rate',(100*score.win_rate).toFixed(1)+'%')+line('Closed lots',score.n_closed_lots):
        '<p>Sell shares or settle a position to earn your first score.</p>')+
      '<hr><h3>Leaderboard</h3>'+state.leaderboard.map((r,i)=>line((i+1)+'. '+r.trader+(r.me?' (you)':''),r.score+' / 100')).join('')+
      '<small>Provisional scores use performance, consistency and confidence.</small></article>')
  }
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
    if(!initial&&!recovered&&!payload&&state.version===data.version&&data.markets.every((m,i)=>m.pending===state.markets[i]?.pending))return
    state=data
    if(payload?.op==='create'){selected=data.markets.length;tab=false;browsing=false;buy=yes=true;$('search').value=''}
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
    if(state)ticket(false)
    $('create').disabled=!online||busy
  }
}
function marketName(payload){return state.markets[(payload.m??selected)-1].title}
$('search').oninput=()=>{if(state){category='Trending';tab=false;browsing=true;render()}}
$('price').oninput=$('qty').oninput=()=>ticket(false)
$('trade').onsubmit=e=>{
  e.preventDefault()
  if(!state||busy)return
  sync({op:'order',m:selected,buy,yes,p:+$('price').value,q:+$('qty').value,ioc:$('tif').value==='ioc'})
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(b?.id==='retry')return sync()
  if(!b||!state)return
  const d=b.dataset
  if(d.range){historyRange=d.range;render();return}
  if(b.id==='watch'){
    const saved=watched()
    if(saved.has(selected))saved.delete(selected)
    else saved.add(selected)
    try{localStorage.setItem(watchKey(),JSON.stringify([...saved]));render()}
    catch{notify('Allow browser storage to save markets.')}
    return
  }
  if(d.market||d.cat||d.account||['markets','portfolio','back','brand'].includes(b.id)){
    tab=b.id==='portfolio'||!!d.account
    browsing=!d.market&&!tab
    if(browsing){category=d.cat||'Trending';$('search').value=''}
    if(d.market){selected=+d.market;buy=true;yes=d.pick!=='no';historyRange='All'}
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
    $('dialog').showModal()
  }
})
$('modal').onsubmit=e=>{
  e.preventDefault()
  if(busy)return
  $('dialog').close()
  sync(action==='create'?{op:action,asset:$('asset').value,strike:+$('strike').value,closesAt:Date.parse($('cutoff').value+'Z')}:{op:action,m:selected,yes:$('result').value==='YES'})
}
sync()
setInterval(()=>{if(!document.hidden)sync()},3000)
