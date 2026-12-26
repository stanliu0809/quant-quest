'use strict'
const $=id=>document.getElementById(id), native=!!document.documentElement.dataset.native
const escapeHtml=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const roles={Aero:{job:'Aero',sub:'Trend follower',text:'快線穿越慢線，Aero 跟上趨勢。'},Breach:{job:'Breach',sub:'Range breakout',text:'等待區間突破，抓準時機發射。'},Orbit:{job:'Orbit',sub:'Mean reversion',text:'設下魔法陣，等待價格回歸。'}}
const tfNames={'15':'15 分鐘','30':'30 分鐘','60':'60 分鐘','90':'90 分鐘','120':'120 分鐘','135':'135 分鐘','240':'240 分鐘',D:'D 每日','2D':'2D 每兩日','3D':'3D 每三日',W:'W 每週'}
const fileBank=new Map(), builtinMaps=new Map(), builtinCache=new Map()
let catalogReady=false,catalogError='',furthest=0
let scene='cover',role=null,market='0050',stop=2,atr=14,bbDays=20,bbWidth=2,tf='D',end='2026-12-01',result=null,worker=null,busy=false,token=0,lastError=''
const OWN='自備地圖',FIRST_MAPS=['0050','0056','00713']
const fileMeta=new Map()
let regions=[],region='台灣市場',reward='',homeScene='role'
function mapName(m=market){return builtinMaps.get(m)?.name||(fileMeta.get(m)?.us?'自備美股地圖':'自備台股地圖')}
function regionOf(m=market){return builtinMaps.get(m)?.category||OWN}
/* 0050 長期持有在兩區的成績，算法和引擎的 seg_metrics 相同。這段期間沒有資料時回傳 null。 */
const benchCache={}
function benchOf(until=end){
 if(until in benchCache)return benchCache[until]
 const d=dates(until),n=x=>Date.parse(x+'T00:00:00Z')/864e5,part=(a,b)=>{
 const i=BENCH.days.findIndex(t=>t>=a),j=BENCH.days.findLastIndex(t=>t<b);if(i<0||j-i<200||BENCH.days[i]>a+31||BENCH.days[j]<b-31)return null
 const e=BENCH.close.slice(i,j+1),r=e.slice(1).map((v,k)=>v/e[k]-1),avg=r.reduce((s,v)=>s+v,0)/r.length,sd=Math.sqrt(r.reduce((s,v)=>s+(v-avg)**2,0)/r.length)
 let top=0,mdd=0;for(const v of e){top=Math.max(top,v);mdd=Math.max(mdd,1-v/top)}
 return {sharpe:avg/sd*Math.sqrt(252),mdd:mdd*100,cagr:((e.at(-1)/e[0])**(365.25/(BENCH.days[j]-BENCH.days[i]))-1)*100}
 },train=part(n(d.a),n(d.m)),test=part(n(d.m),n(d.e))
 return benchCache[until]=train&&test?{train,test}:null
}
const ruleOptions=until=>{const bench=benchOf(until);return {...(bench?{bench}:{}),...(isCustom(save)?{limits:{...save.limits}}:{})}}
function marketOptions(m){return {market:m,end,...ruleOptions(end),...(fileBank.has(m)?{us:!!fileMeta.get(m).us}:{sourceMinutes:5})}}
function settings(){return {role,stop,atr,...bbPart({role,ma:bbDays,sd:bbWidth}),tf,...marketOptions(market)}}
function dates(until=end){
 const e=new Date(until+'T00:00:00Z'),a=new Date(e),m=new Date(e)
 a.setUTCFullYear(e.getUTCFullYear()-8);m.setUTCFullYear(e.getUTCFullYear()-4)
 const iso=d=>d.toISOString().slice(0,10),last=d=>new Date(+d-86400000).toISOString().slice(0,10)
 return {a:iso(a),m:iso(m),e:iso(e),trainLast:last(m),testLast:last(e)}
}
const tfNote=()=>'每根'+({D:'日 K',W:'週 K','2D':'兩日 K','3D':'三日 K'}[tf]||' '+tf+' 分 K')+' 收盤時，角色重新判斷是否出擊。'
const atrNote=()=>'目前是最近 '+({D:atr+' 個交易日',W:atr+' 週','2D':atr+' 根兩日 K','3D':atr+' 根三日 K'}[tf]||atr+' 根 '+tf+' 分 K')+'。'
function portrait(mood='ready',extra=''){return Art.hero(role||'Aero',mood,extra)}
function heading(k,h,p){return '<header class="scene-heading"><p class="eyebrow">'+k+'</p><h1>'+h+'</h1><p>'+p+'</p><span class="ornament">― ✧ ―</span></header>'}
function message(t){lastError=t;const el=$('error');if(el){el.textContent=t;el.hidden=!t}$('live').textContent=t}
function identity(){
 teamBadge();levelBar()
 $('teamBtn').disabled=$('scanBtn').disabled=busy
 $('identity').hidden=!role||scene==='cover'||scene==='welcome'||scene==='role'||scene==='team'||scene==='scan'||scene==='quest'||scene==='qscan'||scene==='review'||scene==='army'||scene==='report'
 $('identityRole').innerHTML=role?portrait()+'<span>'+role+'</span>':''
 $('identityMap').innerHTML=scene==='map'?'<span class="mini-label">下一步</span>選擇冒險地圖':'<span class="mini-label">地圖</span>'+'<span class="identity-region">'+escapeHtml(regionOf())+'</span>'+escapeHtml(market)+' ・ '+escapeHtml(mapName())
 $('identityGear').textContent=['role','map','camp'].includes(scene)?'':gearOf({role,stop,atr,ma:bbDays,sd:bbWidth})+'　｜　出征頻率 '+tfNames[tf]
 const key=scene==='train'||scene==='test'||scene==='battle'?'gate':scene,steps=['role','map','camp','gate']
 document.querySelectorAll('[data-step]').forEach(x=>{
 const target=x.dataset.step,index=steps.indexOf(target)
 x.className=target===key?'current':index<steps.indexOf(key)?'done':''
 const valid=target==='role'||!!role&&(target==='map'||available())
 x.disabled=busy||index>furthest||!valid
 if(target===key)x.setAttribute('aria-current','step');else x.removeAttribute('aria-current')
 x.title=busy?'出征結束後可調整':x.disabled?'完成前面的準備即可前往':'返回'+({role:'選角',map:'地圖',camp:'紮營',gate:'出征'})[target]+'調整'
 x.onclick=()=>{if(!x.disabled)go(target)}
 })
}
function go(next){
 const reached=['role','map','camp','gate'].indexOf(next)
 if(reached>=0)furthest=Math.max(furthest,reached)
 scene=next;if(['role','map','camp','gate','train','test'].includes(next))homeScene=next
 document.body.dataset.scene=next;document.querySelector('.chapter').textContent=next==='quest'||next==='qscan'?'第'+LEVEL[next==='quest'?quest.n:qs.n].no+'關・'+LEVEL[next==='quest'?quest.n:qs.n].name:next==='review'?'回顧關卡':next==='army'||next==='report'?'第 VI 關・C-BOT 全境指揮官':'第 I 關・三大策略';identity();render();$('stage').focus({preventScroll:true});window.scrollTo({top:0,behavior:'smooth'})
 $('live').textContent=({cover:'封面',welcome:'歡迎詞',role:'選擇角色',map:'選擇地圖',camp:'設定營地',gate:'準備出征',battle:'正在出征',train:'樣本內練功區戰績',test:'樣本外實戰區戰績',team:'我的軍隊',scan:'參數掃描',quest:'後續關卡',review:'回顧關卡',army:'C-BOT 全境指揮官',report:'軍隊報告書',qscan:'後續關卡參數掃描'})[scene]
}
function notice(){return '<p id="error" class="notice" role="alert" '+(lastError?'':'hidden')+'>'+escapeHtml(lastError)+'</p>'}
function builtMeta(){return fileMeta.get(market)||builtinMaps.get(market)}
function fitsPeriod(m){
 if(!m)return false
 const d=dates(),a=new Date(d.a+'T00:00:00Z'),e=new Date(d.e+'T00:00:00Z')
 a.setUTCDate(a.getUTCDate()+31);e.setUTCDate(e.getUTCDate()-31)
 return m.start<=a.toISOString().slice(0,10)&&m.end>=e.toISOString().slice(0,10)&&m.days>=40&&m.currency!=='?'
}
function available(m=market){return fileBank.has(m)?fitsPeriod(fileMeta.get(m)):(mapsOpen()||FIRST_MAPS.includes(m))&&mapShown(m)&&fitsPeriod(builtinMaps.get(m))}
function mapsIn(r){
 if(r===OWN)return [...fileBank.keys()]
 return [...builtinMaps.values()].filter(m=>m.category===r).sort((a,b)=>a.order-b.order).map(m=>m.code)
}
const firstMap={美國市場:'00646'}
function etfCard(m){
 const info=builtMetaOf(m),ready=available(m)
 const tag=fileBank.has(m)?(fitsPeriod(info)?'✓ 自備行情已載入':'起迄不足八年'):!info?'需要自備行情':!fitsPeriod(info)?'起迄不足八年':info.currency!=='TWD'?info.currency+' 計價':''
 return '<button class="etf-card '+(market===m?'selected':'')+'" data-market="'+escapeHtml(m)+'" aria-pressed="'+(market===m)+'"><b>'+escapeHtml(m)+'</b><strong>'+escapeHtml(mapName(m))+'</strong><span>'+escapeHtml(info?.theme||'')+'</span>'+(tag?'<em class="'+(ready?'':'missing')+'">'+escapeHtml(tag)+'</em>':'')+'</button>'
}
function builtMetaOf(m){return fileMeta.get(m)||builtinMaps.get(m)}
function regionBody(){
 const list=mapsIn(region)
 if(!list.length)return '<div class="fog"><h3>帶上你自己的行情</h3><p>台股、美股都可以。程式會自動辨認欄位和日期格式，載入前先讓你核對。</p><button class="secondary" id="sample">下載範例格式</button></div>'
 const groups=[...new Set(list.map(m=>builtinMaps.get(m)?.direction||'原型'))]
 if(groups.length<2)return '<div class="etf-grid">'+list.map(etfCard).join('')+'</div>'
 return groups.map(g=>{const part=list.filter(m=>(builtinMaps.get(m)?.direction||'原型')===g);return '<h4 class="etf-group">'+escapeHtml(g)+'<small>'+part.length+' 張</small></h4><div class="etf-grid">'+part.map(etfCard).join('')+'</div>'}).join('')
}
function mapSide(){
 const meta=builtMeta(),info=builtinMaps.get(market)
 const facts=info?'<dl class="etf-facts"><div><dt>投資主題</dt><dd>'+escapeHtml(info.theme)+'</dd></div><div><dt>標的指數</dt><dd>'+escapeHtml(info.index)+'</dd></div><div><dt>產品方向</dt><dd>'+escapeHtml(info.direction)+'</dd></div></dl>':''
 const detail=meta?'<div class="builtin-stats"><span>原始紀錄 <b>'+meta.rows.toLocaleString()+' 筆</b></span><span>計價幣別 <b>'+escapeHtml(meta.currency)+'</b></span><span>日期 <b>'+meta.start+' — '+meta.end+'</b></span><span>'+(info?'八年內有紀錄':'有紀錄')+' <b>'+meta.days+' 個交易日</b></span></div>':''
 const status=meta?(fitsPeriod(meta)?(meta.sparse?'這張地圖交易紀錄較稀疏，請留意資料缺口與回測交易次數。':'這張地圖已準備好。選擇裝備，就能出征。'):'這份資料尚未涵蓋所選八年的起迄，請換一張地圖或在冒險手冊調整遠征年代。'):'正在準備內建地圖…'
 return '<aside class="parchment map-side"><p class="side-region">目前選擇 ・ '+escapeHtml(regionOf())+'</p><h3>'+escapeHtml(market)+' ・ '+escapeHtml(mapName())+'</h3><p class="side-status">'+status+'</p>'+facts+detail+'<button id="upload" class="upload">＋　載入自己的 CSV</button><p class="small-note">支援常見的券商、TradingView、Yahoo、MT4／MT5 匯出格式。行情只在你的電腦上計算，不會上傳。</p></aside>'
}
function firstMaps(){
 return '<div class="map-grid first">'+[...FIRST_MAPS,...mapsIn(OWN)].map(m=>{
 const us=!!fileMeta.get(m)?.us,ready=available(m)
 return '<button class="parchment map-card '+(market===m?'selected':'')+'" data-market="'+escapeHtml(m)+'" aria-pressed="'+(market===m)+'"><span class="flag">'+(market===m?'⚑':'')+'</span>'+Art.map(us)+'<h2>'+escapeHtml(m)+'<span>'+escapeHtml(mapName(m))+'</span></h2><p>'+(us?'美股市場':'台股市場')+'</p><div class="file-tag '+(ready?'':'missing')+'">'+(ready?(fileBank.has(m)?'✓ 自備行情已載入':'✓ 內建行情，直接挑戰'):catalogReady?'起迄不足八年':'正在準備…')+'</div></button>'
 }).join('')+'<div class="parchment next-land">'+stamps(MAPS_AT)+'<div><b>遠方還有其他地圖</b><p>再完成 '+(MAPS_AT-save.runs.length)+' 次出征，新地圖和參數掃描就會開啟，勝敗不拘。</p></div></div></div>'
}
function stamps(n){return '<span class="stamps" role="img" aria-label="已出征 '+Math.min(save.runs.length,n)+' 次，共需 '+n+' 次">'+Array.from({length:n},(_,i)=>'<i class="'+(i<save.runs.length?'on':'')+'"></i>').join('')+'</span>'}
function allRegions(){
 const count=r=>r===OWN?mapsIn(r).length:[...builtinMaps.values()].filter(m=>m.category===r).length
 return '<section class="parchment region-panel"><header><h2>'+escapeHtml(region)+'</h2><p>'+(region===OWN?'帶上你自己的歷史行情':'共 '+count(region)+' 張內建地圖')+'</p></header><div class="etf-scroll" id="etfScroll">'+regionBody()+'</div></section>'
}
function regionTiles(){
 const count=r=>r===OWN?mapsIn(r).length:[...builtinMaps.values()].filter(m=>m.category===r).length
 return '<div class="region-grid" role="group" aria-label="地區">'+[...shownRegions(),OWN].map(r=>'<button class="region '+(r===region?'selected':'')+'" data-region="'+escapeHtml(r)+'" aria-pressed="'+(r===region)+'">'+Art.region(r)+'<b>'+escapeHtml(r)+'</b><small>'+(r===OWN&&!count(r)?'自行加入':count(r)+' 張')+'</small></button>').join('')+'</div>'
}
function mapPanel(){
 const open=mapsOpen()&&regions.length;if(open&&region===LEVER&&!leverOpen()){region='台灣市場';if(!mapShown(market))market='0050'}
 return '<div class="scene">'+heading('步驟 2　選擇地圖','選一張地圖，展開遠征。',open?shownRegions().length+' 個地區，'+[...builtinMaps.keys()].filter(mapShown).length+' 張內建地圖任你挑戰。':'每一張地圖，都是一個真實的市場。')+(open?regionTiles():'')+'<div class="map-layout">'+(open?allRegions():firstMaps())+mapSide()+'</div>'+notice()+'<div class="scene-actions">'+backBtn('back','返回選角')+'<button class="primary" id="chooseMap" '+(available()?'':'disabled')+'>前往營地</button></div></div>'
}
function redrawMap(attr,value){
 const top=$('etfScroll')?.scrollTop||0
 render()
 $('stage').firstElementChild.style.animation='none'
 if(attr==='market'&&$('etfScroll'))$('etfScroll').scrollTop=top
 for(const b of document.querySelectorAll('[data-'+attr+']'))if(b.dataset[attr]===value)b.focus({preventScroll:true})
 $('live').textContent='目前選擇 '+market+' '+mapName()
}
function render(){
 const s=$('stage')
 if(scene==='cover'){
 s.innerHTML='<div class="cover"><div class="cover-book"><svg class="cover-ring" viewBox="0 0 400 400" aria-hidden="true"><g fill="none" stroke="#e9cf86"><circle cx="200" cy="200" r="192" stroke-width="1.5"/><circle cx="200" cy="200" r="180" stroke-width="4" stroke-dasharray="2 14"/><circle cx="200" cy="145" r="100"/><circle cx="152" cy="228" r="100"/><circle cx="248" cy="228" r="100"/><path d="M200 8v384M8 200h384" stroke-dasharray="1 9"/></g></svg><span class="cover-glow"></span><img src="cover.webp" alt="量化冒險日誌">'+Array.from({length:18},(_,i)=>'<i class="spark" style="left:'+(i*53%112-6)+'%;top:'+(20+i*37%82)+'%;animation-delay:-'+(i*.7%6).toFixed(1)+'s;animation-duration:'+(4+i%5)+'s;--z:'+(5+i%4*3)+'px"></i>').join('')+'</div><button class="primary cover-start" id="coverStart">開始</button></div>'
 $('coverStart').onclick=()=>{const c=document.querySelector('.cover');if(c.classList.contains('open'))return;c.classList.add('open');setTimeout(()=>{if(scene==='cover')go('welcome')},matchMedia('(prefers-reduced-motion:reduce)').matches?0:750)}
 }else if(scene==='welcome'){
 const team=save.members.length
 s.innerHTML='<div class="welcome parchment"><p class="eyebrow">量化冒險日誌</p><h1>'+(team?'歡迎回來，量化冒險者。':'歡迎，量化冒險者。')+'</h1><p>市場是一片廣闊的大陸，有順風的草原，也有突然來襲的風暴。</p><p>我們需要一支屬於自己的量化軍隊，<br>順風時穩步前行，風暴來襲時也能臨危不亂。</p><p>先選一位夥伴，陪他練功，再送他上戰場，看他能不能站穩腳步。</p><p class="welcome-vow">闖過六道關卡，你的策略組合將在你的旗下集結。</p><div class="welcome-trio">'+Object.keys(roles).map(k=>Art.hero(k,'happy')).join('')+'</div><div class="welcome-actions">'+(team?'<button class="secondary" id="welcomeTeam">我的軍隊</button>':'')+'<button class="primary" id="welcomeGo">踏上旅程</button></div><small>所有戰績都來自歷史回測，不代表未來。</small></div>'
 $('welcomeGo').onclick=()=>{const next=()=>{go('role');setTimeout(maybeCoach,450)};if(!briefing(1,next))next()}
 if($('welcomeTeam'))$('welcomeTeam').onclick=()=>openTeam()
 }else if(scene==='role'){
 s.innerHTML='<div class="scene">'+heading('步驟 1　選擇角色','選擇你的冒險夥伴','三種戰鬥方式，選一位陪你踏上遠征。')+'<div class="role-grid">'+Object.entries(roles).map(([k,r],i)=>'<div class="role-slot"><button class="parchment role-card '+(role===k?'selected':'')+'" data-role="'+k+'" aria-pressed="'+(role===k)+'"><span class="order">0'+(i+1)+'</span><span class="selected-mark">'+(role===k?'✓':'')+'</span>'+Art.hero(k)+'<h2>'+k+'</h2><p class="strategy">'+r.sub+'</p><p class="description">'+r.text+'</p></button><button type="button" class="role-intro" data-intro="'+k+'">角色介紹</button></div>').join('')+'</div><div class="scene-actions"><button class="primary" id="chooseRole" '+(!role?'disabled':'')+'>帶著角色出發</button></div><p class="caption">第 I 關・選好角色，再決定要去哪張地圖。</p></div>'
 s.querySelectorAll('[data-role]').forEach(el=>el.onclick=()=>{role=el.dataset.role;result=null;render();identity()})
 s.querySelectorAll('[data-intro]').forEach(b=>b.onclick=()=>showIntro(b.dataset.intro))
 $('chooseRole').onclick=()=>go('map')
 }else if(scene==='map'){
 s.innerHTML=mapPanel()
 s.querySelectorAll('[data-region]').forEach(b=>b.onclick=()=>{if(region===b.dataset.region)return;region=b.dataset.region;lastError='';if(mapsIn(region).length){market=firstMap[region]||mapsIn(region)[0];result=null}redrawMap('region',region)})
 s.querySelectorAll('[data-market]').forEach(b=>b.onclick=()=>{market=b.dataset.market;result=null;lastError='';redrawMap('market',market)})
 if($('sample'))$('sample').onclick=()=>download('行情範例.csv','\ufeffDatetime,Open,High,Low,Close,Volume\n2018-12-03 09:00,76.50,76.65,76.45,76.60,1250000\n2018-12-03 09:05,76.60,76.70,76.55,76.65,830000\n2018-12-03 09:10,76.65,76.65,76.40,76.45,910000\n')
 $('upload').onclick=()=>$('mapFiles').click();$('back').onclick=()=>go('role');$('chooseMap').onclick=()=>go('camp')
 }else if(scene==='camp'){
 const locked=!minutesOpen();if(!tfOpen(tf)){tf='D';result=null}
 const press=(k,v,on,t)=>'<button type="button" class="pickbtn" data-'+k+'="'+v+'" aria-pressed="'+on+'"><i aria-hidden="true">✓</i>'+t+'</button>'
 const freq=f=>Object.keys(tfNames).filter(f).map(k=>press('tf',k,k===tf,tfNames[k])).join('')
 const box=(h,p,x,c='')=>'<section class="parchment time-card '+c+'"><h2>'+h+'</h2><p class="hours calm">'+p+'</p>'+x+'</section>'
 s.innerHTML='<div class="scene">'+heading('步驟 3　整備營地','準備好，再踏上戰場。','設定你的警戒線，選擇出征的節奏。')+'<div class="time-grid camp-three'+(role==='Orbit'?' camp-four':'')+'">'
 +box('ATR 天數','用最近多少根 K 棒計算平均波動','<div id="atrArt">'+Art.atr(atr)+'</div><div class="minutes twelve">'+ATRS.map(v=>press('atr',v,v===atr,v)).join('')+'</div><p class="time-note" id="atrNote">'+atrNote()+'</p><p class="time-note">天數越長，警戒距離的變化越平緩。</p>','fill-card')
 +box('ATR 倍數','距離越遠，離停損點就越遠','<div id="campArt">'+Art.camp(stop,role)+'</div><strong class="stop-text" id="stopText">'+stop+' 倍 ATR</strong><label for="stopRange" class="sr-only">營地警戒距離，ATR 倍數</label><input id="stopRange" type="range" min="1" max="6" step=".5" value="'+stop+'"><div class="range-labels"><span>1 倍・較近</span><span>6 倍・較遠</span></div><p class="time-note">價格往不利方向走到這個距離，角色就撤退。</p>','fill-card')
 +(role==='Orbit'?box('布林通道','跌出下軌出擊，回到均線收兵','<div id="bbArt">'+Art.bands(bbDays,bbWidth)+'</div><h3>均線（MA）</h3><div class="minutes nine">'+BB_DAYS.map(v=>press('bbday',v,v===bbDays,v+'MA')).join('')+'</div><h3 class="gap">標準差</h3><div class="minutes five">'+BB_WIDTHS.map(v=>press('bbwidth',v,v===bbWidth,v+'倍')).join('')+'</div>'):'')
 +box('出征頻率','K 棒週期',(locked?'<div class="minutes one">'+freq(k=>!isMinute(k))+'</div>':'<h3>盤中</h3><div class="minutes">'+freq(isMinute)+'</div><h3 class="gap">日線以上</h3><div class="minutes two">'+freq(k=>!isMinute(k))+'</div>')+'<p class="time-note" id="tfNote">'+tfNote()+'</p>'+(role==='Orbit'?'':'<p class="time-note">'+(role==='Breach'?'Breach 沿用 1.5R 固定停利。':'有訊號才出擊，時間到了不代表一定交易。')+'</p>'))
 +'</div>'+notice()+'<div class="scene-actions">'+backBtn('back','返回地圖')+'<button class="primary" id="ready">出征！</button></div></div>'
 const mark=(q,b)=>s.querySelectorAll(q).forEach(x=>x.setAttribute('aria-pressed',x===b))
 $('stopRange').oninput=e=>{stop=+e.target.value;result=null;$('stopText').textContent=stop+' 倍 ATR';$('campArt').innerHTML=Art.camp(stop,role)}
 s.querySelectorAll('[data-atr]').forEach(b=>b.onclick=()=>{atr=+b.dataset.atr;result=null;mark('[data-atr]',b);$('atrArt').innerHTML=Art.atr(atr);$('atrNote').textContent=atrNote()})
 for(const [k,set] of [['bbday',v=>bbDays=v],['bbwidth',v=>bbWidth=v]])s.querySelectorAll('[data-'+k+']').forEach(b=>b.onclick=()=>{set(+b.dataset[k]);result=null;mark('[data-'+k+']',b);$('bbArt').innerHTML=Art.bands(bbDays,bbWidth)})
 s.querySelectorAll('[data-tf]').forEach(b=>b.onclick=()=>{tf=b.dataset.tf;result=null;mark('[data-tf]',b);$('tfNote').textContent=tfNote();$('atrNote').textContent=atrNote()})
 $('back').onclick=()=>go('map');$('ready').onclick=()=>{lastError='';go('gate')}
 }else if(scene==='gate'){
 s.innerHTML='<div class="scene">'+heading('步驟 4　第 I 關・三大策略','前四年練功，後四年實戰。','先在熟悉的樣本內練功區試身手，再走進未知的戰場。')+gatePanels(dates())+notice()+'<div class="scene-actions">'+backBtn('back','返回營地')+'<button class="secondary" id="rulesBtn">通關條件</button><button class="primary" id="start">⚔　開始挑戰</button></div><p class="load-note">本次只使用你選定的設定，計算八年歷史績效。算完後，左右並列兩區的戰績。</p></div>'
 $('back').onclick=()=>go('camp');$('rulesBtn').onclick=()=>showRules();$('start').onclick=start
 }else if(scene==='battle'){
 s.innerHTML='<div class="scene">'+heading('遠征途中','讓角色，依規則出擊。','綠色與紅色的波動，都是旅程的一部分。')+Art.battle(role)+'</div>'
 $('cancelMission').onclick=cancel
 }else if(scene==='team')teamScene()
 else if(scene==='scan')scanScene()
 else if(scene==='quest')questScene()
 else if(scene==='qscan')qscanScene()
 else if(scene==='review')reviewScene()
 else if(scene==='army')armyScene()
 else if(scene==='report')reportScene()
 else if(scene==='train'||scene==='test')scoreScene()
}
const gatePanels=(d,a='用這組設定，看看角色的身手。',b='帶著相同裝備，接受未知考驗。')=>'<div class="gate-layout"><section class="parchment gate"><div class="gate-number">Part I ・ In-sample</div><h2>樣本內練功區</h2><span class="year">4<small>年</small></span><p>'+a+'</p><div class="dates">'+d.a+' — '+d.trainLast+'</div></section><section class="parchment gate test"><div class="gate-number">Part II ・ Out-of-sample</div><h2>樣本外實戰區</h2><span class="year">4<small>年</small></span><p>'+b+'</p><div class="dates">'+d.m+' — '+d.testLast+'</div></section></div>'
/* 金幣走勢。old 是加入設定前的走勢，兩條都從同一個起點比較。 */
function goldLine(now,old){
 const n=a=>a.map(v=>v/a[0]),p=n(now),q=old&&n(old),all=q?[...p,...q]:p,lo=Math.min(...all),hi=Math.max(...all)
 const pts=a=>a.map((v,i)=>(i/(a.length-1)*440).toFixed(1)+','+(106-(v-lo)/(hi-lo||1)*98).toFixed(1)).join(' ')
 return '<svg viewBox="0 0 440 113" preserveAspectRatio="none" role="img" aria-label="每日資產走勢'+(q?'，不加濾網與加上濾網的比較':'')+'"><polygon points="0,113 '+pts(p)+' 440,113" fill="#e3e9d0"/>'+(q?'<polyline points="'+pts(q)+'" stroke="#b08a3c" stroke-width="2" fill="none"/>':'')+'<polyline points="'+pts(p)+'" stroke="#3d7a4c" stroke-width="2" fill="none"/></svg>'
}
/* 戰績的半邊。was 有值時，會並列加上設定前的成績。 */
/* 獲利因子：總獲利 ÷ 總虧損。9999 代表沒有虧損的交易。舊夥伴沒有這項紀錄。 */
const pfText=v=>!Number.isFinite(v)?'—':v>=9999?'沒有虧損':v.toFixed(2)
function halfPanel({i,who,form=0,ok,period,x,was,line,old}){
 const y=was&&(k=>'<small class="was">原本 '+k+'</small>')
 return '<section class="parchment half '+(i?'live':'')+'"><header>'+Art.hero(who,ok?'happy':'sad','',form)+'<div><p class="half-kind">'+(i?'後四年':'前四年')+'</p><h2>'+(i?'樣本外實戰區':'樣本內練功區')+'</h2><p class="half-dates">'+period[0]+' — '+period[1]+'</p></div><em class="'+(ok?'ok':'')+'">'+(i?(ok?'通關':'未通關'):ok?'達標':'未達標')+'</em></header><div class="scores"><div class="score-item"><div class="badge">S</div><span class="score-label">夏普值'+(y?y(format(was.sharpe)):'')+'</span><strong class="score-value">'+format(x.sharpe)+'</strong></div><div class="score-item loss"><div class="badge">M</div><span class="score-label">最大跌幅 MDD'+(y?y(format(was.mdd,1)+'%'):'')+'</span><strong class="score-value">'+format(x.mdd,1)+'<small>%</small></strong></div></div><dl class="half-list"><div><dt>CAGR'+(y?y(format(was.cagr,1)+'%'):'')+'</dt><dd>'+format(x.cagr,1)+'%</dd></div><div><dt>PF 獲利因子'+(y?y(pfText(was.pf)):'')+'</dt><dd>'+pfText(x.pf)+'</dd></div></dl><div class="chart-wrap">'+goldLine(line,old)+'</div></section>'
}
/* 通關條件。帶入戰績時，會標出每一項有沒有通過。 */
const rowsOf=(o,r)=>{const m=i=>r&&{sharpe:r.segments[i].metrics.夏普值,mdd:r.segments[i].metrics.MDD},h=i=>r?.segments[i].buyHold&&{sharpe:r.segments[i].buyHold.夏普值,mdd:r.segments[i].buyHold.MDD};return judgeRules(o,m(0),m(1),h(1)?{train:h(0)||{},test:h(1)}:null)}
function showRules(r,scanning,n=1){
 const o=r?.options||(scanning?scan.rules:n>1?ruleOptions(questMember().end):ruleOptions(end)),l=Object.fromEntries(rowsOf(o,r).map(x=>[x.k,x])),no=LEVEL[n].no
 const mark=x=>r?'<span class="mine '+(x.ok?'ok':'')+'">'+(x.ok?'✓':'✕')+' '+x.got+'</span>':'',cell=x=>'<td>'+x.need+mark(x)+(x.mine?'<small>自訂</small>':x.note?'<small>'+x.note+'</small>':'')+'</td>'
 $('rulesBody').innerHTML='<p class="eyebrow">第'+no+'關</p><h2>通關條件</h2>'+(n>1?'<p class="rules-first"><b>只有通過第 I 關的夥伴，才能往下一關前進。</b>加上第'+no+'關的設定後，仍要符合第 I 關的全部條件，才能帶著設定'+(n<LAST?'前往第'+LEVEL[n+1].no+'關':'完成旅程')+'。</p>':'')+'<p class="rules-lead">全部符合才算通關'+(r?'。勾叉是你這次的成績。':scanning?'，表格裡會顯示深綠色。':'。')+'</p><table class="rules-table"><thead><tr><td></td><th scope="col">樣本內練功區<small>前四年</small></th><th scope="col">樣本外實戰區<small>後四年</small></th></tr></thead><tbody><tr><th scope="row">夏普值</th>'+cell(l.train)+cell(l.test)+'</tr><tr><th scope="row">最大跌幅 MDD</th>'+cell(l.mddTrain)+cell(l.mddTest)+'</tr></tbody></table><dl class="rules-more"><div><dt>兩區落差</dt><dd>夏普值從樣本內練功區到樣本外實戰區，下滑'+l.decay.need+'。'+mark(l.decay)+'</dd></div>'+(n===5?[['單日損失','day','和前一天收盤比'],['總損失','low','從該區起始資金算起']].map(([t,k,s])=>{const b=r&&quest.battle.after,v=b&&Math.max(b.train[k],b.test[k]);return '<div><dt>'+t+'</dt><dd>兩區都不超過 '+FIRM[k]+'%，'+s+'。'+mark({ok:v<=FIRM[k],got:format(v,1)+'%'})+'</dd></div>'}).join(''):'')+'</dl>'+(n>1?'<p class="rules-note">沒有通過時，可以重新選設定，或判定濾網無效，用原參數前進。</p>':'')+(scanning?'<p class="rules-note">淺綠色代表目前這一區的夏普值達標，但其他條件沒有全過。點選那一格，下方會列出沒通過的原因。</p>':'')+(n===1&&!busy&&rulesOpen()?'<div class="dialog-actions"><button type="button" class="secondary" id="rulesEdit">更改通關條件</button></div>':'')
 if($('rulesEdit'))$('rulesEdit').onclick=()=>{$('rules').close();editRules(r)}
 $('rules').showModal()
}
/* 更改通關條件。輸入時立刻標出目前成績過不過，按下套用才會生效。 */
function editRules(r){
 const base=ruleOptions(r?.options.end||end),plain=rowsOf({...base,limits:{}},r),now=rowsOf(base,r)
 const step=k=>LIMIT[k][2]===1?.5:.05
 $('limitRows').innerHTML='<table class="limit-table"><thead><tr><th scope="col">項目</th><th scope="col">條件</th>'+(r?'<th scope="col">你的成績</th>':'')+'</tr></thead><tbody>'+now.map((x,i)=>'<tr><th scope="row"><label for="lim_'+x.k+'">'+LIMIT[x.k][0]+'</label></th><td><span>'+LIMIT[x.k][1]+'</span><input id="lim_'+x.k+'" type="number" inputmode="decimal" required step="any" min="'+LIMIT[x.k][3]+'" max="'+LIMIT[x.k][4]+'" value="'+(Number.isFinite(x.value)?x.value.toFixed(LIMIT[x.k][2]):'')+'"><span>'+(/^mdd/.test(x.k)?'%':'')+'</span><small>原本 '+(Number.isFinite(plain[i].value)?plain[i].value.toFixed(LIMIT[x.k][2]):plain[i].need)+'</small></td>'+(r?'<td class="limit-got" id="got_'+x.k+'"></td>':'')+'</tr>').join('')+'</tbody></table>'
 /* 和原本的條件相同就不算更改，才會繼續跟著 0050 的實際數字判定。 */
 const read=()=>{const o={};plain.forEach(p=>{const s=$('lim_'+p.k).value,n=LIMIT[p.k][2],v=+(+s).toFixed(n);if(s!==''&&!(Number.isFinite(p.value)&&v===+p.value.toFixed(n)))o[p.k]=v});return cleanLimits(o)}
 const live=()=>{if(!r)return;const l=rowsOf({...base,limits:read()},r);l.forEach(x=>{const c=$('got_'+x.k);c.textContent=(x.ok?'✓ ':'✕ ')+x.got;c.classList.toggle('ok',x.ok)});const bad=l.filter(x=>!x.ok).length;$('limitSum').textContent=bad?'照這組條件，還差 '+bad+' 項。':'照這組條件，可以通關。'}
 $('limitSum').textContent='';$('limitForm').oninput=live;live()
 $('limitReset').onclick=()=>{plain.forEach(p=>$('lim_'+p.k).value=Number.isFinite(p.value)?p.value.toFixed(LIMIT[p.k][2]):'');live()}
 $('limitForm').onsubmit=e=>{e.preventDefault();save.limits=read();persist();$('limits').close();applyRules()}
 $('limits').showModal()
}
function applyRules(){
 if(result?.segments)rejudge(result)
 if(scan){scan.rules=ruleOptions(scan.end);for(const m of scan.maps)for(const x of m.rows){const bad=judgeRules(scan.rules,x.train,x.test,m.hold).filter(y=>!y.ok);x.passed=!bad.length;x.reasons=bad.map(y=>y.why)}}
 if(result&&['train','test'].includes(scene))render()
 else if(scene==='scan'&&!scanBusy)scanScene()
 still()
}
/* 新地圖和參數掃描開啟後，才能更改通關條件。 */
const rulesOpen=()=>mapsOpen()&&scanOpen()
/* 第三個方框：條件和成績並排比對。 */
function rulePanel(r){
 const l=rowsOf(r.options,r),bad=l.filter(x=>!x.ok).length
 return '<section class="parchment half rule-card"><header><div><p class="half-kind">第 I 關'+(isCustom(r.options)?'・自訂條件':'')+'</p><h2>通關條件</h2></div><em class="'+(bad?'':'ok')+'">'+(bad?'還差 '+bad+' 項':'全部符合')+'</em></header><table><thead><tr><th scope="col">條件</th><th scope="col">你的成績</th></tr></thead><tbody>'+l.map(x=>'<tr><th scope="row"><b>'+LIMIT[x.k][0]+'</b><span>'+x.need+(x.mine?'（自訂）':x.note?'<i>（'+x.note+'）</i>':'')+'</span></th><td class="'+(x.ok?'ok':'')+'">'+(x.ok?'✓':'✕')+' '+x.got+'</td></tr>').join('')+'</tbody></table>'+(rulesOpen()?'<button type="button" class="secondary" id="editRules">更改通關條件</button>':'')+'</section>'
}
/* 返回箭頭：金色彎箭，配合按鈕和邊框的木色。 */
const backArrow='<svg viewBox="0 0 48 44" aria-hidden="true"><defs><linearGradient id="arrowGold" x2="0" y2="1"><stop stop-color="#f3d98c"/><stop offset="1" stop-color="#b9842f"/></linearGradient></defs><path d="M19 4.5 4.500 17.500 19 30.500V23c10-.8 17 3.500 22.500 15.500C43 23 34.500 12.500 19 12Z" fill="url(#arrowGold)" stroke="#5b3f1a" stroke-width="2.6" stroke-linejoin="round"/><path d="M9.500 17.300 16.300 11.200M21 14.700c8 .6 13.500 4 16.500 9.800" fill="none" stroke="#fff6d8" stroke-width="1.700" stroke-linecap="round" opacity=".85"/></svg>'
const backBtn=(id,label,off)=>'<button type="button" class="secondary back-arrow" id="'+id+'" aria-label="'+label+'" title="'+label+'" '+(off?'disabled':'')+'>'+backArrow+'</button>'
function scoreScene(){
 if(!result.recorded){Object.defineProperty(result,'recorded',{value:true});reward=recordRun(result)}
 const mate=findMember(result.options),left=(mapsOpen()?SCAN_AT:MAPS_AT)-save.runs.length
 const half=(seg,i)=>{const m=seg.metrics;return halfPanel({i,who:role,ok:i?result.passed:result.trainPassed,period:[seg.start,seg.end],x:{sharpe:m.夏普值,mdd:m.MDD,cagr:m.CAGR,pf:m.獲利因子},line:seg.equity})}
 $('stage').innerHTML='<div class="scene fit">'+heading('八年遠征',result.passed?'未知戰場，也站得住。':'這次實戰，還需要練習。',role+' ・ '+escapeHtml(market)+' '+escapeHtml(mapName()))+'<div class="halves three'+(scanOpen()?'':' tight')+'">'+result.segments.slice(0,2).map(half).join('')+rulePanel(result)+'</div>'+(result.maxDataGapDays>14?'<p class="notice">這份資料有最長 '+result.maxDataGapDays+' 天沒有交易紀錄，請確認是否為資料缺漏或休市。</p>':'')+(!scanOpen()?'<p class="next-hint">'+stamps(mapsOpen()?SCAN_AT:MAPS_AT)+'<span>再出征 '+left+' 次，解鎖新地圖和參數掃描</span></p>':'')+'<div class="scene-actions score-actions">'+backBtn('again','回營地，重新整備')+'<button class="secondary" id="otherMapBtn">換一張地圖</button><button class="primary" id="join" '+(result.passed||mate?'':'disabled title="通關後才能加入"')+'>'+(mate?'✓ '+escapeHtml(mate.name)+' 已在我的軍隊':result.passed?'加入我的軍隊':'未通關，無法加入我的軍隊')+'</button></div></div>'
 if($('editRules'))$('editRules').onclick=()=>editRules(result)
 $('join').onclick=recruit
 $('otherMapBtn').onclick=()=>{lastError='';region=regionOf();go('map')}
 $('again').onclick=()=>{lastError='';go('camp')}
 if(reward==='scan'){reward='';showCoach()}else if(reward)showReward(reward);else setTimeout(maybeRules,450)
}
function format(x,n=2){return Number.isFinite(x)?x.toFixed(n):'—'}
function signed(x){return Number.isFinite(x)?(x>=0?'+':'')+x.toFixed(1):'—'}
function download(name,text){
 const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
async function req(url,body){
 const r=await fetch(url,body===undefined?{}:{method:'POST',headers:{'X-Quest':'local'},body})
 if(!r.ok){let s=await r.text();throw Error(s.slice(0,170)||'本機服務未回應。')}
 return r.json()
}
/* ---------- 進度條 ----------
   戰鬥畫面：引擎每進到一個步驟都會回報，每個步驟的長度用上一次實際花的時間估計。
   百分比 = 已經花的時間 ÷（已經花的時間＋預計還要的時間），真的算完才會到 100%。 */
const STEPS=['map','py','boot','pandas','csv','check','read','clean','fight','base','next','sum'],STEP_TEXT=[['內建地圖','map'],['原始行情','map'],['準備戰場','py'],['首次出征','boot'],['整理行囊','pandas'],['攤開地圖','csv'],['檢查地圖格式','check'],['讀取八年地形','read'],['標記路線','clean'],['依既定規則','fight'],['原本的配置再走','base'],['帶上設定出征','next'],['結算戰績','sum'],['前進樣本外實戰區','sum']]
const stepTime=Object.assign(native?{map:300,py:1500,csv:150,check:150,read:450,clean:150,fight:300,base:300,next:300,sum:100}:{map:300,boot:7000,pandas:4000,csv:600,check:700,read:3500,clean:500,fight:500,base:700,next:700,sum:200}),known=new Set
try{const x=JSON.parse(localStorage.getItem('quant-quest-times'));for(const k of STEPS)if(x?.[k]>=0){stepTime[k]=+x[k];known.add(k)}}catch{}
/* 還沒量過的步驟，依這台電腦前面步驟的快慢調整。 */
let track=null
const READ=['csv','check','read','clean'],want=k=>(stepTime[k]||300)*(known.has(k)?1:track?.pace||1)
const showPct=v=>{const n=Math.floor(v*100+1e-6),e=$('loadingLine');if(!e)return;e.setAttribute('aria-valuenow',n);e.querySelector('i').style.width=n+'%';$('loadingPct').textContent=n+'%'}
/* kind 是 fight（第 I 關）或 quest（後續關卡），code 是地圖代號，extra 表示有帶設定。 */
function trackStart(kind,code,extra){
 const plan=[fileBank.has(code)||builtinCache.has(code)?'':'map',...(native?['py']:worker?[]:['boot','pandas']),...READ.filter(k=>k!=='read'||fileBank.has(code)),...(kind==='fight'?['fight']:extra?['base','next']:['base']),'sum'].filter(Boolean)
 clearInterval(track?.timer);track={plan,began:Date.now(),at:Date.now(),step:plan[0],real:{},pct:0,timer:setInterval(trackTick,100)}
}
function trackTick(){
 const t=track;if(!t)return;if(!busy){clearInterval(t.timer);return}
 const now=Date.now(),guess=t.part?t.part.time:want(t.step),left=Math.max(guess-(now-t.at),guess*.08)+t.plan.slice(t.plan.indexOf(t.step)+1).reduce((s,k)=>s+want(k),0),spent=now-t.began
 t.pct=Math.min(.99,Math.max(t.pct,spent/(spent+left)));showPct(t.pct)
}
function trackStep(msg){
 const t=track,k=STEP_TEXT.find(([w])=>msg.includes(w))?.[1];if(!t||!k)return
 /* 引擎回報這個步驟做到幾 %，用實際速度推算整個步驟要多久。 */
 const done=()=>{const p=+/(\d+)%/.exec(msg)?.[1];if(p>=5)t.part={time:(Date.now()-t.at)*100/p}}
 if(k===t.step)return done()
 if(STEPS.indexOf(k)<STEPS.indexOf(t.step))return
 const now=Date.now();t.real[t.step]=now-t.at;if(t.step==='pandas'&&!known.has('pandas'))t.pace=Math.min(6,Math.max(.3,(now-t.at)/stepTime.pandas));t.at=now;t.step=k;t.part=null;if(!t.plan.includes(k))t.plan=[...t.plan,k].sort((a,b)=>STEPS.indexOf(a)-STEPS.indexOf(b))
}
/* 算完：記下每個步驟真正花的時間，下次估得更準。 */
function trackEnd(){
 const t=track;track=null;if(t){clearInterval(t.timer);t.real[t.step]=Date.now()-t.at;Object.assign(stepTime,t.real);for(const k in t.real)known.add(k);try{localStorage.setItem('quant-quest-times',JSON.stringify(Object.fromEntries([...known].map(k=>[k,stepTime[k]]))))}catch{}}
 showPct(1)
}
/* 掃描畫面：開始前先算好每一批的工作量，再用「實際花的時間 ÷ 已完成的工作量」推算剩下的時間。
   work={kind, units:[每一批的工作量], at:(做完幾項,共幾項)=>這一批完成的比例}。工作量的單位接近一毫秒。
   還沒量到速度之前，用上次的速度估計。百分比 = 已經花的時間 ÷（已經花的時間＋預計還要的時間）。
   lo、hi 是這個階段佔整體的範圍，plain 表示直接用完成比例。 */
let batch=null,unitMs={}
try{unitMs=JSON.parse(localStorage.getItem('quant-quest-units'))||{}}catch{}
const BARS={15:18,30:9,60:5,90:3,120:3,135:2,240:2},workOf=(role,tf)=>(1.7+.85*(BARS[tf]||0))*(role==='Orbit'?.85:1)
function batchBar(done,total,lo=0,hi=1,plain=false,work=null){
 const now=Date.now()
 if(!batch||work&&batch.work!==work||done<batch.done||total!==batch.total||lo!==batch.lo){
 const pct=lo&&batch?batch.pct:0;clearInterval(batch?.timer)
 batch={began:now,pct,read:0,busy:0,units:0,done:-1,work:work||{kind:'other',units:Array(total).fill(1000)},boot:native||worker?0:want('boot')+want('pandas'),timer:plain?0:setInterval(batchTick,100)}
 }else if(done>batch.done&&!plain)closeBatch(now)
 if(done!==batch.done)Object.assign(batch,{at:now,setup:0,count:0,last:null})
 Object.assign(batch,{done,total,lo,hi});if(plain)batch.pct=Math.max(batch.pct,lo+(hi-lo)*done/total)
 const n=Math.floor(batch.pct*100+1e-6);return '<div class="scan-bar" id="batchBar" role="progressbar" aria-label="完成進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+n+'"><i style="width:'+n+'%"></i></div><b class="scan-pct" id="batchPct">'+n+'%</b>'
}
/* 一批做完：記下讀檔時間和計算時間。 */
function closeBatch(now){
 const b=batch;if(!b?.at||b.done<0)return
 const start=b.count||now;b.read+=start-b.at-b.setup;b.busy+=now-start;if(b.count)b.units+=b.work.units[b.done]||0
 if(b.units&&b.busy>300){unitMs[b.work.kind]=b.busy/b.units;try{localStorage.setItem('quant-quest-units',JSON.stringify(unitMs))}catch{}}
}
const sumOf=(l,i,j)=>{let s=0;for(let k=i;k<j;k++)s+=l[k]||0;return s}
function batchTick(){
 const b=batch;if(!b||!busy){if(b&&b.last?.f>.8)closeBatch(Date.now());clearInterval(b?.timer);batch=null;return}
 const now=Date.now(),U=b.work.units,own=U[b.done]||0,f=b.last?.f||0,ran=b.busy+(b.last?b.last.t-b.count:0),did=b.units+own*f
 const rate=did>0&&ran>400?ran/did:unitMs[b.work.kind]||(native?1.5:4),read=b.done?b.read/b.done:READ.reduce((s,k)=>s+(k==='read'?0:want(k)),native?want('py'):0)*1.5+300
 const here=b.count?Math.max(own*(1-f)*rate-(now-(b.last?.t||b.count)),0):Math.max(read+(b.setup||(b.done?0:b.boot))-(now-b.at),0)+own*rate
 const left=here+(b.total-b.done-1)*read+sumOf(U,b.done+1,b.total)*rate,el=now-b.began
 b.pct=Math.max(b.pct,b.lo+(b.hi-b.lo)*Math.min(.99,el/(el+left+50)))
 const e=$('batchBar'),n=Math.floor(b.pct*100+1e-6);if(e){e.setAttribute('aria-valuenow',n);e.firstElementChild.style.width=n+'%';$('batchPct').textContent=n+'%'}
 const l=$('batchLeft'),s=left/1000;if(l&&did>0&&ran>1500&&now-(b.told||0)>900){b.told=now;l.textContent=s<4?'':'　大約還要 '+(s<60?Math.ceil(s/5)*5+' 秒':Math.ceil(s/60)+' 分鐘')}
}
function batchInner(msg){
 const b=batch;if(!b||!b.at)return;const now=Date.now()
 if(b.boot&&!b.done&&msg.includes('攤開地圖')&&!b.setup)b.setup=now-b.at
 const m=/(第 )?(\d+) \/ (\d+)/.exec(msg);if(!m)return
 b.count||=now;const n=m[2]-(m[1]?1:0),f=b.work.at?b.work.at(n,+m[3]):n/m[3];if(f>(b.last?.f||0))b.last={t:now,f}
}
function sayStatus(msg){msg=String(msg);if($('loadingMessage'))$('loadingMessage').textContent=msg;trackStep(msg);batchInner(msg)}
async function compute(opts,file,id){
 /* 後續關卡要判斷大盤，一起帶上 0050 的每日收盤。 */
 if(opts.mode==='campaign')opts={...opts,market0050:BENCH}
 if(native){
 await req('new','')
 if(id!==token)return
 await req('file/map.csv',file);await req('mission',JSON.stringify(opts))
 while(id===token){
 await new Promise(r=>setTimeout(r,200));if(id!==token)return
 const s=await req('status');if(id!==token)return
 sayStatus(s.msg)
 if(s.code===0)return req('mission.json')
 if(s.code!==null)throw Error(s.msg||'本次運算未完成。')
 }
 }else return new Promise((resolve,reject)=>{
 worker??=new Worker('expedition-worker.js')
 worker.onmessage=({data:d})=>{
 if(d.result)resolve(d.result);else if(d.error)reject(Error(d.error));else if(id===token)sayStatus(d.message)
 }
 worker.onerror=e=>{e.preventDefault();worker?.terminate();worker=null;reject(Error('戰場載入失敗。請確認網路正常，重新整理頁面後再試。'))}
 worker.postMessage({options:opts,file})
 })
}
/* 算完後停在戰鬥畫面，由玩家按下按鈕才看戰績。 */
function battleReady(show){
 $('loadingTitle').textContent='遠征完成'
 $('loadingMessage').textContent='你的八年戰績已結算。'
 trackEnd();$('cancelMission').hidden=true;$('loadingSmall').textContent='樣本內練功區與樣本外實戰區的成績會並排顯示。';$('viewResult').hidden=false
 $('viewResult').onclick=show
 $('live').textContent='遠征完成，可以查看戰績。'
}
async function start(){
 if(busy)return
 const file=fileBank.get(market)
 if(!available()){lastError='這張地圖沒有涵蓋所選八年的起迄，請更換地圖。';return go('map')}
 busy=true;result=null;lastError='';const id=++token
 trackStart('fight',market);go('battle')
 try{
 const chosen=await loadBuiltin(file,id)
 if(id!==token)return
 const r=await compute(settings(),chosen,id)
 if(id!==token)return
 result=r;busy=false;identity();battleReady(()=>go('test'))
 }catch(e){
 if(id!==token)return
 busy=false;identity()
 worker?.terminate();worker=null
 $('loadingTitle').textContent='隊伍暫停前進'
 $('loadingMessage').textContent=String(e.message).slice(0,700)
 $('loadingLine').hidden=true;$('loadingSmall').textContent='調整資料或裝備後，就能再出發。';$('cancelMission').innerHTML=backArrow;$('cancelMission').className='secondary back-arrow';$('cancelMission').setAttribute('aria-label','返回營地');$('cancelMission').title='返回營地'
 }
}
async function cancel(){
 const wasBusy=busy;token++;busy=false
 if(native&&wasBusy){try{await req('stop','')}catch{}}
 if(!native){worker?.terminate();worker=null}
 go('camp')
}
let importQueue=[],importTotal=0,current=null
$('mapFiles').onchange=()=>{importQueue=[...$('mapFiles').files];importTotal=importQueue.length;$('mapFiles').value='';if(importTotal){lastError='';nextImport()}}
async function nextImport(){
 const file=importQueue.shift()
 if(!file){$('importer').close();return}
 current={file,code:QuestCSV.codeOf(file.name)}
 current.us=!/^\d/.test(current.code)
 $('importStep').textContent=importTotal>1?'第 '+(importTotal-importQueue.length)+' / '+importTotal+' 份':'載入行情'
 $('importTitle').textContent=file.name;$('importCode').value=current.code;$('importMarket').value=current.us?'us':'tw'
 $('importBody').innerHTML='<p>正在讀取…</p>';$('importOk').disabled=true
 if(!$('importer').open)$('importer').showModal()
 await new Promise(r=>setTimeout(r,30))
 try{
 if(file.size>150*1024**2)throw Error('檔案超過 150 MB，請縮短期間或改用較長的 K 棒。')
 const d=QuestCSV.decode(await file.arrayBuffer());current.encoding=d.encoding;current.table=QuestCSV.table(d.text);current.map={...current.table.map}
 }catch(e){current.fatal=e.message}
 checkImport()
}
function checkImport(){
 const c=current;c.out=null;let error=c.fatal||''
 if(!error)try{c.out=QuestCSV.convert(c.table,c.map,{us:c.us})}catch(e){error=e.message}
 const o=c.out,m=o?.meta,fit=m&&fitsPeriod(m),pick=c.table?'<details class="import-map" '+(o?'':'open')+'><summary>欄位對應'+(o?'（已自動辨認，可修改）':'')+'</summary><div>'+QuestCSV.FIELDS.map(([k,n])=>'<label>'+n+'<select data-field="'+k+'"><option value="">（沒有）</option>'+c.table.header.map((h,i)=>'<option value="'+i+'" '+(c.map[k]===i?'selected':'')+'>'+escapeHtml(h||'第 '+(i+1)+' 欄')+'</option>').join('')+'</select></label>').join('')+'</div></details>':''
 const d=dates()
 $('importBody').innerHTML=(error?'<p class="notice" role="alert">'+escapeHtml(error)+'</p>':'')
 +(m?'<p class="import-ok '+(fit?'':'short')+'">'+(fit?'✓ 讀取成功，可以出征。':'讀得到，但期間不足。需要涵蓋 '+d.a+' 到 '+d.testLast+'（前後可差 31 天）。')+'</p><dl class="import-facts"><div><dt>期間</dt><dd>'+m.start+' — '+m.end+'</dd></div><div><dt>K 棒</dt><dd>'+m.rows.toLocaleString()+' 筆，約 '+(m.minutes>=720?'日 K':m.minutes+' 分 K')+'</dd></div><div><dt>編碼</dt><dd>'+c.encoding+(m.aware?'，已換算成交易所時間':'')+'</dd></div></dl><div class="import-preview"><table><thead><tr>'+['時間','開','高','低','收'].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+o.preview.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+(o.warnings.length?'<ul class="import-warn">'+o.warnings.map(w=>'<li>'+escapeHtml(w)+'</li>').join('')+'</ul>':''):'')+pick
 $('importOk').disabled=!o
 $('importBody').querySelectorAll('[data-field]').forEach(x=>x.onchange=()=>{if(x.value==='')delete c.map[x.dataset.field];else c.map[x.dataset.field]=+x.value;checkImport()})
}
$('importMarket').onchange=()=>{current.us=$('importMarket').value==='us';if(current.table)checkImport()}
$('importSkip').onclick=()=>nextImport()
$('importer').oncancel=()=>{importQueue=[]}
/* 每個跳出的視窗右上角都有關閉按鈕，效果和按 Esc 相同。 */
for(const d of document.querySelectorAll('dialog')){
 const b=document.createElement('button');b.type='button';b.className='dlg-x';b.setAttribute('aria-label','關閉視窗');b.textContent='✕'
 b.onclick=()=>{if(d.dispatchEvent(new Event('cancel',{cancelable:true})))d.close()}
 const w=document.createElement('div');w.className='dlg-top';w.append(b);(d.id==='coach'?$('coachCard'):d).prepend(w)
}
$('importForm').onsubmit=e=>{
 e.preventDefault();if(!current?.out)return
 let code=$('importCode').value.toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,12)||'MYMAP'
 if(builtinMaps.has(code))code+='自備'
 fileBank.set(code,new File([current.out.csv],code+'.csv',{type:'text/csv'}));fileMeta.set(code,current.out.meta)
 market=code;region=regionOf();result=null;nextImport();go('map')
}
$('guideBtn').onclick=()=>$('guide').showModal()
$('missionEnd').onchange=()=>{
 const v=$('missionEnd').value
 if(!v||!Number.isFinite(Date.parse(v)))return
 if(busy){$('missionEnd').value=end;return}
 if(result&&!confirm('更改年代會清除這次戰績，需要重新出征。確定繼續？')){$('missionEnd').value=end;return}
 end=v;result=null
 if(['train','test'].includes(scene))go('gate');else if(scene==='gate'||scene==='map')render()
}


