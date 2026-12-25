/* 參數掃描：一張地圖，比較角色 × 出征頻率 × 警戒距離，通關的配置可一次收入團隊。 */
'use strict'
let scanRole='',scanAtr=0,scanBB='',scanEdit=false,scan=null,scanBusy=false,scanView='test',scanPick=null,scanSaved=null,scanRunning=null
/* 勾選狀態。地圖預設只選目前這張，其他全選。 */
const picks={maps:new Set(),roles:new Set(Object.keys(roles)),tfs:new Set(Object.keys(tfNames)),stops:new Set(Array.from({length:11},(_,i)=>String(1+i*.5))),atrs:new Set(['14']),mas:new Set(['20']),sds:new Set(['2'])}
const choices=()=>({maps:scanGroups().flatMap(g=>g[1]),roles:Object.keys(roles),tfs:Object.keys(tfNames).filter(tfOpen),stops:Array.from({length:11},(_,i)=>String(1+i*.5)),atrs:ATRS.map(String),mas:BB_DAYS.map(String),sds:BB_WIDTHS.map(String)})
const scanGroups=()=>(mapsOpen()?[...shownRegions(),OWN].map(r=>[r,mapsIn(r)]):[['初始地圖',FIRST_MAPS],[OWN,mapsIn(OWN)]]).map(([r,l])=>[r,l.filter(m=>available(m))]).filter(g=>g[1].length)
const chosen=k=>choices()[k].filter(v=>picks[k].has(v))
const SCAN_MAX=400000,mage=()=>picks.roles.has('Orbit')
/* 布林通道的組合只有魔法師要算。 */
const perMap=()=>(chosen('roles').length-mage()+(mage()?chosen('mas').length*chosen('sds').length:0))*chosen('tfs').length*chosen('stops').length*chosen('atrs').length
const scanKey=r=>r.role+'|'+r.tf+'|'+r.stop+'|'+atrOf(r)+'|'+bbKey(r)
let scanFrom='role'
/* 換過地圖後戰績已清除，就回到地圖，不回到空白戰績。 */
const backTo=t=>['train','test'].includes(t)&&!result?'map':t==='gate'&&!available()?'map':t
function openScan(){
 if(busy||!scanOpen()||scene==='scan')return
 scanFrom=scene==='quest'||scene==='qscan'?'team':scene==='team'?teamBack:scene==='battle'?(result?'test':'gate'):scene
 scanSaved=null;lastError='';if(!role&&scanFrom!=='role')role='Aero'
 if(!chosen('maps').length&&available())picks.maps.add(market)
 go('scan')
 const first=$('pickMaps').querySelector('.tick input:checked');if(first)$('pickMaps').scrollTop=first.getBoundingClientRect().top-$('pickMaps').getBoundingClientRect().top-90
}
const scanOptions=(x,r)=>({role:r.role,market:x.market,stop:r.stop,atr:atrOf(r),...bbPart(r),tf:r.tf,end:scan.end})
function scanMember(x,r,name){
 const m=x.market
 return {id:Date.now().toString(36)+Math.random().toString(36).slice(2,8),name,role:r.role,market:m,mapName:mapName(m),region:regionOf(m),stop:r.stop,atr:atrOf(r),...bbPart(r),tf:r.tf,end:scan.end,own:!builtinMaps.has(m),joined:new Date().toLocaleDateString('sv-SE'),currency:x.currency,train:r.train,test:r.test,line:r.line}
}
const passes=x=>x.rows.filter(r=>r.passed)
/* 勾選區 */
const tick=(k,v,label)=>'<label class="tick"><input type="checkbox" data-pick="'+k+'" value="'+escapeHtml(v)+'" '+(picks[k].has(v)?'checked':'')+'><span>'+label+'</span></label>'
const pickHead=(k,title)=>'<div class="pick-head"><h2>'+title+'</h2><span data-count="'+k+'"></span><div><button type="button" data-all="'+k+'">全選</button>/<button type="button" data-none="'+k+'">全不選</button></div></div>'
function scanForm(){
 const c=choices(),off=scanBusy?'disabled':''
 return '<section class="parchment scan-setup"><div class="scan-form"><fieldset '+off+' aria-label="地圖">'+pickHead('maps','地圖')+'<div class="pick-maps" id="pickMaps">'+scanGroups().map(([r,l])=>'<label class="pick-region"><input type="checkbox" data-region-pick="'+escapeHtml(r)+'"><span>'+escapeHtml(r)+' <small>'+l.length+' 張</small></span></label><div class="ticks">'+l.map(m=>tick('maps',m,'<b>'+escapeHtml(m)+'</b>'+escapeHtml(mapName(m)))).join('')+'</div>').join('')+'</div></fieldset><div class="scan-side"><fieldset '+off+' aria-label="角色">'+pickHead('roles','角色')+'<div class="ticks">'+c.roles.map(k=>tick('roles',k,roles[k].job)).join('')+'</div></fieldset><fieldset '+off+' aria-label="出征頻率">'+pickHead('tfs','出征頻率')+'<div class="ticks">'+c.tfs.map(k=>tick('tfs',k,tfNames[k])).join('')+'</div>'+'</fieldset><fieldset '+off+' aria-label="警戒距離">'+pickHead('stops','警戒距離（ATR 倍數）')+'<div class="ticks">'+c.stops.map(k=>tick('stops',k,k+'<em class="unit"> 倍</em>')).join('')+'</div></fieldset><fieldset '+off+' aria-label="ATR 天數">'+pickHead('atrs','ATR 天數')+'<div class="ticks">'+c.atrs.map(k=>tick('atrs',k,k)).join('')+'</div></fieldset><div class="bb-picks" id="bbPicks"><fieldset '+off+' aria-label="布林均線期數">'+pickHead('mas','布林均線')+'<div class="ticks">'+c.mas.map(k=>tick('mas',k,k)).join('')+'</div></fieldset><fieldset '+off+' aria-label="布林標準差倍數">'+pickHead('sds','標準差')+'<div class="ticks">'+c.sds.map(k=>tick('sds',k,k)).join('')+'</div></fieldset></div></div></div></section>'
}
function countPicks(){
 const c=choices()
 for(const k of Object.keys(picks))document.querySelector('[data-count="'+k+'"]').textContent='已選 '+chosen(k).length+' / '+c[k].length
 for(const [r,l] of scanGroups()){const box=[...document.querySelectorAll('[data-region-pick]')].find(b=>b.dataset.regionPick===r),n=l.filter(m=>picks.maps.has(m)).length;box.checked=n===l.length;box.indeterminate=n>0&&n<l.length}
 const maps=chosen('maps').length,n=maps*perMap(),lack=[['maps','地圖'],['roles','角色'],['tfs','出征頻率'],['stops','警戒距離'],['atrs','ATR 天數'],...(mage()?[['mas','布林均線'],['sds','標準差']]:[])].filter(([k])=>!chosen(k).length).map(x=>x[1])
 $('bbPicks').hidden=!mage();document.querySelector('.scan-form').classList.toggle('with-bb',mage());const over=!lack.length&&n>SCAN_MAX
 $('scanSum').innerHTML=over?'<b>共 '+n.toLocaleString()+' 組，太多了</b><small>一次最多 '+SCAN_MAX.toLocaleString()+' 組，請減少地圖或設定。</small>':lack.length?'請至少勾選一項'+lack.join('、'):'<b>共 '+n.toLocaleString()+' 組配置</b><small>'+maps+' 張地圖，每張 '+perMap()+' 組'+(maps>5?'。地圖較多，需要等一段時間，可隨時停止並保留已完成的結果。':'')+'</small>'
 $('scanGo').disabled=!scanBusy&&(!n||over)
}
/* 結果區 */
function scanTables(x){
 const at=new Map(x.rows.map(r=>[scanKey(r),r]))
 const who=scan.roles.includes(scanRole)?scanRole:scan.roles.reduce((a,b)=>passes(x).filter(r=>r.role===b).length>passes(x).filter(r=>r.role===a).length?b:a)
 const bbs=who==='Orbit'?scan.mas.flatMap(a=>scan.sds.map(b=>({role:who,ma:a,sd:b}))):[],bn=b=>passes(x).filter(r=>r.role===who&&bbKey(r)===bbKey(b)).length,bb=bbs.find(b=>bbKey(b)===scanBB)||bbs.reduce((a,b)=>a&&bn(a)>=bn(b)?a:b,null)
 const hit=a=>passes(x).filter(r=>r.role===who&&atrOf(r)===a&&(!bb||bbKey(r)===bbKey(bb))).length,days=scan.atrs.includes(scanAtr)?scanAtr:scan.atrs.reduce((a,b)=>hit(b)>hit(a)?b:a)
 return '<div class="scan-tabs" role="group" aria-label="角色">'+scan.roles.map(k=>'<button data-who="'+k+'" aria-pressed="'+(k===who)+'">'+roles[k].job+'<small>'+passes(x).filter(r=>r.role===k).length+' 組通關</small></button>').join('')+(bbs.length>1?'<label class="bb-pick">布林通道<select id="scanBB">'+bbs.map(b=>'<option value="'+bbKey(b)+'" '+(b===bb?'selected':'')+'>'+b.ma+' 期・'+b.sd+' 倍（'+bn(b)+' 組通關）</option>').join('')+'</select></label>':'')+'</div>'+(scan.atrs.length>1?'<div class="scan-tabs atr-tabs" role="group" aria-label="ATR 天數"><span>ATR 天數</span>'+scan.atrs.map(a=>'<button data-days="'+a+'" aria-pressed="'+(a===days)+'">'+a+'<small>'+hit(a)+' 組</small></button>').join('')+'</div>':'')+[who].map(who=>'<h3 class="scan-role" hidden>'+sprite(who)+who+' ・ '+roles[who].job+'<small>通關 '+passes(x).filter(r=>r.role===who).length+' 組</small></h3><div class="scan-table"><table><thead><tr><th scope="col">出征頻率</th>'+scan.stops.map(s=>'<th scope="col">'+s+' 倍</th>').join('')+'</tr></thead><tbody>'+scan.tfs.map(tf=>'<tr><th scope="row">'+tfNames[tf]+'</th>'+scan.stops.map(s=>{
 const r=at.get(scanKey({role:who,tf,stop:s,atr:days,...bb}));if(!r)return '<td>—</td>'
 const v=r[scanView].sharpe,ok=scanView==='test'?scan.rules.bench?.test.sharpe??.5:1
 return '<td><button class="'+(r.passed?'pass':!(v>=0)?'bad':v>=ok?'mid':'')+'" data-cell="'+scanKey(r)+'" aria-pressed="'+(scanPick===scanKey(r))+'" aria-label="'+tfNames[tf]+'，'+s+' 倍 ATR，夏普 '+format(v)+(r.passed?'，通關':'')+'">'+format(v)+'</button></td>'
 }).join('')+'</tr>').join('')+'</tbody></table></div>').join('')
}
function freshPasses(){
 const have=new Set(save.members.map(memberKey))
 return scan.maps.flatMap(x=>passes(x).filter(r=>!have.has(memberKey(scanOptions(x,r)))).map(r=>[x,r]))
}
function scanResult(){
 const x=scan.maps.find(m=>m.market===scan.show)||scan.maps[0]
 const failed=scan.failed.length?'<p class="notice">'+scan.failed.length+' 張地圖無法掃描　'+scan.failed.map(f=>escapeHtml(f[0]+'：'+f[1])).join('　')+'</p>':''
 if(!x)return failed
 const all=scan.maps.reduce((n,m)=>n+m.rows.length,0),pass=scan.maps.reduce((n,m)=>n+passes(m).length,0),r=x.rows.find(y=>scanKey(y)===scanPick)
 const seg=s=>'夏普 '+format(s.sharpe)+'，最大損失 '+format(s.mdd,1)+'%，出擊 '+s.trades+' 次'
 const list=scan.maps.length>1?'<div class="scan-list" id="scanList"><table><thead><tr><th scope="col">地圖</th>'+scan.roles.map(k=>'<th scope="col">'+roles[k].job+'</th>').join('')+'<th scope="col">通關合計</th></tr></thead><tbody>'+[...scan.maps].sort((a,b)=>passes(b).length-passes(a).length).map(m=>{const p=passes(m);return '<tr class="'+(m===x?'on':'')+'"><td><button data-show="'+escapeHtml(m.market)+'" aria-pressed="'+(m===x)+'"><b>'+escapeHtml(m.market)+'</b> '+escapeHtml(mapName(m.market))+'</button></td>'+scan.roles.map(k=>'<td>'+p.filter(y=>y.role===k).length+'</td>').join('')+'<td class="sum">'+p.length+'</td></tr>'}).join('')+'</tbody></table></div>':''
 return failed+'<section class="parchment scan-out '+(list?'':'single')+'" id="scanOut"><p class="scan-total">'+(scan.stopped?'已停止，保留完成的 '+scan.maps.length+' 張地圖。':'')+'比較了 '+all.toLocaleString()+' 組配置，'+pass.toLocaleString()+' 組通關。'+(list?'點選地圖可以看細節。':'點選格子可以看完整成績。')+'</p>'+list+'<div class="scan-main"><div class="scan-top"><h2>'+escapeHtml(x.market)+' ・ '+escapeHtml(mapName(x.market))+'</h2><div class="scan-view" role="group" aria-label="顯示成績"><button type="button" class="rules-btn" id="rulesBtn">通關條件</button><button data-view="train" aria-pressed="'+(scanView==='train')+'">練功區</button><button data-view="test" aria-pressed="'+(scanView==='test')+'">實戰區</button></div></div>'+scanTables(x)
 +'<div class="scan-key"><span>格子裡是<b>'+(scanView==='test'?'實戰區':'練功區')+'的夏普值</b></span><span><i style="background:#2f6a48"></i>通關</span><span><i style="background:#dde5c3"></i>夏普達標，其他條件未過</span><span><i style="background:#eee4c7"></i>夏普未達標</span><span><i style="background:#ecd6c3"></i>夏普為負</span>'+(x.skipped.length?'<span>— 行情無法合成這個頻率</span>':'')+'</div>'
 +(r?'<div class="scan-pick" aria-live="polite"><b>'+r.role+' ・ '+gearOf(r)+' ・ '+tfNames[r.tf]+(r.passed?' ・ 通關':'')+'</b><span>練功　'+seg(r.train)+'</span><span>實戰　'+seg(r.test)+'</span>'+(r.reasons.length?'<span>未通過　'+r.reasons.map(escapeHtml).join('、')+'</span>':'')+'</div>':'')
 +'</div></section>'
}
/* 結果頁底部的按鈕列 */
function scanFoot(){
 const pass=scan.maps.reduce((n,m)=>n+passes(m).length,0),fresh=freshPasses().length
 return '<div class="scene-actions scan-start"><button class="secondary" id="scanBack">返回冒險</button><button class="secondary" id="scanAgain">重新勾選</button><p><b>'+(!pass?'這次沒有通關的配置':fresh?'通關配置 '+fresh+' 組'+(fresh<pass?'尚未儲存':''):'通關配置都已在團隊中')+'</b><small>'+(!storageOK?'瀏覽器空間不足，未能保存。請先匯出團隊，或復原後減少地圖。':pass?'大量配置中挑出的成績容易偏樂觀，優先看周圍也通關的格子。':'換一張地圖，或換一位角色再試試。')+'</small></p>'+'<button class="primary" id="scanSave" '+(fresh?'':'disabled')+'>一鍵儲存全部通關</button>'+'</div>'
}
function scanProg(){
 const p=scanRunning
 return '<p>第 '+(p.done+1)+' / '+p.total+' 張　<b>'+escapeHtml(p.market)+' '+escapeHtml(mapName(p.market))+'</b></p>'+batchBar(p.done,p.total)+'<small id="loadingMessage" role="status">準備行情資料…</small>'+(p.left?'<small>　大約還要 '+p.left+'</small>':'')
}
const scanWait=()=>'<section class="parchment scan-wait">'+Art.arenas(scan.roles)+'<div id="scanProg">'+scanProg()+'</div></section>'
/* 儲存後直接回到勾選頁，上方留一行結果，可以復原。離開這一頁就不再顯示。 */
const savedBar=()=>scanSaved?'<div class="saved-bar" role="status"><b>✓ 已儲存 '+scanSaved.ids.length+' 位夥伴到我的團隊</b>'+(storageOK?'':'<span>瀏覽器空間不足，未能保存。請先匯出團隊。</span>')+'<button class="secondary" id="scanUndo">復原</button><button class="secondary" id="scanTeam">查看我的團隊</button></div>':''
function scanScene(){
 if(scan&&!scanBusy&&!scanEdit&&scan.maps.length){
 $('stage').innerHTML='<div class="scene">'+heading('參數掃描','掃描結果','深綠色是通關的配置，點選格子可以看完整成績。')+scanResult()+scanFoot()+'</div>'
 $('scanBack').onclick=()=>{lastError='';go(backTo(scanFrom))};$('scanAgain').onclick=()=>{scanEdit=true;scanScene()}
 return bindResult()
 }
 $('stage').innerHTML='<div class="scene">'+(!scanBusy&&scanSaved?savedBar():heading('參數掃描','一次比較所有配置','勾選地圖、角色和裝備，看看哪些組合真的站得住。'))+(scanBusy?scanWait():scanForm())+notice()+(scan?.failed.length&&!scanBusy&&!scan.maps.length?scanResult():'')+'<div class="scene-actions scan-start"><button class="secondary" id="scanBack" '+(scanBusy?'disabled':'')+'>返回冒險</button>'+(scanBusy?'':'<button class="secondary" id="scanRules">通關條件</button>')+'<p id="scanSum"></p><button class="'+(scanBusy?'danger':'primary')+'" id="scanGo">'+(scanBusy?'停止掃描':'開始掃描')+'</button></div></div>'
 if(scanBusy){$('scanGo').onclick=stopScan;return}
 bindSaved();countPicks();$('scanRules').onclick=()=>showRules()
 document.querySelectorAll('[data-pick]').forEach(b=>b.onchange=()=>{picks[b.dataset.pick][b.checked?'add':'delete'](b.value);countPicks()})
 const setAll=(k,values,on)=>{for(const v of values)picks[k][on?'add':'delete'](v);document.querySelectorAll('[data-pick="'+k+'"]').forEach(b=>{b.checked=picks[k].has(b.value)});countPicks()}
 document.querySelectorAll('[data-all]').forEach(b=>b.onclick=()=>setAll(b.dataset.all,choices()[b.dataset.all],true))
 document.querySelectorAll('[data-none]').forEach(b=>b.onclick=()=>{picks[b.dataset.none].clear();setAll(b.dataset.none,[],false)})
 document.querySelectorAll('[data-region-pick]').forEach(b=>b.onchange=()=>setAll('maps',scanGroups().find(g=>g[0]===b.dataset.regionPick)[1],b.checked))
 $('scanGo').onclick=()=>scanBusy?stopScan():runScan()
 $('scanBack').onclick=()=>{lastError='';go(backTo(scanFrom))}
 bindResult()
}
function redrawResult(){
 const a=document.activeElement?.dataset||{},top=$('scanList')?.scrollTop||0
 scanScene();still();if($('scanList'))$('scanList').scrollTop=top
 for(const k of ['cell','view','show','who','days'])if(a[k])[...document.querySelectorAll('[data-'+k+']')].find(b=>b.dataset[k]===a[k])?.focus({preventScroll:true})
}
function bindSaved(){
 if($('scanUndo'))$('scanUndo').onclick=()=>{const ids=new Set(scanSaved.ids);save.members=save.members.filter(m=>!ids.has(m.id));scan=scanSaved.scan;scanSaved=null;scanEdit=false;persist();scanScene()}
 if($('scanTeam'))$('scanTeam').onclick=()=>{const ids=new Set(scanSaved.ids),best=save.members.filter(m=>ids.has(m.id)).sort(sorts[0][1])[0];openTeam(best?.id)}
}
function bindResult(){
 if(!$('scanOut'))return
 if($('rulesBtn'))$('rulesBtn').onclick=()=>showRules(null,true)
 const all=(k,f)=>document.querySelectorAll('[data-'+k+']').forEach(b=>b.onclick=()=>{f(b.dataset[k]);redrawResult()})
 all('view',v=>{scanView=v});all('cell',k=>{scanPick=k});all('show',m=>{scan.show=m;scanPick=null});all('who',k=>{scanRole=k;scanPick=null});if($('scanBB'))$('scanBB').onchange=e=>{scanBB=e.target.value;scanPick=null;redrawResult();$('scanBB').focus({preventScroll:true})};all('days',k=>{scanAtr=+k;scanPick=null})
 if($('scanSave'))$('scanSave').onclick=()=>{
 const taken=new Set(save.members.map(m=>m.name)),list=freshPasses().map(([x,r])=>{const name=freeName(r.role,taken);taken.add(name);return scanMember(x,r,name)})
 save.members.push(...list);persist()
 scanSaved={ids:list.map(m=>m.id),scan};scan=scanPick=null;scanScene();$('scanTeam').focus({preventScroll:true})
 }
}
async function runScan(){
 if(busy||!chosen('maps').length||!perMap())return
 const list=chosen('maps'),id=++token,began=Date.now()
 busy=scanBusy=true;lastError='';scanSaved=scanPick=null;scanEdit=false;scanRole='';scanAtr=0;scanBB=null
 scan={rules:ruleOptions(end),maps:[],failed:[],roles:chosen('roles'),tfs:chosen('tfs'),stops:chosen('stops').map(Number),atrs:chosen('atrs').map(Number),mas:chosen('mas').map(Number),sds:chosen('sds').map(Number),end,show:null,stopped:false}
 scanRunning={done:0,total:list.length,market:list[0],left:''}
 identity();scanScene()
 for(const [i,m] of list.entries()){
 const sec=i?(Date.now()-began)/i*(list.length-i)/1000:0
 scanRunning={done:i,total:list.length,market:m,left:!i?'':sec<60?Math.max(5,Math.ceil(sec/5)*5)+' 秒':Math.ceil(sec/60)+' 分鐘'}
 if(i)$('scanProg').innerHTML=scanProg()
 const cached=builtinCache.has(m)
 try{
 const file=await loadBuiltin(fileBank.get(m),id,m);if(id!==token)return
 const r=await compute({...marketOptions(m),mode:'scan',roles:scan.roles,tfs:scan.tfs,stops:scan.stops,atrs:scan.atrs,...(scan.mas.length&&scan.sds.length?{mas:scan.mas,sds:scan.sds}:{})},file,id);if(id!==token)return
 scan.maps.push({market:m,rows:r.rows,skipped:r.skipped,currency:r.currency})
 }catch(e){if(id!==token)return;scan.failed.push([m,String(e.message).slice(0,120)])}
 if(!cached)builtinCache.delete(m)
 }
 endScan()
}
function endScan(){
 busy=scanBusy=false;scanRunning=null
 scan.show=[...scan.maps].sort((a,b)=>passes(b).length-passes(a).length)[0]?.market
 if(!scan.maps.length&&!scan.failed.length)scan=null
 identity();scanScene()
 $('live').textContent=scan?'掃描完成，'+scan.maps.reduce((n,x)=>n+passes(x).length,0)+' 組通關。':'已停止掃描。'
}
async function stopScan(){
 token++;scan.stopped=true
 if(native){try{await req('stop','')}catch{}}else{worker?.terminate();worker=null}
 endScan()
}
/* 第 II 關之後，那一關的掃描開啟後，掃描的是目前那一關。 */
$('scanBtn').onclick=()=>scene==='quest'&&levelScanOpen(quest.n)?openQScan(quest.n):scene==='qscan'?openQScan(qs.n):openScan()
