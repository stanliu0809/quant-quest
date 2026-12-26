/* 第 II 到第 V 關：帶著第 I 關通關的夥伴，先練功選設定，鎖定後才揭曉實戰，最後決定保留或拿掉。 */
'use strict'
const LEVEL={
 1:{no:' I ',name:'三大策略',aim:'選角色、地圖和裝備，前四年練功，後四年實戰。',icon:'<path d="M30 8l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1Z"/>'},
 2:{no:' II ',name:'交易時間',part:'time',icon:'<circle cx="30" cy="27" r="18"/><path d="M30 15v12l8 5"/>',aim:'試著限制出征時間，看看是否真的有幫助。',text:'先看沒有任何限制的戰績，再逐一加入時間限制比較。限制只管什麼時候可以進場，出場不受影響。',motto:'有證據才保留，沒有幫助就拿掉。',plain:'不加時間限制'},
 3:{no:' III ',name:'出場管理',part:'tools',icon:'<path d="M14 46V9M14 10h30l-7 9 7 9H14"/>',aim:'比較不同收兵方式，能不能改善戰績。',text:'先一次試一種工具。確認效果後，可以從不同工具各選一項，試算組合。R 是進場時的停損距離，賺到 1R 就是獲利等於停損距離。',motto:'收兵太早，也可能錯過後面的收穫。',plain:'照原本規則收兵'},
 4:{no:' IV ',name:'市場環境判斷',part:'regime',icon:'<circle cx="26" cy="23" r="14"/><path d="M36 33l13 13M19 24l5 5 9-11"/>',aim:'找出適合出場的戰況，美股還可以避開重大事件。',text:'ADX 看趨勢強不強，EMA 看長期方向。門檻只差一點，戰績可能差很多，要連同附近的設定一起看，不能只挑最好看的那一個。',motto:'找到適合的戰況，也要確認判斷方式夠穩定。',plain:'不看戰況，有訊號就出征'},
 5:{no:' V ',name:'多商品風控',part:'risk',icon:'<path d="M22 12h16l-4 8h-8ZM26 20Q10 32 14 44q16 5 32 0 4-12-12-24"/><path d="M30 27v13M25 31h8q3 3-3 3t-3 4h8"/>',aim:'控制每次承擔的風險，並讓同一位夥伴同時在三到五張地圖出征。',text:'可以同時跑三到五張地圖，資金平均分配。營地警戒距離決定價格走到哪裡要停損。單次出征預算決定這筆交易預計承擔多少資金風險。預算越小，買的張數越少。',motto:'提高風險可能增加獲利，也會放大損失，不能只看最後賺多少。',plain:'每次用全部資金'},
 6:{no:' VI ',name:'C-BOT 全境指揮官',aim:'Aero、Breach、Orbit 各選一位，組成漲跌不同步的軍隊。',icon:'<path d="M30 47V7M30 8h15l-5 6 5 6H30M14 47V17M14 18h11M46 47V26M46 27h9l-4 4 4 4h-9M14 18h-9l4 4-4 4h9"/><path d="M8 47h44"/>'}}
const LAST=5
/* 每一關開始前的關卡說明：這一關回測的目的。 */
const GOALS={
 1:'讓每個機器人運作起來，進行第一次誠實的測試，找到預設策略有效的市場和時間範圍。',
 2:'讓每個機器人更聰明地判斷何時進行交易，並用它從未見過的數據來證明這一點。',
 3:'改進每個機器人退出交易的方式。',
 4:'教導每個機器人只在適當的市場條件下進行交易，並在重大新聞發佈時退出交易。',
 5:'每個機器人同時在多個市場運行，並遵守自營公司的風險規則：一天內損失不得超過 4%，總損失不得超過 8%。',
 6:'將這三種策略結合起來，形成一個超級機器人 Trinity，它可以根據每個市場的當前情緒選擇合適的策略。'}