async function loadBuiltin(file,id,code=market){
 if(file)return file
 if(builtinCache.has(code))return builtinCache.get(code)
 const meta=builtinMaps.get(code)
 if(!meta)throw Error('找不到這張內建地圖。')
 const status=msg=>{if(id===token)sayStatus(msg)}
 status('正在讀取 '+code+' 的內建地圖…')
 const res=await fetch(meta.file)
 if(!res.ok)throw Error('內建地圖讀取失敗，請重試或使用本機版。')
 const packed=await res.blob()
 if(id!==token)return
 status('正在展開 '+code+' 的原始行情…')
 if(!('DecompressionStream' in window))throw Error('請使用新版 Chrome 或 Edge 載入壓縮地圖。')
 const raw=await new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
 if(raw.byteLength!==meta.bytes)throw Error('地圖資料未完整載入，請重試。')
 if(crypto.subtle){
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw))).map(b=>b.toString(16).padStart(2,'0')).join('')
 if(hash!==meta.sha256)throw Error('地圖資料校驗失敗，請重新載入。')
 }
 const data=new File([raw],meta.code+'.csv',{type:'text/csv'})
 if(id===token)builtinCache.set(meta.code,data)
 return data
}
async function loadCatalog(){
 try{
 const res=await fetch('maps.json')
 if(!res.ok)throw Error()
 const catalog=await res.json()
 if(!Array.isArray(catalog.items))throw Error()
 for(const item of catalog.items)builtinMaps.set(item.code,item)
 regions=Array.isArray(catalog.categories)?catalog.categories:[...new Set(catalog.items.map(i=>i.category))]
 /* 台灣市場永遠排第一個，其餘照原本順序。 */
 regions.sort((a,b)=>(b==='台灣市場')-(a==='台灣市場'))
 region=regionOf()
 catalogReady=true
 if(scene==='map'){render();identity()}
 }catch{
 catalogReady=true;catalogError='內建地圖目錄暫時無法載入，請重新整理或使用本機版。'
 if(scene==='map'){lastError=catalogError;render()}
 }
}
loadCatalog()

function showReward(kind,n){
 reward=''
 const no=n&&LEVEL[n].no,x={
 maps:{art:['日本市場','科技城市','石油之都','歐洲市場'].map(Art.region),title:'新地圖與參數掃描開啟',text:'你已完成 '+MAPS_AT+' 次出征！<br>現在可以前往其他 ETF 地圖，也能一次比較所有配置。',go:'前往新地圖',act:()=>{region=regionOf();go('map')}},
 levels:{art:[2,3,4,5].map(levelIcon),title:'第 II 關開啟',text:'有夥伴通過第 I 關了！<br>先選一位夥伴，帶他挑戰第 II 關。',go:'選擇夥伴',act:()=>toLevel(2,true)},
 minutes:{art:[levelIcon(5)],title:'分 K 開啟',text:'有夥伴完成第 V 關了！<br>現在可以用 15 到 240 分鐘的 K 棒出征，Aero 的訊號會多很多。',go:'前往參數掃描',act:()=>{if(!scanOpen())return go('role');openScan();scanEdit=true;picks.tfs=new Set(choices().tfs);scanScene()}},
 qscan:{art:[levelIcon(n||2)],title:'第'+no+'關參數掃描開啟',text:'你已手動完成第'+no+'關！<br>現在可以讓其他夥伴一次掃描這一關。',go:'開始參數掃描',act:()=>openQScan(n)}}[kind]
 $('rewardArt').innerHTML=x.art.join('');$('rewardTitle').textContent=x.title;$('rewardText').innerHTML=x.text
 $('rewardGo').textContent=x.go;
 const next=()=>{if(kind==='maps')setTimeout(maybeCoach,450)}
 $('rewardGo').onclick=()=>{$('reward').close();lastError='';x.act();next()}
 $('reward').oncancel=e=>{e.preventDefault();$('reward').close();next()}
 $('reward').showModal()
}
/* 參數掃描第一次開啟：背景變暗，箭頭指著按鈕的位置。看過一次就不再出現。 */
const maybeRules=()=>{if(rulesOpen()&&!unlockAll&&!save.coachedRules&&$('editRules')&&!document.querySelector('dialog[open]'))showCoach('rules')}
const maybeCoach=()=>{if(scanOpen()&&!unlockAll&&!save.coached&&!document.querySelector('dialog[open]'))showCoach()}
function showCoach(kind='scan'){
 const d=$('coach'),rules=kind==='rules',target=$(rules?'editRules':'scanBtn');if(d.open||!target||target.hidden||busy)return
 if(!rules)window.scrollTo({top:0,behavior:'instant'});else target.scrollIntoView({block:'nearest',behavior:'instant'})
 $('coachTitle').textContent=rules?'可以更改通關條件了！':'你已累積 '+SCAN_AT+' 次出征經驗！'
 $('coachText').innerHTML=rules?'每一項條件都能換成你自己的標準。<br>點擊下方亮起來的按鈕，試著調整。':'解鎖「參數掃描」，可以一次比較所有配置。<br>點擊上方亮起來的按鈕，開始使用。'
 $('coachHole').setAttribute('aria-label',rules?'更改通關條件':'打開參數掃描');$('coachArrow').classList.toggle('down',rules)
 const place=()=>{
 const r=target.getBoundingClientRect(),w=document.documentElement.clientWidth,mid=r.left+r.width/2,card=$('coachCard'),css=(id,o)=>{for(const k in o)$(id).style[k]=o[k]+'px'}
 css('coachHole',{left:r.left-10,top:r.top-5,width:r.width+20,height:r.height+10});css('coachArrow',{left:mid-36,top:rules?r.top-108:r.bottom+16})
 css('coachCard',{left:Math.max(12,Math.min(w-card.offsetWidth-12,mid-card.offsetWidth/2)),top:rules?Math.max(8,r.top-120-card.offsetHeight):r.bottom+128})
 }
 const end=open=>{removeEventListener('resize',place);d.close();save[rules?'coachedRules':'coached']=true;persist();if(open)rules?editRules(result):openScan();else if(!rules)setTimeout(maybeRules,450)}
 $('coachHole').onclick=()=>end(true);d.oncancel=e=>{e.preventDefault();end(false)}
 d.showModal();place();addEventListener('resize',place);$('coachHole').focus({preventScroll:true})
}