let briefed=0
/* 換到另一關時先跳出說明，關掉就開始。同一關換夥伴不重複顯示。回傳 true 表示已經代為執行 next。 */
function briefing(n,next){
 if(briefed===n)return false
 briefed=n;next();showBrief(n,true);return true
}
/* 盡量在標點後換行，不拆開詞語。 */
const clauses=t=>t.split(/(?<=[，：])/).map(x=>'<span>'+x+'</span>').join('')
function showBrief(n,start){
 const L=LEVEL[n],d=$('brief');if(d.open)return
 $('briefBody').innerHTML='<span class="brief-mark">'+levelIcon(n)+'</span><p class="eyebrow">第'+L.no+'關</p><h1 id="briefTitle">'+L.name+'</h1><h2>回測的目的</h2><p class="brief-goal">'+clauses(GOALS[n])+'</p><p class="brief-task"><b>這一關要做的事</b>'+clauses(L.aim)+'</p>'+(start?'<div class="welcome-actions"><button type="button" class="primary" id="briefGo" autofocus>開始第'+L.no+'關</button></div>':'')
 if(start)$('briefGo').onclick=()=>d.close()
 d.onclose=()=>setTimeout(maybeCoach,300)
 d.showModal()
}
let quest=null,questBack='team'
const levelIcon=n=>'<svg viewBox="0 0 60 52" aria-hidden="true">'+LEVEL[n].icon+'</svg>'
/* 每完成一關進化一次，最多四次。 */
const formOf=m=>doneLevels(m).length
const doneLevels=m=>[2,3,4,5].filter(n=>m.quest?.[n]?.done)
const nextLevel=m=>2+doneLevels(m).length
function cfgOf(m,below=99){const c={};for(const n of [2,3,4,5])if(n<below&&m.quest?.[n]?.done&&m.quest[n].kept&&Object.keys(m.quest[n].patch||{}).length)c[LEVEL[n].part]=m.quest[n].patch;return c}
/* 目前成績＝最近一次保留設定後的成績，沒有保留過就是第 I 關成績。 */
function nowOf(m,below=99){const kept=[5,4,3,2].find(n=>n<below&&m.quest?.[n]?.done&&m.quest[n].kept);return kept?m.quest[kept].after:m}
const keptLabels=m=>[2,3,4,5].flatMap(n=>m.quest?.[n]?.done&&m.quest[n].kept?m.quest[n].labels:[])
function openQuest(id,n){
 const m=save.members.find(x=>x.id===id);if(busy||!m||!levelsOpen())return
 n=Math.min(n||nextLevel(m),nextLevel(m),LAST)
 if(!m.quest?.[n]?.done&&briefing(n,()=>openQuest(id,n)))return
 if(!['quest','qscan','review','army','report'].includes(scene))questBack=scene
 quest={id,n,step:m.quest?.[n]?.done?'view':'train',train:null,picks:{},maps:[],combo:null,multi:null,battle:null,redo:false}
 quest.maps=[...(m.quest?.[n]?.maps||[])]
 quest.picks=picksOf(m,n)
 lastError='';go('quest');if(quest.step==='train')questLoad()
}
/* 畫面先列出可選的設定，練功成績算好後再填進去。 */
const isUS=m=>!!(m.own&&fileMeta.get(m.market)?.us)
const toolset=(m,n)=>TOOLSETS.sets[TOOLSETS.index[[isUS(m)?'us':'tw',n,m.role,m.tf].join('|')]]||[]
/* 已完成的關卡，從存檔的設定找回當時按下的按鍵。舊版設定沒有對應按鍵時回傳空的。 */
function picksOf(m,n){
 const q=m.quest?.[n],p=q?.kept?q.patch:null,out={};if(!p)return out
 for(const f of toolset(m,n))for(const o of f.options)if(Object.entries(o.patch).every(([k,v])=>Array.isArray(v)?p[k]?.includes(v[0]):p[k]===v))out[o.slot||f.slot]=o.id
 return out
}
async function questLoad(){
 const q=quest;if(!toolset(questMember(),q.n).length)return
 const r=await questRun('train');if(!r||quest!==q)return
 q.train=r;if(!picked().every(findOption))q.picks={}
 questScene();still();autoCombo()
}
const questMember=()=>save.members.find(m=>m.id===quest?.id)
function questOptions(m,phase,extra={}){return {market:m.market,end:m.end,role:m.role,tf:m.tf,stop:m.stop,atr:atrOf(m),...bbPart(m),...ruleOptions(m.end),...(m.own?{us:!!fileMeta.get(m.market)?.us}:{sourceMinutes:5}),mode:'campaign',level:quest.n,phase,cfg:cfgOf(m,quest.n),...extra}}
async function questRun(phase,extra){
 const m=questMember();lastError=''
 if(m.own&&!fileBank.has(m.market)){lastError='請先到地圖頁重新載入 '+m.market+' 的行情，再帶 '+m.name+' 繼續。';questScene();return null}
 busy=true;const id=++token,before=quest.step;quest.step=phase==='battle'?'wait':before;quest.wait=phase;quest.from=before;/* 試算組合很快，畫面只更新數字，不讓整頁閃動。 */
 if(phase!=='combo')identity();questScene();if(quest.step===before)still()
 try{
 const file=await loadBuiltin(fileBank.get(m.market),id,m.market);if(id!==token)return null
 const r=await compute(questOptions(m,phase,extra),file,id);if(id!==token)return null
 busy=false;if(phase!=='combo')identity();return r
 }catch(e){
 if(id!==token)return null
 busy=false;worker?.terminate();worker=null;quest.step=before;lastError=String(e.message).slice(0,300);identity();questScene();return null
 }
}
async function questCancel(){
 token++;busy=false
 if(native){try{await req('stop','')}catch{}}else{worker?.terminate();worker=null}
 quest.step=quest.from;identity();questScene()
}
/* ---------- 畫面零件 ---------- */
/* 最上方的關卡列：每一頁都看得到。還沒有夥伴加入時，第 II 關之後是鎖住的。 */
const LOCK='<svg class="lock" viewBox="0 0 20 24" aria-hidden="true"><path d="M5 11V7a5 5 0 0 1 10 0v4" fill="none"/><rect x="3" y="11" width="14" height="11" rx="2"/></svg>'
function levelState(n){
 const here=scene==='quest'?quest?.n:scene==='qscan'?qs.n:['army','report'].includes(scene)?6:['team','scan','review'].includes(scene)?0:1,on=n===here,m=scene==='quest'?questMember():scene==='review'?reviewMember():null
 if(n===1)return {on,done:!on&&!!save.members.length,note:on?'進行中':save.members.length?'✓ 完成':'可挑戰',act:on?null:()=>{const next=()=>{lastError='';go(backTo(homeScene))};if(!briefing(1,next))next()}}
 if(n>LAST){
 const k=veterans().length
 return k?{on,done:!on&&!!save.armies.length,note:save.armies.length?'✓ 已獲徽章':k+' 位可編隊',act:scene==='army'?null:openArmy}:{locked:1,note:'未開啟',tip:'<b>C-BOT 全境指揮官</b>至少一位夥伴完成第 I 到第 V 關，就會開啟。'}
 }
 if(!levelsOpen())return {locked:1,note:'未解鎖',tip:'通過第 I 關，把第一位夥伴加入我的軍隊，就能解鎖。'}
 const prev='第'+LEVEL[n-1].no+'關'
 if(m){
 const done=!!m.quest?.[n]?.done
 return n>nextLevel(m)?{locked:1,note:'未開啟',tip:'完成'+prev+'，'+escapeHtml(m.name)+'就能前往。'}:{on,done,note:!done?'進行中':m.quest[n].kept?'✓ 完成':'✓ 維持原樣',act:()=>openQuest(m.id,n)}
 }
 const w=waiting(n)
 if(scene==='qscan'&&levelScanOpen(n))return {on,note:w.length+' 位待練',act:()=>{qs.out=null;openQScan(n)}}
 return w.length||save.members.some(x=>x.quest?.[n]?.done)?{done:!w.length,note:w.length?w.length+' 位待練':'✓ 完成',act:()=>toLevel(n)}:{locked:1,note:'尚無夥伴',tip:'還沒有夥伴走到這一關。先帶一位完成'+prev+'。'}
}
/* 先到我的軍隊選夥伴。已經在軍隊頁選好合適的夥伴時，直接帶他前往。 */
function toLevel(n,choose){
 const sel=!choose&&scene==='team'&&save.members.find(m=>m.id===unit&&nextLevel(m)>=n);if(sel)return openQuest(sel.id,n)
 const best=l=>[...l].sort((a,b)=>sharpeOf(b)-sharpeOf(a))[0],m=best(waiting(n))||best(save.members.filter(x=>x.quest?.[n]?.done))
 if(m){openTeam(m.id);message('先選一位夥伴，再按下方的「'+(nextLevel(m)>LAST?'回顧關卡':'前往第'+LEVEL[nextLevel(m)].no+'關')+'」。')}
}
function levelBar(){
 const bar=$('levels'),tip=$('levelTip'),focus=bar.contains(document.activeElement)?document.activeElement.dataset.level:0,hide=()=>{tip.hidden=true}
 hide()
 bar.innerHTML=[1,2,3,4,5,6].map(n=>{const s=levelState(n);return '<div class="lvl"><button type="button" data-level="'+n+'" class="'+(s.on?'on':s.locked?'locked':s.done?'done':'')+'" '+(busy?'disabled ':'')+(s.on?'aria-current="step" ':'')+(s.locked?'aria-disabled="true" aria-describedby="levelTip"':'')+'>'+levelIcon(n)+'<b>第'+LEVEL[n].no+'關<small>'+(s.locked?LOCK:'')+s.note+'</small></b><span>'+LEVEL[n].name+'</span></button><button type="button" class="lvl-help" data-help="'+n+'" aria-label="第'+LEVEL[n].no+'關的說明" title="關卡說明">?</button></div>'}).join('')
 bar.querySelectorAll('[data-help]').forEach(b=>b.onclick=()=>showBrief(+b.dataset.help))
 bar.querySelectorAll('[data-level]').forEach(b=>{
 const s=levelState(+b.dataset.level)
 const show=()=>{
 if(!s.tip)return
 tip.innerHTML='<p>'+s.tip+'</p>'+(s.count?'<div><span class="stamps" aria-hidden="true">'+Array.from({length:LEVELS_AT},(_,i)=>'<i class="'+(i<save.members.length?'on':'')+'"></i>').join('')+'</span>目前 '+Math.min(LEVELS_AT,save.members.length)+' / '+LEVELS_AT+' 位</div>':'')
 tip.hidden=false
 const r=b.getBoundingClientRect(),w=tip.offsetWidth;tip.style.top=r.bottom+9+'px';tip.style.left=Math.max(8,Math.min(document.documentElement.clientWidth-w-8,r.left+r.width/2-w/2))+'px'
 }
 b.onmouseenter=b.onfocus=show;b.onmouseleave=b.onblur=hide
 b.onclick=()=>{if(s.act)s.act();else show()}
 })
 if(focus)bar.querySelector('[data-level="'+focus+'"]').focus({preventScroll:true})
 const now=bar.querySelector('.on');if(now)bar.scrollLeft=now.parentElement.offsetLeft-(bar.clientWidth-now.offsetWidth)/2
}
function questWho(m){
 const kept=keptLabels(m)
 return '<section class="parchment quest-who">'+sprite(m.role,'ready',formOf(m))+'<div><b>'+escapeHtml(m.name)+'</b><span>'+m.role+'</span></div><p>'+escapeHtml(m.market)+' '+escapeHtml(m.mapName)+'　'+gearOf(m)+'　'+tfNames[m.tf]+(m.role==='Breach'?'　1.5R 停利':'')+(kept.length?'<br><em>已帶上　'+kept.map(escapeHtml).join('、')+'</em>':'')+'</p>'+(levelScanOpen(quest.n)?'<button class="secondary" id="questScan" '+(busy?'disabled':'')+'>參數掃描</button>':'<span></span>')+'<button class="secondary" id="questSwap" '+(busy?'disabled':'')+'>換一位夥伴</button></section>'
}
const four=x=>[['夏普值',format(x.sharpe)],['最大跌幅 MDD',format(x.mdd,1)+'%'],['CAGR',format(x.cagr,1)+'%'],['進場次數',x.trades+' 次']]
const stats=x=>'<dl class="quest-stats">'+four(x).map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'
/* 每兩個交易日以上的夥伴，第 II 關沒有設定可選。 */
function questNone(m){
 return '<section class="parchment quest-brief"><div><h2>這一關沒有設定可選</h2><p>'+escapeHtml(m.name)+'的出征頻率是 '+tfNames[m.tf]+'，沒有盤中時段或單日可以選，用原本的參數前進。</p></div><div><h2>目前的練功戰績</h2>'+stats(nowOf(m,quest.n).train)+'</div></section><div class="scene-actions"><button class="primary" id="questDrop">用原參數前往第'+LEVEL[quest.n+1].no+'關</button></div>'
}
const picked=()=>Object.values(quest.picks)
const families=()=>quest.train?.families||toolset(questMember(),quest.n)
function findOption(id){for(const f of families())for(const x of f.options)if(x.id===id)return {f,x}}
function questTrain(){
 const m=questMember();return toolset(m,quest.n).length?choicePanel(m):questNone(m)
}
/* 選好設定就自動算出練功成績，出征後再和不加濾網的成績並列。view 是回顧，參數鎖住不能改。 */
const MINS=[15,30,45,60,90,120],slotOf=id=>{const o=findOption(id);return o.x.slot||o.f.slot}
const clock=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0')
/* 這位夥伴真正可以進場的時間點。 */
/* 選的條件互相矛盾，沒有任何進場機會時，回傳說明。 */
function blocked(m){
 const p=quest.picks
 if(quest.n===2){const t=entryTimes(m);if(t&&!t.length)return '這樣就沒有可以進場的時間了，請放寬其中一項。'}
 if(quest.n===4&&p.adxhi&&p.adxlo&&+p.adxhi.slice(1)>=+p.adxlo.slice(1))return '沒有任何 ADX 能同時高於 '+p.adxhi.slice(1)+' 又低於 '+p.adxlo.slice(1)+'，請放寬其中一項。'
 if(quest.n===5&&quest.maps.length===1)return '多商品至少要三張地圖，請再選一張。'
 return ''
}
function entryTimes(m){
 if(!/^\d+$/.test(m.tf))return null
 const us=isUS(m),[a,b]=us?[570,960]:[540,810],s=+(quest.picks.start||'s0').slice(1),e=+(quest.picks.stop||'e0').slice(1),out=[]
 for(let t=a;t<b;t+=+m.tf)if(t>=a+s&&(!e||t<b-e))out.push(clock(t))
 return out
}
/* 多商品：同一位夥伴、同一組參數，資金平均分給三到五張地圖。 */
const MORE=4,mapLabel=(m,l)=>'同時出征 '+[m.market,...l].join('、')
const setNames=m=>[...picked().map(i=>findOption(i).x.label),...(quest.maps.length?[mapLabel(m,quest.maps)]:[])]
const mapPool=m=>(m.own?[[OWN,[...fileBank.keys()].filter(k=>!builtinMaps.has(k)&&!!fileMeta.get(k)?.us===isUS(m))]]:shownRegions().map(r=>[r,mapsIn(r)])).map(([r,l])=>[r,l.filter(k=>k!==m.market&&available(k))]).filter(g=>g[1].length)
function mapBox(m,view){
 const l=quest.maps,pool=view?[]:mapPool(m),tick=k=>'<label class="tick'+(l.includes(k)?' on':'')+'"><input type="checkbox" data-multi="'+escapeHtml(k)+'" '+(l.includes(k)?'checked':'')+(view||!l.includes(k)&&l.length===MORE?' disabled':'')+'><span><b>'+escapeHtml(k)+'</b> '+escapeHtml(mapName(k))+'</span></label>'
 return '<section class="parchment time-card map-card"><h2>同時出征的地圖<small>'+(l.length?'共 '+(l.length+1)+' 張':'多商品')+'</small></h2><p class="hours calm">除了 '+escapeHtml(m.market)+'，再選二到四張，資金平均分配</p>'+(view?'<div class="map-pick">'+(l.length?l.map(tick).join(''):'<p class="time-note">這一關只在 '+escapeHtml(m.market)+' 出征。</p>')+'</div>':pool.length?'<div class="map-pick" id="mapPick" tabindex="0" aria-label="可以加選的地圖">'+[...(l.length?[['已選',l]]:[]),...pool.map(([r,k])=>[r,k.filter(x=>!l.includes(x))])].map(([r,k])=>'<h3>'+escapeHtml(r)+'</h3>'+k.map(tick).join('')).join('')+'</div>':'<p class="time-note">目前沒有其他地圖可以加選。'+(m.own?'先到地圖頁載入同一個市場的行情。':'')+'</p>')+'<p class="time-note">單日損失超過 '+FIRM.day+'%，或總損失超過 '+FIRM.low+'%，就沒有通過。</p></section>'
}
/* 第 V 關自營公司的兩條線，和 engine/campaign.py 的 firm 是同一套規則，要一起改。 */
const FIRM={day:4,low:8},firmWhy=(a,b)=>[['樣本內練功區',a],['樣本外實戰區',b]].flatMap(([t,x])=>[...(x.day>FIRM.day?[t+'單日損失超過 '+FIRM.day+'%']:[]),...(x.low>FIRM.low?[t+'總損失超過 '+FIRM.low+'%']:[])])
/* 練功證據，門檻和引擎的 evidence 相同。 */
function multiProof(x,y){
 const up=x.sharpe-y.sharpe;if(up>=-.05&&x.mdd<=y.mdd*.8)return {ok:true,why:''}
 return up<.15?{ok:false,why:'夏普值提高不到 0.15'}:x.cagr<y.cagr-.2?{ok:false,why:'CAGR 下降太多'}:x.mdd>y.mdd+1?{ok:false,why:'最大跌幅變大'}:{ok:true,why:''}
}
/* 每張地圖各算八年，再把每日淨值合併成一個帳戶。 */
async function questMulti(m,maps){
 const patch=Object.assign({},...picked().map(i=>findOption(i).x.patch)),probe={...m,quest:{...m.quest,5:{done:true,kept:true,patch,maps}}},id=++token
 busy=true;lastError='';quest.wait='multi';quest.from=quest.step;identity()
 let failed;try{failed=await loadCurves([probe],id,(k,i,n)=>{const el=$('loadingMessage');if(el)el.textContent='正在計算 '+k+'（'+(i+1)+' / '+n+'）'})}catch(e){if(id!==token)return null;failed=[String(e.message)]}
 if(id!==token)return null;busy=false;identity()
 const e=curveBank.get(curveKey(probe));if(!e){lastError=(failed?.[0]||'有一張地圖無法計算').slice(0,300);return null}
 const C=calendar(m.end),t=soloOf(probe).map(x=>zoneBank.get(curveKey(x))),spread=(a,b,n)=>Array.from({length:n},(_,i)=>Math.round(e[a+Math.round(i*(b-a-1)/(n-1))]*1e6))
 const zone=(z,a,b)=>{const s=j=>t.reduce((v,x)=>v+x[z][j],0);return {...zoneStats(e,C,a,b),trades:s(0),pf:!s(0)?null:s(2)>0?s(1)/s(2):s(1)>0?9999:0,gain:(e[b-1]/e[a]-1)*100}}
 const train=zone(0,0,C.b),test=zone(1,C.b,C.n)
 return {train,test,curves:[spread(0,C.b,240),spread(C.b,C.n,240)],line:[...spread(0,C.b,40),...spread(C.b,C.n,40)],...multiProof(train,quest.train.base)}
}
function choicePanel(m,view){
 const n=quest.n,q=m.quest?.[n],us=isUS(m),day=!/^\d+$/.test(m.tf),ids=picked(),times=n===2?entryTimes(m):null,empty=view?'':blocked(m)
 const many=n===5&&quest.maps.length>0,none=!ids.length&&!many,old=view&&q.kept&&none,wait=!view&&!quest.train,base=quest.train?.base||nowOf(m,n).train,one=!view&&!many&&ids.length===1?findOption(ids[0]).x:null
 const proof=one||(many?quest.multi:quest.combo),now=view||none||empty?null:proof?.train,same=one&&!wait&&one.same,computing=!view&&(busy||(many||ids.length>1)&&!proof&&!empty&&!lastError)
 /* 試過但沒有帶上的設定，回顧時用虛線框標示。 */
 const tried=new Set(view&&!q.kept?toolset(m,n).flatMap(f=>f.options).filter(o=>q.labels.includes(o.label)).map(o=>o.id):[])
 const btn=(id,on,text,label,off)=>'<button type="button" class="pickbtn'+(tried.has(id)?' tried':'')+'" id="t_'+id.replace('.','_')+'" data-time="'+id+'" aria-pressed="'+on+'" aria-label="'+label+'" '+(off||view?'disabled':'')+'><i aria-hidden="true">✓</i>'+text+'</button>'
 const bad=id=>{const o=findOption(id)?.x;return !o||!!quest.train&&!o.train}
 const mins=(k,slot,f)=>'<div class="minutes">'+MINS.map(n=>btn(k+n,quest.picks[slot]===k+n,n+' 分',f(n),k==='e'?day:bad(k+n))).join('')+'</div>'
 const change='樣本內夏普值 '+format(base.sharpe)+' → '+format(now?.sharpe)+'，最大跌幅 '+format(base.mdd,1)+'% → '+format(now?.mdd,1)+'%。'
 const names=view?(q.kept?q.labels:[]):setNames(m)
 const text=view?(quest.redo?'<b class="warn">'+(doneLevels(m).some(k=>k>n)?'後面關卡是接著這一關的設定做的，會一起重來。':'這一關的紀錄會清除，重新選參數。')+'</b>':q.kept?(old?'這是舊版的設定，現在沒有對應的按鍵。':'這是已經帶上的設定。')+'實戰夏普值 '+format(nowOf(m,n).test.sharpe)+' → '+format(q.after.test.sharpe)+'。':(q.labels.length?'試過 '+q.labels.map(escapeHtml).join('、')+''+(tried.size?'（虛線框）':'')+'，沒有帶上。':'')+'這一關維持原樣。'):empty?empty:wait?(busy?'可以先選設定。<span id="loadingMessage">正在計算練功成績…</span>':'練功成績還沒算好。'):none?'至少選一項。出征後會和不加濾網的成績並列比較。':computing?'<span id="loadingMessage">正在計算練功成績…</span>':!now?'這組設定還沒算好。':same?'這項設定對這位夥伴沒有作用，成績和原本相同。':change+(proof.ok?'樣本內練功區有證據支持。':'練功證據不足（'+escapeHtml(proof.why)+'），仍可以出征當作實驗。')
 const R=[.5,1,1.5,2,2.5,3],trail=[3,4,5,6,8,10],six=(list,slot,p,unit,name)=>'<div class="minutes tall">'+list.map(v=>btn(p+v,quest.picks[slot]===p+v,v+unit,name+' '+v+unit,!findOption(p+v))).join('')+'</div>'
 const card=x=>'<section class="parchment time-card">'+x+'</section>',lv=[15,18,20,22,25,28,30]
 const adx=(p,slot,t)=>'<div class="minutes adx">'+lv.map(v=>btn(p+v,quest.picks[slot]===p+v,v,'ADX '+t+' '+v)).join('')+'</div>'
 const boxes=n===4?card('<h2>ADX 高於門檻<small>才進場</small></h2>'+adx('a','adxhi','高於')+'<h2 class="second">ADX 低於門檻<small>才進場</small></h2>'+adx('c','adxlo','低於')+'<p class="time-note">ADX 越大，趨勢越明顯，不分漲跌。</p>')
 +card('<h2>EMA 判斷</h2><p class="hours calm">股價大於 EMA 才進場，用這位夥伴的 K 棒</p><div class="minutes ema">'+[50,100,200].map(v=>btn('p'+v,quest.picks.ema==='p'+v,v+' EMA','股價大於 '+v+' EMA',bad('p'+v))).join('')+'</div><h2 class="second">大盤多頭排列</h2><div class="solo">'+btn('stack',quest.picks.stack==='stack','0050 多頭排列','0050 日 K 多頭排列',!findOption('stack'))+'</div><p class="stack-note">20EMA &gt; 50EMA &gt; 100EMA &gt; 200EMA</p><p class="time-note">只看 0050 的日 K，不受地圖和出征頻率影響。'+(bad('p200')?'這位夥伴的 K 棒數量不夠算較長的均線。':'')+'</p>')
 +card('<h2>重大事件避開</h2><p class="hours'+(us?' calm':'')+'">'+(us?'公布前出場，當天不進場':escapeHtml(m.market)+' 是台股行情，不適用')+'</p><div class="events">'+[['fomc','FOMC','利率決議'],['cpi','CPI','通膨數據'],['nfp','NFP','非農就業']].map(([k,t,s])=>btn('ev_'+k,quest.picks['ev_'+k]==='ev_'+k,t+'<small>'+s+'</small>','避開 '+t+' '+s,!us)).join('')+'</div><p class="time-note">'+(us?'公布日的前一根 K 棒用收盤價出場，含有公布日的 K 棒不進場，之後照原本的規則出征。':'這三項是美國的公布時間。載入美股的 CSV，並在匯入時選美股，就能使用。')+'</p>')
 :n===5?card('<h2>單次出征預算<small>Risk per trade</small></h2><p class="hours calm">碰到停損時，大約賠掉總資金的幾 %</p><div class="minutes risk">'+[1,1.5,2,2.5,3,3.5,4,4.5,5].map(v=>btn('k'+v,quest.picks.risk==='k'+v,v+'%','單次出征預算 '+v+'%')).join('')+'</div><p class="time-note">預算越小，買的張數越少。停損越遠，同樣的預算能買的張數也越少。</p>')
 +card('<h2>每日出征次數</h2><p class="hours calm">每日最多交易筆數</p><div class="minutes risk">'+[1,2,3,4,5].map(v=>btn('n'+v,quest.picks.count==='n'+v,v,'每日最多 '+v+' 筆',day)).join('')+'</div><p class="time-note">'+(day?'這位夥伴的出征頻率是 '+tfNames[m.tf]+'，一天最多進場一次，不需要這項。':'進場算一筆。當天達到上限後，就不再進場，已經出征的照原本規則收兵。')+'</p>')
 +mapBox(m,view)
 :n===3?'<section class="parchment time-card"><h2>保本令 R<small>見好就收</small></h2><p class="hours calm">賺到幾 R，就把停損移到進場價</p>'+six(R,'be','b','R','保本令')+'<p class="time-note">1R 是進場時的停損距離，這位夥伴是 <b>'+stopGear(m)+'</b>。</p>'+(m.role==='Breach'?'<p class="time-note">Breach 在 1.5R 就固定停利，更高的用不到。</p>':'')+'</section><section class="parchment time-card"><h2>移動停利<small>Trailstop</small></h2><p class="hours calm">從最高價往下幾倍 ATR 就收兵</p>'+six(trail,'trail','t',' 倍','移動停利')+'<p class="time-note">ATR 是當時的市場波動。波動變大，停利線離得較遠；波動變小，就跟得較近。</p></section>':'<section class="parchment time-card"><h2>進場時間</h2><p class="hours">'+(us?'美股交易時間 9:30 - 16:00':'台股交易時間 9:00 - 13:30')+'</p><h3>開盤後<small>幾分鐘才進場</small></h3>'+mins('s','start',n=>'開盤後 '+n+' 分才進場')+'<h2 class="second">停止時間</h2><h3>收盤前<small>幾分鐘不進場</small></h3>'+mins('e','stop',n=>'收盤前 '+n+' 分不進場')+'<p class="time-note">'+(day?'下一根 K 棒開盤後，等這段時間才進場，用不到停止時間。':empty?'<b>沒有可以進場的時間</b>':'每 '+m.tf+' 分鐘判斷一次，可進場時間 <b>'+(times.length>1?times[0]+' 到 '+times.at(-1):times[0])+'</b>')+'</p></section>'
 +'<section class="parchment time-card"><h2>星期幾可以交易</h2><p class="hours calm">綠色會交易，點成白色就不交易</p><div class="weekdays">'+[...'一二三四五'].map((c,i)=>btn('d'+i,!quest.picks['day'+i],'星期'+c,'星期'+c+'交易',!findOption('d'+i))).join('')+'</div><p class="time-note">'+(findOption('d0')?'遇到不交易的日子，訊號取消，不順延。':'這位夥伴的出征頻率超過一天，不能選星期。')+'</p></section>'
 return '<div class="time-grid'+(n<4?' two-box':'')+(view?' locked':'')+'">'+boxes+'</div>'
 +'<section class="parchment quest-pick" aria-live="polite"><div><b>'+(names.length?names.map(escapeHtml).join('　＋　'):view?'不加濾網':'還沒選設定')+'</b><p>'+text+'</p></div>'
 +(view?viewButtons(m):wait&&busy?'<button class="danger" id="questStop">取消</button><button class="primary" disabled>計算中</button>':wait||!none&&!empty&&!now&&!computing?'<button class="primary" id="questAgain">重新計算</button>':none?'<button class="primary" disabled>先選一項設定</button>':'<button class="primary" id="questReady" '+(empty||computing||!now||same?'disabled':'')+'>'+(computing&&!empty?'計算中':'選好了，準備出征')+'</button>')+'</section>'
}
/* 回顧某一關：顯示當時的參數，鎖住不能改，按下重新研究才能重選。 */
function questView(m){
 if(toolset(m,quest.n).length)return choicePanel(m,true)
 return '<section class="parchment quest-brief"><div><h2>這一關沒有設定可選</h2><p>'+escapeHtml(m.name)+'的出征頻率是 '+tfNames[m.tf]+'，這一關用原本的配置完成。</p></div><div><h2>練功戰績</h2>'+stats(nowOf(m,quest.n).train)+'</div></section><section class="parchment quest-pick"><div><b>不加濾網</b><p>這一關維持原樣。</p></div>'+viewButtons(m)+'</section>'
}
function viewButtons(m){
 const n=quest.n,next=n<LAST&&nextLevel(m)===n+1,redo=quest.redo?'確定重新研究？再按一次':'重新研究這一關'
 return '<button class="secondary" id="questReview">回顧關卡</button><button class="'+(next?'secondary':'primary')+'" id="questRedo">'+redo+'</button>'+(next?'<button class="primary" id="questNext">前往第'+LEVEL[n+1].no+'關</button>':'')
}
let comboTimer
/* 同時選了兩項以上，等手停下來再算一次。計算中又改選，算完會接著算新的。 */
function autoCombo(){
 clearTimeout(comboTimer);const q=quest
 const many=q.n===5&&q.maps.length>1,state=()=>[...picked(),'|',...q.maps].join()
 if(!many&&picked().length<2||blocked(questMember()))return
 comboTimer=setTimeout(async()=>{
 if(quest!==q||scene!=='quest'||q.step!=='train'||busy||!q.train||state()===q.ready)return
 const key=state(),r=many?await questMulti(questMember(),[...q.maps]):await questRun('combo',{picks:picked()});if(quest!==q)return
 if(state()!==key){lastError='';questScene();still();return autoCombo()}
 if(r){q[many?'multi':'combo']=r;q.ready=key}questScene();still()
 },350)
}
function pickTime(id){
 const p=quest.picks
 {
 const s=slotOf(id)
 if(p[s]===id)delete p[s]
 else if(s.startsWith('day')&&Object.keys(p).filter(k=>k.startsWith('day')).length===4){lastError='一週至少要留一天可以交易。';questScene();still();return}
 else p[s]=id
 }
 lastError='';quest.combo=quest.multi=quest.ready=null;questScene();still();autoCombo()
}
function pickMulti(k){
 const l=quest.maps,i=l.indexOf(k);if(i<0){if(l.length<MORE){l.push(k);l.sort()}}else l.splice(i,1)
 lastError='';quest.combo=quest.multi=quest.ready=null;questScene();still();autoCombo()
}
/* 練功有證據、實戰沒變差、仍符合第 I 關條件，三項都成立才建議帶上。 */
function advice(){
 const b=quest.battle,x=b.after,y=b.before,pass=!x.reasons.length
 const better=+x.test.sharpe.toFixed(2)>=+y.test.sharpe.toFixed(2)||quest.n===5&&x.test.mdd<=y.test.mdd*.8&&x.test.sharpe>=y.test.sharpe-.05
 return {pass,better,keep:pass&&better&&quest.proof.ok}
}
function questGate(m){
 const names=setNames(m),no=LEVEL[quest.n].no
 return gatePanels(dates(m.end),'加上第'+no+'關的設定，再練一次。','同一組設定，接受實戰考驗。')+'<p class="verdict plain"><b>這次的設定</b>'+names.map(escapeHtml).join('　＋　')+'</p><div class="scene-actions">'+backBtn('questBack','返回選設定')+'<button class="secondary" id="rulesBtn">通關條件</button><button class="primary" id="questFight">⚔　開始挑戰</button></div>'
}
const questReport=()=>{const b=quest.battle,m=x=>({夏普值:x.sharpe,MDD:x.mdd,CAGR:x.cagr,交易次數:x.trades});return {options:quest.rules,segments:[{metrics:m(b.after.train),buyHold:{MDD:b.buyHoldTrain.mdd}},{metrics:m(b.after.test),buyHold:{夏普值:b.buyHold.sharpe,MDD:b.buyHold.mdd}}]}}
/* 不加濾網和加上濾網並列，兩區各一組。 */
function comparePanel(b){
 const rows=[['夏普值','sharpe',2,'',1],['最大跌幅 MDD','mdd',1,'%',-1],...(quest.n===5?[['單日最大損失','day',1,'%',-1],['總損失','low',1,'%',-1]]:[]),['CAGR','cagr',1,'%',1],['PF 獲利因子','pf',2,'',1],['進場次數','trades',0,' 次',0]]
 const val=(x,k,d,u)=>k==='pf'?pfText(x.pf):format(x[k],d)+u,cells=(z,[t,k,d,u,g])=>{const y=b.before[z],x=b.after[z],s=+((x[k]??0)-(y[k]??0)).toFixed(d)*g;return '<td>'+val(y,k,d,u)+'</td><td class="'+(s?s>0?'up':'down':'')+'">'+val(x,k,d,u)+'</td>'}
 const pair='<th scope="col">不加濾網</th><th scope="col">加上濾網</th>'
 return '<section class="parchment half compare-card"><h2>濾網有沒有幫助</h2><table><thead><tr class="zone"><td></td><th colspan="2" scope="colgroup">樣本內練功區</th><th colspan="2" scope="colgroup" class="te">樣本外實戰區</th></tr><tr><td></td>'+pair+pair+'</tr></thead><tbody>'+rows.map(x=>'<tr><th scope="row">'+x[0]+'</th>'+cells('train',x)+cells('test',x)+'</tr>').join('')+'</tbody></table><p class="compare-key"><i></i>走勢圖綠線加上濾網　<i class="old"></i>金線不加濾網</p></section>'
}
function questResult(m){
 const b=quest.battle,a=advice(),L=LEVEL[quest.n],five=quest.n===5,next=quest.n<LAST?'前往第'+LEVEL[quest.n+1].no+'關':'完成旅程',tries=m.quest?.[quest.n]?.tries||0,d=dates(m.end)
 const half=(z,i)=>{const x=b.after[z];return halfPanel({i,who:m.role,form:formOf(m),ok:i?a.pass:judgeRules(quest.rules,b.after.train,b.after.test,{train:b.buyHoldTrain,test:b.buyHold}).slice(0,2).every(y=>y.ok)&&!(five&&firmWhy(x,{}).length),period:i?[d.m,d.testLast]:[d.a,d.trainLast],x,line:b.after.curves[i],old:b.before.curves[i]})}
 const s='實戰夏普值 '+format(b.before.test.sharpe)+' → '+format(b.after.test.sharpe)
 const text=!a.pass?'<b>還差 '+b.after.reasons.length+' 項</b>'+b.after.reasons.map(escapeHtml).join('、')+'。這組設定不能帶往下一關。'
 :a.keep?'<b>✓ 第'+L.no+'關通關</b>加上設定後仍符合全部條件，'+s+'，建議帶著設定'+next+'。'
 :'<b>✓ 第'+L.no+'關通關</b>仍符合全部條件，但'+(!a.better?s+'，成績變差':'樣本內練功區證據不足（'+escapeHtml(quest.proof.why)+'）')+'，建議判定濾網無效。'
 const drop='判定濾網無效，用原參數'+next,take='帶上設定，'+next,btn=(id,t,on)=>'<button class="'+(on?'primary':'secondary')+'" id="'+id+'">'+t+'</button>'
 const main=btn('questDrop',drop,!a.keep)+(a.pass?btn('questKeep',take,a.keep):'')
 return '<div class="halves three compare">'+['train','test'].map(half).join('')+comparePanel(b)+'</div><p class="verdict '+(a.pass?'ok':'')+'">'+text+'</p>'+(b.after.test.halt?'<p class="notice">樣本外實戰區在 '+b.after.test.halt+' 碰到遠征損失上限，之後沒有再出征。</p>':'')+(tries>1?'<p class="next-hint"><span>這是第 '+tries+' 次用同一段實戰資料檢查這一關。看過結果再重選，實戰就不再是全新的考驗。</span></p>':'')
 +'<div class="scene-actions score-actions"><button class="secondary" id="questBack">重新選設定</button><button class="secondary" id="rulesBtn">通關條件</button>'+main+'</div>'
}
function questDone(m){
 const q=m.quest[quest.n],L=LEVEL[quest.n],x=nowOf(m,quest.n+1),last=quest.n===LAST
 return '<section class="parchment quest-done"><div class="evolve"><div>'+Art.hero(m.role,'ready','',quest.n-2)+'<span aria-hidden="true">➜</span>'+Art.hero(m.role,'happy','new',quest.n-1)+'</div><p>'+escapeHtml(m.name)+' 進化了！</p></div><div><p class="eyebrow">第'+L.no+'關完成</p><h2>'+L.motto+'</h2><p>'+(q.kept?'保留　'+q.labels.map(escapeHtml).join('、'):q.labels.length?'試過　'+q.labels.map(escapeHtml).join('、')+'，決定拿掉，維持原樣。':'比較後決定不加濾網，維持原樣。')+'</p>'+'<div class="quest-pair"><div><h3>樣本內練功區</h3>'+stats(x.train)+'</div><div><h3>樣本外實戰區</h3>'+stats(x.test)+'</div></div></div></section>'
 +'<div class="scene-actions"><button class="secondary" id="questRedo">'+(quest.redo?'確定重新研究？再按一次':'重新研究這一關')+'</button>'+(last?'<button class="secondary" id="questReview">回顧關卡</button><button class="secondary" id="questTeam">我的軍隊</button><button class="primary" id="questArmy">前往第 VI 關</button>':'<button class="primary" id="questNext">前往第'+LEVEL[quest.n+1].no+'關</button>')+'</div>'+(quest.redo&&doneLevels(m).some(n=>n>quest.n)?'<p class="caption">後面關卡是接著這一關的設定做的，會一起重來。</p>':'')
}
/* 就地更新：同一個畫面只改有變動的文字和屬性，不重建節點，所以不會閃。結構不同時回傳 false，改用整頁重畫。 */
function morph(a,b){
 if(a.nodeType!==b.nodeType||a.nodeName!==b.nodeName)return a.replaceWith(b.cloneNode(true))
 if(a.nodeType===3){if(a.data!==b.data)a.data=b.data;return}
 for(const x of [...a.attributes])if(!b.hasAttribute(x.name))a.removeAttribute(x.name)
 for(const x of b.attributes)if(a.getAttribute(x.name)!==x.value)a.setAttribute(x.name,x.value)
 if(a.nodeName==='INPUT')a.checked=b.checked
 const old=[...a.childNodes],now=[...b.childNodes]
 now.forEach((n,i)=>old[i]?morph(old[i],n):a.append(n.cloneNode(true)));old.slice(now.length).forEach(n=>n.remove())
}
const PARTS='.scene-heading,.quest-who,.notice,.time-grid,.quest-list,.quest-pick,.caption'
let patchKey=''
function patchScene(html){
 const key=[quest.id,quest.n,quest.step].join(),same=key===patchKey&&$('stage').querySelector('.quest-pick');patchKey=key;if(!same)return false
 const t=document.createElement('template');t.innerHTML=html
 const old=[...$('stage').querySelectorAll(PARTS)],now=[...t.content.querySelectorAll(PARTS)],kind=l=>l.map(x=>x.classList[x.classList.length-1]).join()
 if(kind(old)!==kind(now))return false
 now.forEach((n,i)=>morph(old[i],n));return true
}
function questScene(){
 const m=questMember();if(!m){quest=null;return openTeam()}
 const L=LEVEL[quest.n],y=quest.step,form=formOf(m),fid=document.activeElement?.id
 const html='<div class="scene'+(y==='result'?' fit':'')+'">'+heading('第'+L.no+'關',y==='gate'?'前四年練功，後四年實戰。':y==='result'?(advice().pass?'加上設定，也站得住。':'這組設定，還撐不過實戰。'):L.name,y==='gate'||y==='result'?L.name:L.aim)+questWho(m)+notice()
 +(y==='train'?questTrain():y==='view'?questView(m):y==='gate'?questGate(m):y==='wait'?Art.battle(m.role,form):y==='result'?questResult(m):questDone(m))+'</div>'
 if(y!=='train'&&y!=='view'||!patchScene(html))$('stage').innerHTML=html
 if($('questScan'))$('questScan').onclick=()=>openQScan(quest.n)
 $('questSwap').onclick=()=>openTeam(m.id)
 const showBattle=()=>{quest.step='result';questScene();window.scrollTo({top:0,behavior:'smooth'})}
 if(y==='wait'){
 $('loadingMessage').textContent='設定已鎖定，計算練功與實戰成績。'
 $('loadingSmall').textContent=picked().length?'不加濾網的成績也會一起計算，方便比較。':'不加濾網的成績也會一起計算，方便比較。'
 $('cancelMission').onclick=questCancel
 if(quest.battle&&!busy)battleReady(showBattle)
 }
 const on=(id,f)=>{if($(id))$(id).onclick=f}
 const top=()=>{questScene();window.scrollTo({top:0,behavior:'smooth'})}
 on('questAgain',()=>{if(quest.train){lastError='';questScene();autoCombo()}else questLoad()});on('questStop',async()=>{await questCancel();openTeam(m.id)})
 on('questReady',()=>{quest.step='gate';quest.battle=null;top()})
 on('questBack',()=>{quest.step='train';quest.battle=null;lastError='';top();if(!quest.train)questLoad()})
 on('rulesBtn',()=>showRules(y==='result'?questReport():null,false,quest.n))
 on('questFight',async()=>{
 const ids=picked(),many=quest.n===5&&quest.maps.length?quest.multi:null,one=!many&&ids.length===1?findOption(ids[0]).x:null,p=many||one||quest.combo
 quest.proof={ok:p.ok,why:p.why};quest.labels=setNames(m)
 quest.rules=ruleOptions(m.end);trackStart('quest',m.market,true);const r=await questRun('battle',{picks:ids});if(!r)return
 if(many){const {train,test,curves,line}=many;r.after={train,test,curves,line,reasons:[...judgeRules(quest.rules,train,test,{train:r.buyHoldTrain,test:r.buyHold}).filter(x=>!x.ok).map(x=>x.why),...firmWhy(train,test)]}}
 quest.battle=r;const q=questSlot(m);q.tries=(q.tries||0)+1;persist()
 battleReady(showBattle)
 })
 /* 前三關判定後直接前往下一關；第 V 關留在完成頁。 */
 const decide=kept=>{
 const b=quest.battle,q=questSlot(m),n=quest.n,maps=kept&&n===5&&quest.maps.length?[...quest.maps]:null,now={tries:q.tries||0,done:true,kept,labels:quest.labels||[],patch:kept?b.cfg[L.part]||{}:null,after:kept?{train:b.after.train,test:b.after.test,line:b.after.line}:null,...(maps?{maps}:{})}
 delete q.maps;Object.assign(q,now);finishLevel(n)
 if(n<LAST){openQuest(m.id,n+1);window.scrollTo(0,0)}else{quest.step='done';top()}
 }
 on('questKeep',()=>decide(true));on('questDrop',()=>decide(false))
 on('questNext',()=>openQuest(m.id,quest.n+1));on('questTeam',()=>openTeam(m.id));on('questArmy',openArmy);on('questReview',()=>openReview(m.id))
 on('questRedo',()=>{
 if(!quest.redo){quest.redo=true;const x=scrollY;questScene();still();window.scrollTo(0,x);$('questRedo').focus({preventScroll:true});return}
 for(const n of [2,3,4,5])if(n>=quest.n&&m.quest?.[n])m.quest[n]={tries:m.quest[n].tries||0,done:false}
 persist();openQuest(m.id,quest.n)
 })
 document.querySelectorAll('[data-multi]').forEach(b=>b.onchange=()=>{const at=$('mapPick').scrollTop,k=b.dataset.multi;pickMulti(k);$('mapPick').scrollTop=at;[...document.querySelectorAll('[data-multi]')].find(x=>x.dataset.multi===k)?.focus({preventScroll:true})})
 document.querySelectorAll('[data-time]').forEach(b=>b.onclick=()=>pickTime(b.dataset.time))
 if(fid&&$(fid)&&document.activeElement?.id!==fid)$(fid).focus({preventScroll:true})
}
/* ---------- 回顧關卡：每一關加了什麼，夏普值怎麼變 ---------- */
let reviewId=null
const reviewMember=()=>save.members.find(m=>m.id===reviewId)
function openReview(id){if(busy)return;reviewId=id;lastError='';go('review')}
/* 各關完成後的夏普值走勢。沒帶設定的關卡，數值和前一關相同。 */
function sharpeLine(m){
 const last=nextLevel(m)-1,pts=Array.from({length:last},(_,i)=>nowOf(m,i+2)),v=pts.flatMap(p=>[p.train.sharpe,p.test.sharpe]),lo=Math.min(...v),hi=Math.max(...v),pad=Math.max(.15,(hi-lo)*.18)
 const x=i=>90+i*180,y=s=>78-(s-lo+pad)/(hi-lo+2*pad)*64
 const line=(k,c,cls)=>'<g class="'+cls+'"><polyline points="'+pts.map((p,i)=>x(i)+','+y(p[k].sharpe).toFixed(1)).join(' ')+'" fill="none" stroke="'+c+'" stroke-width="2.5"/>'+pts.map((p,i)=>{const o=pts[i][k==='train'?'test':'train'].sharpe,up=p[k].sharpe>o||p[k].sharpe===o&&k==='test';return '<circle cx="'+x(i)+'" cy="'+y(p[k].sharpe).toFixed(1)+'" r="4.500" fill="'+c+'"/><text x="'+x(i)+'" y="'+(y(p[k].sharpe)+(up?-10:20)).toFixed(1)+'" text-anchor="middle" fill="'+c+'">'+format(p[k].sharpe)+'</text>'}).join('')+'</g>'
 return '<svg viewBox="0 0 900 112" role="img" aria-label="各關完成後的夏普值">'+Array.from({length:5},(_,i)=>'<line x1="'+x(i)+'" x2="'+x(i)+'" y1="6" y2="94" stroke="#d9cba8" stroke-dasharray="3 4"/><text x="'+x(i)+'" y="109" text-anchor="middle" class="'+(i<last?'':'off')+'">第'+LEVEL[i+1].no+'關'+(i?'':'　起點')+'</text>').join('')+line('train','#9a7426','tr')+line('test','#2c6a48','te')+'</svg>'
}
function reviewScene(){
 const m=reviewMember();if(!m)return openTeam()
 const end=nowOf(m),diff=(a,b,good,unit)=>{const d=+(b-a).toFixed(unit==='%'?1:2);return d?'<i class="'+(d*good>0?'up':'down')+'">'+(d>0?'＋':'−')+Math.abs(d).toFixed(unit==='%'?1:2)+'</i>':'<i>不變</i>'}
 const row=(t,a,b,k,good,digits,unit,big)=>'<div class="'+(big?'big':'')+'"><dt>'+t+'</dt><dd>'+(a[k].toFixed(digits)===b[k].toFixed(digits)?'':'<span>'+format(a[k],digits)+unit+' →</span> ')+'<b>'+format(b[k],digits)+unit+'</b>'+diff(a[k],b[k],good,unit)+'</dd></div>'
 const card=n=>{
 const q=m.quest?.[n],L=LEVEL[n],head='<header>'+levelIcon(n)+'<div><small>第'+L.no+'關</small><h2>'+L.name+'</h2></div>'
 if(!q?.done)return '<section class="parchment review-card todo">'+head+'</header><p class="review-set">還沒挑戰</p></section>'
 const a=nowOf(m,n),b=nowOf(m,n+1)
 return '<section class="parchment review-card '+(q.kept?'kept':'')+'">'+head+'<em>'+(q.kept?'✓ 帶上':'未添加')+'</em></header><p class="review-set">'+(q.kept?q.labels.map(escapeHtml).join('<br>'):'維持原樣'+(q.labels?.length?'<small>試過 '+q.labels.map(escapeHtml).join('、')+'</small>':''))+'</p><dl>'+row('實戰夏普值',a.test,b.test,'sharpe',1,2,'',1)+row('練功夏普值',a.train,b.train,'sharpe',1,2,'')+row('實戰最大跌幅 MDD',a.test,b.test,'mdd',-1,1,'%')+'</dl><button class="secondary" data-review="'+n+'">看這一關</button></section>'
 }
 $('stage').innerHTML='<div class="scene">'+heading('回顧關卡',escapeHtml(m.name)+' 的旅程','每一關加了什麼設定，夏普值怎麼變化。')+'<section class="parchment quest-who">'+sprite(m.role,'ready',formOf(m))+'<div><b>'+escapeHtml(m.name)+'</b><span>'+m.role+'</span></div><p>'+escapeHtml(m.market)+' '+escapeHtml(m.mapName)+'　'+gearOf(m)+'　'+tfNames[m.tf]+'</p><p class="review-sum">實戰夏普值　<span>'+format(m.test.sharpe)+' →</span> <b>'+format(end.test.sharpe)+'</b>'+diff(m.test.sharpe,end.test.sharpe,1,'')+'</p></section><div class="review-grid">'+[2,3,4,5].map(card).join('')+'</div><section class="parchment review-line"><h3>夏普值變化<span class="te">樣本外實戰區</span><span class="tr">樣本內練功區</span></h3>'+sharpeLine(m)+'</section><div class="scene-actions">'+backBtn('reviewBack','回到我的軍隊')+'</div></div>'
 document.querySelectorAll('[data-review]').forEach(b=>b.onclick=()=>openQuest(m.id,+b.dataset.review))
 $('reviewBack').onclick=()=>openTeam(m.id)
}
const still=()=>{$('stage').firstElementChild.style.animation='none'}
function questSlot(m){m.quest??={};return m.quest[quest.n]??={tries:0}}
identity();render();restore()