/* 角色介紹：規則與 engine/wfo_tw.py 相同。 */
const intro={
 Aero:{title:'均線策略',lead:'用兩條移動平均線判斷趨勢。快線反應近期價格，慢線代表較長的方向。',
 rules:[['出擊','EMA 20 由下往上穿越 EMA 50，下一根開盤進場。'],['收兵','EMA 20 由上往下穿越 EMA 50，下一根開盤出場。'],['撤退','價格跌到營地警戒距離，立刻出場。']],
 good:'一段明確、走得久的上漲趨勢。',bad:'來回盤整。兩條線反覆交叉，容易進場後很快又退出。',
 art:'<polyline points="10,120 45,128 80,118 115,124 150,98 185,104 220,72 255,80 290,48 325,56 360,30 395,44 430,34" stroke="#b9a87d"/><path d="M10 122Q110 132 170 102T300 58T430 38" stroke="#2f6a48" stroke-width="3"/><path d="M10 112Q130 122 220 98T430 58" stroke="#a5672f" stroke-width="3"/><circle cx="158" cy="108" r="8" stroke="#2f6a48" stroke-width="3"/><text x="158" y="140" text-anchor="middle">快線穿越慢線，出擊</text><text x="436" y="34" text-anchor="end" fill="#2f6a48" dy="-10">EMA 20</text><text x="436" y="80" text-anchor="end" fill="#a5672f">EMA 50</text>'},
 Breach:{title:'突破策略',lead:'價格在一個區間裡來回，先蓄力等待。站上區間最高點時，才發射。',
 rules:[['出擊','收盤價高於前 20 根 K 棒的最高價，下一根開盤進場。'],['收兵','獲利達到停損距離的 1.5 倍（1.5R），固定停利。'],['撤退','價格跌到營地警戒距離，立刻出場。']],
 good:'整理一段時間後，往上突破並延續。',bad:'假突破。價格剛站上高點又跌回區間。大行情來時，固定停利也會提早下車。',
 art:'<rect x="10" y="68" width="250" height="60" fill="#e6e2c4" stroke="none"/><path d="M10 68H430M10 128H260" stroke="#a5672f" stroke-width="2" stroke-dasharray="6 5"/><polyline points="10,110 40,82 70,118 100,78 130,122 160,86 190,114 220,80 250,98 280,56 310,64 345,34 380,42 420,20" stroke="#2f6a48" stroke-width="3"/><circle cx="276" cy="61" r="8" stroke="#2f6a48" stroke-width="3"/><text x="290" y="88">收盤突破，發射</text><text x="14" y="58" fill="#a5672f">前 20 根最高價</text>'},
 Orbit:{title:'布林通道',lead:'以均線為中心，上下各畫幾倍標準差當作通道。跌出下軌時，等價格回到中間。均線（MA）和標準差可以在營地調整。',
 rules:[['出擊','收盤價低於布林下軌，下一根開盤進場。'],['收兵','收盤價回到中軌以上，下一根開盤出場。'],['撤退','價格跌到營地警戒距離，立刻出場。']],
 good:'沒有明顯方向、來回震盪的行情。',bad:'一路往下的趨勢。價格可能貼著下軌繼續跌，遲遲不回來。',
 art:'<path d="M10 38Q120 20 220 42T430 34V112Q320 138 220 120T10 114Z" fill="#e6e2c4" stroke="none"/><path d="M10 38Q120 20 220 42T430 34M10 114Q120 134 220 120T430 112" stroke="#a5672f" stroke-width="2"/><path d="M10 76Q120 77 220 81T430 73" stroke="#8c7bb0" stroke-width="2" stroke-dasharray="6 5"/><polyline points="10,70 45,48 80,66 115,92 150,78 185,108 212,134 240,112 270,92 300,78 335,60 370,72 430,56" stroke="#2f6a48" stroke-width="3"/><circle cx="212" cy="134" r="8" stroke="#2f6a48" stroke-width="3"/><circle cx="300" cy="78" r="8" stroke="#8c7bb0" stroke-width="3"/><text x="228" y="148">跌出下軌，出擊</text><text x="312" y="96">回到中軌，收兵</text>'}}
function showIntro(k){
 const x=intro[k],r=roles[k]
 $('introBody').innerHTML='<div class="intro-head">'+sprite(k,'happy')+'<div><p class="eyebrow">'+k+'</p><h2>'+x.title+'</h2><p>'+x.lead+'</p></div></div><svg class="intro-art" viewBox="0 0 440 156" role="img" aria-label="'+x.title+'示意圖"><g fill="none" stroke-linejoin="round" stroke-width="2">'+x.art.replaceAll('<text ','<text stroke="none" font-size="14" ').replace(/<text (?![^>]*fill=)/g,'<text fill="#4a4a36" ')+'</g></svg><dl class="intro-rules">'+x.rules.map(([a,b])=>'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>').join('')+'<div><dt>擅長</dt><dd>'+x.good+'</dd></div><div><dt>弱點</dt><dd>'+x.bad+'</dd></div></dl><p class="intro-foot">三位角色都只做多。示意圖不是真實行情。</p><div class="dialog-actions"><button type="button" class="secondary" id="introClose">關閉</button><button type="button" class="primary" id="introPick">選擇 '+r.job+'</button></div>'
 $('introClose').onclick=()=>$('intro').close();$('introPick').onclick=()=>{$('intro').close();role=k;result=null;render();identity();still()}
 $('intro').showModal()
}
/* 版面外殼：標題在上、按鈕在下，中間才捲動。桌機整頁不需要捲動。 */
let shellKey='',shellTop=0
function shell(){
 const sc=$('stage').firstElementChild;if(!sc?.classList.contains('scene')||sc.querySelector(':scope > .scene-body'))return
 const body=document.createElement('div'),head=sc.querySelector(':scope > .scene-heading'),foot=[...sc.querySelectorAll(':scope > .scene-actions, :scope > .quest-pick')].at(-1)
 body.className='scene-body'
 /* 搬動節點會讓游標離開輸入框，搬完放回去。 */
 const at=sc.contains(document.activeElement)?document.activeElement:null,sel=at?.type==='text'?at.selectionStart:null
 for(const el of [...sc.children])if(el!==head&&el!==foot)body.append(el)
 if(head)head.after(body);else sc.prepend(body)
 if(at&&at!==document.activeElement){at.focus({preventScroll:true});if(sel!==null)at.setSelectionRange(sel,sel)}
 const key=[scene,scene==='quest'?quest?.id+'/'+quest?.n+'/'+quest?.step:scene==='qscan'?qs.n+!!qs.running+!!qs.out:''].join()
 if(key===shellKey)body.scrollTop=shellTop;else{shellKey=key;shellTop=0}
 body.onscroll=()=>{shellTop=body.scrollTop}
}
new MutationObserver(shell).observe($('stage'),{childList:true})
