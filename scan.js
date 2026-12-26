/* 參數掃描：一張地圖，比較角色 × 出征頻率 × 警戒距離，通關的配置可一次加入我的軍隊。 */
'use strict'
let scanRole='',scanAtr=0,scanBB='',scanEdit=false,scan=null,scanBusy=false,scanView='test',scanPick=null,scanSaved=null,scanRunning=null
/* 勾選狀態。地圖預設只選目前這張，其他全選。 */
const picks={maps:new Set(),roles:new Set(Object.keys(roles)),tfs:new Set(Object.keys(tfNames)),stops:new Set(Array.from({length:11},(_,i)=>String(1+i*.5))),atrs:new Set(['14']),mas:new Set(['20']),sds:new Set(['2'])}
const choices=()=>({maps:scanGroups().flatMap(g=>g[1]),roles:Object.keys(roles),tfs:Object.keys(tfNames).filter(tfOpen),stops:Array.from({length:11},(_,i)=>String(1+i*.5)),atrs:ATRS.map(String),mas:BB_DAYS.map(String),sds:BB_WIDTHS.map(String)})
const scanGroups=()=>(mapsOpen()?[...shownRegions(),OWN].map(r=>[r,mapsIn(r)]):[['初始地圖',FIRST_MAPS],[OWN,mapsIn(OWN)]]).map(([r,l])=>[r,l.filter(m=>available(m))]).filter(g=>g[1].length)
const chosen=k=>choices()[k].filter(v=>picks[k].has(v))
const SCAN_MAX=400000,mage=()=>picks.roles.has('Orbit')
/* 布林通道的組合只有 Orbit要算。 */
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
 scanRegion='';go('scan')
}
const scanOptions=(x,r)=>({role:r.role,market:x.market,stop:r.stop,atr:atrOf(r),...bbPart(r),tf:r.tf,end:scan.end})
function scanMember(x,r,name){
 const m=x.market
 return {id:Date.now().toString(36)+Math.random().toString(36).slice(2,8),name,role:r.role,market:m,mapName:mapName(m),region:regionOf(m),stop:r.stop,atr:atrOf(r),...bbPart(r),tf:r.tf,end:scan.end,own:!builtinMaps.has(m),joined:new Date().toLocaleDateString('sv-SE'),currency:x.currency,train:r.train,test:r.test,line:r.line||[]}
}
const passes=x=>x.rows.filter(r=>r.passed)
/* 勾選頁：左邊先選市場再勾地圖，右邊每一項一行。選取是綠色加打勾，沒選是白色。 */
let scanRegion=''
const pill=(k,v,label)=>'<label class="pill"'+(k==='maps'?' title="'+escapeHtml(v+' '+mapName(v))+'"':'')+'><input type="checkbox" data-pick="'+k+'" value="'+escapeHtml(v)+'" '+(picks[k].has(v)?'checked':'')+'><span>'+label+'</span></label>'
const allBtn=(k,label)=>'<button type="button" class="all-btn" data-toggle="'+k+'" aria-label="'+label+'，全選或全不選">全選</button>'
const optRow=(k,label,html)=>'<div class="opt-row" role="group" aria-label="'+label+'" data-row="'+k+'"><b>'+label+'</b><div class="opts">'+html+'</div>'+allBtn(k,label)+'</div>'
const regionMaps=()=>scanGroups().find(g=>g[0]===scanRegion)?.[1]||[]
function scanForm(){
 const c=choices(),groups=scanGroups();if(!groups.some(g=>g[0]===scanRegion))scanRegion=(groups.find(g=>g[1].some(m=>picks.maps.has(m)))||groups[0])[0]
 const row=(k,label,f=v=>v)=>optRow(k,label,c[k].map(v=>pill(k,v,f(v))).join(''))
 return '<section class="parchment setup"><div class="setup-maps"><h2><i>1</i>地圖<small data-count="maps"></small>'+allBtn('maps','全部地圖')+'</h2><div class="setup-pick"><div class="setup-regions" role="group" aria-label="市場">'+groups.map(([r,l])=>'<button type="button" data-region-tab="'+escapeHtml(r)+'" aria-pressed="'+(r===scanRegion)+'">'+escapeHtml(r)+'<small></small></button>').join('')+'</div><div class="setup-list"><div class="setup-tools"><b>'+escapeHtml(scanRegion)+'</b>'+allBtn('region',scanRegion)+'</div><div class="setup-ticks" id="pickMaps">'+regionMaps().map(m=>pill('maps',m,'<b>'+escapeHtml(m)+'</b>'+escapeHtml(mapName(m)))).join('')+'</div></div></div></div>'
 +'<div class="setup-side"><h2><i>2</i>角色與頻率</h2>'+row('roles','角色',k=>roles[k].job)+row('tfs','出征頻率',k=>tfNames[k])+'<h2><i>3</i>裝備</h2>'+row('stops','ATR 倍數')+row('atrs','ATR 天數')+'<div id="bbPicks">'+row('mas','布林均線',v=>v+'MA')+row('sds','標準差',v=>v+'倍')+'</div></div></section>'
}
function countPicks(){
 const c=choices(),full=(l,k)=>l.length>0&&l.every(v=>picks[k].has(v))
 document.querySelector('[data-count="maps"]').textContent='已選 '+chosen('maps').length+' / '+c.maps.length+' 張'
 document.querySelectorAll('[data-toggle]').forEach(b=>{const k=b.dataset.toggle;b.textContent=(k==='region'?full(regionMaps(),'maps'):full(c[k],k))?'全不選':'全選'})
 for(const [r,l] of scanGroups()){const b=[...document.querySelectorAll('[data-region-tab]')].find(b=>b.dataset.regionTab===r),n=l.filter(m=>picks.maps.has(m)).length;b.lastElementChild.textContent=n?n+' / '+l.length:l.length;b.classList.toggle('some',n>0)}
 const maps=chosen('maps').length,n=maps*perMap(),lack=[['maps','地圖'],['roles','角色'],['tfs','出征頻率'],['stops','ATR 倍數'],['atrs','ATR 天數'],...(mage()?[['mas','布林均線'],['sds','標準差']]:[])].filter(([k])=>!chosen(k).length).map(x=>x[1])
 $('bbPicks').hidden=!mage();const over=!lack.length&&n>SCAN_MAX
 $('scanSum').innerHTML=over?'<b>共 '+n.toLocaleString()+' 組，太多了</b><small>一次最多 '+SCAN_MAX.toLocaleString()+' 組，請減少地圖或設定。</small>':lack.length?'請至少勾選一項'+lack.join('、'):'<b>共 '+n.toLocaleString()+' 組配置</b><small>'+maps+' 張地圖，每張 '+perMap().toLocaleString()+' 組'+(maps>5?'。需要等一段時間，可隨時停止並保留結果。':'')+'</small>'
 $('scanGo').disabled=!scanBusy&&(!n||over)
}
/* 結果頁：左邊選地圖，右邊依序是角色與設定、成績表、選中那一格的完整成績。 */
let scanOnly=true
function scanFocus(x){
 const p=passes(x),n=f=>p.filter(f).length,top=(l,f)=>l.reduce((a,b)=>a!==null&&n(f(a))>=n(f(b))?a:b,null)
 const who=scan.roles.includes(scanRole)?scanRole:top(scan.roles,k=>r=>r.role===k)
 const bbs=who==='Orbit'?scan.mas.flatMap(a=>scan.sds.map(b=>({role:who,ma:a,sd:b}))):[],same=b=>r=>r.role===who&&bbKey(r)===bbKey(b),bb=bbs.find(b=>bbKey(b)===scanBB)||top(bbs,same)
 const at=a=>r=>r.role===who&&atrOf(r)===a&&(!bb||bbKey(r)===bbKey(bb)),days=scan.atrs.includes(scanAtr)?scanAtr:top(scan.atrs,at)
 return {who,bbs,bb,days,n,same,at}
}
function scanTables(x,f){
 const at=new Map(x.rows.map(r=>[scanKey(r),r])),{who,bbs,bb,days,n}=f
 return '<div class="res-bar"><div class="seg" role="group" aria-label="角色">'+scan.roles.map(k=>'<button data-who="'+k+'" aria-pressed="'+(k===who)+'">'+roles[k].job+'<small>'+n(r=>r.role===k)+'</small></button>').join('')+'</div>'
 +(scan.atrs.length>1?'<label>ATR 天數<select id="scanDays">'+scan.atrs.map(a=>'<option value="'+a+'" '+(a===days?'selected':'')+'>'+a+' 天（'+n(f.at(a))+' 組通關）</option>').join('')+'</select></label>':'')
 +(bbs.length>1?'<label>布林通道<select id="scanBB">'+bbs.map(b=>'<option value="'+bbKey(b)+'" '+(b===bb?'selected':'')+'>'+bbText([b.ma,b.sd])+'（'+n(f.same(b))+' 組通關）</option>').join('')+'</select></label>':'')
 +'<div class="seg view" role="group" aria-label="顯示成績"><button data-view="train" aria-pressed="'+(scanView==='train')+'">樣本內</button><button data-view="test" aria-pressed="'+(scanView==='test')+'">樣本外</button></div></div>'
 +'<div class="scan-table"><table><thead><tr><th scope="col">夏普值</th>'+scan.stops.map(s=>'<th scope="col">'+s+' 倍</th>').join('')+'</tr></thead><tbody>'+scan.tfs.map(tf=>'<tr><th scope="row">'+tfNames[tf]+'</th>'+scan.stops.map(s=>{
 const r=at.get(scanKey({role:who,tf,stop:s,atr:days,...bb}));if(!r)return '<td>—</td>'
 const v=r[scanView].sharpe,ok=judgeRules(scan.rules,r.train,r.test,x.hold)[scanView==='test'?2:0].ok
 return '<td><button class="'+(r.passed?'pass':!(v>=0)&&!ok?'bad':ok?'mid':'')+'" data-cell="'+scanKey(r)+'" aria-pressed="'+(scanPick===scanKey(r))+'" aria-label="'+tfNames[tf]+'，'+s+' 倍 ATR，夏普值 '+format(v)+(r.passed?'，通關':'')+'">'+format(v)+'</button></td>'
 }).join('')+'</tr>').join('')+'</tbody></table></div>'
}
function freshPasses(){
 const have=new Set(save.members.map(memberKey))
 return scan.maps.flatMap(x=>passes(x).filter(r=>!have.has(memberKey(scanOptions(x,r)))).map(r=>[x,r]))
}
function scanResult(){
 const failed=scan.failed.length?'<p class="notice">'+scan.failed.length+' 張地圖無法掃描　'+scan.failed.map(f=>escapeHtml(f[0]+'：'+f[1])).join('　')+'</p>':''
 if(!scan.maps.length)return failed
 const sorted=scan.maps.map(m=>[m,passes(m).length]).sort((a,b)=>b[1]-a[1]),won=sorted.filter(m=>m[1]),only=scanOnly&&won.length>0&&won.length<sorted.length,shown=only?won:sorted
 const x=(shown.find(([m])=>m.market===scan.show)||shown[0])[0],f=scanFocus(x),here=x.rows.filter(r=>r.role===f.who&&atrOf(r)===f.days&&(!f.bb||bbKey(r)===bbKey(f.bb)))
 /* 沒有點選時，先顯示這張表裡最好的一組：有通關的優先，再比樣本外夏普值。 */
 const r=here.find(y=>scanKey(y)===scanPick)||here.reduce((a,b)=>!a||b.passed-a.passed>0||b.passed===a.passed&&(b.test.sharpe??-9)>(a.test.sharpe??-9)?b:a,null);scanPick=r?scanKey(r):null
 const list=scan.maps.length>1?'<div class="res-maps"><div class="res-title"><h2>地圖</h2>'+(won.length&&won.length<sorted.length?'<label class="pill"><input type="checkbox" id="scanOnly" '+(only?'checked':'')+'><span>只看有通關</span></label>':'')+'</div><div class="land-list" id="scanList">'+shown.map(([m,n])=>'<button type="button" class="land'+(n?'':' none')+'" data-show="'+escapeHtml(m.market)+'" aria-pressed="'+(m===x)+'"><span><b>'+escapeHtml(m.market)+'</b>'+escapeHtml(mapName(m.market))+'</span><em>'+n+' 組</em></button>').join('')+'</div></div>':''
 const line=(t,s)=>'<tr><th scope="row">'+t+'</th><td>'+format(s.sharpe)+'</td><td>'+format(s.mdd,1)+'%</td><td>'+format(s.cagr,1)+'%</td><td>'+pfText(s.pf)+'</td><td>'+s.trades+' 次</td></tr>'
 return failed+'<section class="parchment res '+(list?'':'single')+'" id="scanOut" data-map="'+escapeHtml(x.market)+'">'+list+'<div class="res-main"><div class="res-title"><h2>'+escapeHtml(x.market)+' '+escapeHtml(mapName(x.market))+'</h2><span>'+passes(x).length+' 組通關</span><div class="scan-key"><span><i style="background:#2f6a48"></i>通關</span><span><i style="background:#dde5c3"></i>只有夏普值達標</span><span><i style="background:#eee4c7"></i>未達標</span><span><i style="background:#ecd6c3"></i>負值</span></div></div>'+scanTables(x,f)
 +(r?'<div class="res-pick" aria-live="polite"><div><em class="'+(r.passed?'ok':'')+'">'+(r.passed?'通關':'未通關')+'</em><b>'+roles[r.role].job+'　'+tfNames[r.tf]+'</b><span>'+gearOf(r)+'</span>'+(r.reasons.length?'<p>'+r.reasons.map(escapeHtml).join('、')+'</p>':'')+'</div><table><thead><tr><td></td><th scope="col">夏普值</th><th scope="col">最大跌幅 MDD</th><th scope="col">CAGR</th><th scope="col">PF</th><th scope="col">進場</th></tr></thead><tbody>'+line('樣本內',r.train)+line('樣本外',r.test)+'</tbody></table>'+(r.passed?save.members.some(m=>memberKey(m)===memberKey(scanOptions(x,r)))?'<button type="button" class="primary" disabled>✓ 已在我的軍隊</button>':'<button type="button" class="primary" id="scanOne">加入我的軍隊</button>':'<button type="button" class="primary" disabled>未通關，<br>無法加入</button>')+'</div>':'')
 +'</div></section>'
}
/* 結果頁底部的按鈕列 */
function scanFoot(){
 const pass=scan.maps.reduce((n,m)=>n+passes(m).length,0),fresh=freshPasses().length
 return '<div class="scene-actions scan-start">'+backBtn('scanBack','返回冒險')+'<button class="secondary" id="scanAgain">重新勾選</button><button class="secondary" id="rulesBtn">通關條件</button><p><b>'+(!pass?'這次沒有通關的配置':fresh?'通關配置 '+fresh+' 組'+(fresh<pass?'尚未儲存':''):'通關配置都已在軍隊中')+'</b><small>'+(!storageOK?'瀏覽器空間不足，未能保存。請先匯出軍隊，或復原後減少地圖。':pass?'優先選周圍格子也通關的配置。':'換一張地圖，或換一位角色再試試。')+'</small></p>'+'<button class="primary" id="scanSave" '+(fresh?'':'disabled')+'>一鍵加入我的軍隊</button>'+'</div>'
}
function scanProg(){
 const p=scanRunning
 return '<p>第 '+(p.done+1)+' / '+p.total+' 張　<b>'+escapeHtml(p.market)+' '+escapeHtml(mapName(p.market))+'</b></p>'+batchBar(p.done,p.total,0,1,false,p.work)+'<small id="loadingMessage" role="status">準備行情資料…</small>'+'<small id="batchLeft"></small>'
}
const scanWait=()=>'<section class="parchment scan-wait">'+Art.arenas(scan.roles)+'<div id="scanProg">'+scanProg()+'</div></section>'
/* 儲存後直接回到勾選頁，上方留一行結果，可以復原。離開這一頁就不再顯示。 */
const savedBar=()=>scanSaved?'<div class="saved-bar" role="status"><b>✓ 已加入 '+scanSaved.ids.length+' 位夥伴到我的軍隊</b>'+(storageOK?'':'<span>瀏覽器空間不足，未能保存。請先匯出軍隊。</span>')+'<button class="secondary" id="scanUndo">復原</button><button class="secondary" id="scanTeam">查看我的軍隊</button></div>':''
function scanScene(){
 if(scan&&!scanBusy&&!scanEdit&&scan.maps.length){
 $('stage').innerHTML='<div class="scene">'+heading('參數掃描','掃描結果',(scan.stopped?'已停止，保留完成的部分。':'')+'比較了 '+scan.maps.reduce((n,m)=>n+m.rows.length,0).toLocaleString()+' 組配置，'+scan.maps.reduce((n,m)=>n+passes(m).length,0).toLocaleString()+' 組通關'+(isCustom(scan.rules)?'（自訂條件）':'')+'。')+scanResult()+scanFoot()+'</div>'
 $('scanBack').onclick=()=>{lastError='';go(backTo(scanFrom))};$('scanAgain').onclick=()=>{scanEdit=true;scanScene()}
 return bindResult()
 }
 $('stage').innerHTML='<div class="scene">'+(!scanBusy&&scanSaved?savedBar():heading('參數掃描','一次比較所有配置','勾選地圖、角色和裝備，看看哪些組合真的站得住。'))+(scanBusy?scanWait():scanForm())+notice()+(scan?.failed.length&&!scanBusy&&!scan.maps.length?scanResult():'')+'<div class="scene-actions scan-start">'+backBtn('scanBack','返回冒險',scanBusy)+(scanBusy?'':'<button class="secondary" id="scanRules">通關條件</button>')+'<p id="scanSum"></p><button class="'+(scanBusy?'danger':'primary')+'" id="scanGo">'+(scanBusy?'停止掃描':'開始掃描')+'</button></div></div>'
 if(scanBusy){$('scanGo').onclick=stopScan;return}
 bindSaved();countPicks();$('scanRules').onclick=()=>showRules()
 document.querySelectorAll('[data-pick]').forEach(b=>b.onchange=()=>{picks[b.dataset.pick][b.checked?'add':'delete'](b.value);countPicks()})
 const setAll=(k,values,on)=>{for(const v of values)picks[k][on?'add':'delete'](v);document.querySelectorAll('[data-pick="'+k+'"]').forEach(b=>{b.checked=picks[k].has(b.value)});countPicks()}
 document.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>{const k=b.dataset.toggle,l=k==='region'?regionMaps():choices()[k],p=k==='region'?'maps':k;setAll(p,l,!l.every(v=>picks[p].has(v)))})
 document.querySelectorAll('[data-region-tab]').forEach(b=>b.onclick=()=>{scanRegion=b.dataset.regionTab;scanScene();still();[...document.querySelectorAll('[data-region-tab]')].find(x=>x.dataset.regionTab===scanRegion).focus({preventScroll:true})})
 $('scanGo').onclick=()=>scanBusy?stopScan():runScan()
 $('scanBack').onclick=()=>{lastError='';go(backTo(scanFrom))}
 bindResult()
}
function redrawResult(){
 const a=document.activeElement?.dataset||{},top=$('scanList')?.scrollTop||0
 scanScene();still();if($('scanList'))$('scanList').scrollTop=top
 for(const k of ['cell','view','show','who'])if(a[k])[...document.querySelectorAll('[data-'+k+']')].find(b=>b.dataset[k]===a[k])?.focus({preventScroll:true})
}
function bindSaved(){
 if($('scanUndo'))$('scanUndo').onclick=()=>{const ids=new Set(scanSaved.ids);save.members=save.members.filter(m=>!ids.has(m.id));scan=scanSaved.scan;scanSaved=null;scanEdit=false;persist();scanScene()}
 if($('scanTeam'))$('scanTeam').onclick=()=>{const ids=new Set(scanSaved.ids),best=save.members.filter(m=>ids.has(m.id)).sort(sorts[0][1])[0];openTeam(best?.id)}
}
function bindResult(){
 if(!$('scanOut'))return
 if($('rulesBtn'))$('rulesBtn').onclick=()=>showRules(null,true)
 const all=(k,f)=>document.querySelectorAll('[data-'+k+']').forEach(b=>b.onclick=()=>{f(b.dataset[k]);redrawResult()})
 all('view',v=>{scanView=v});all('cell',k=>{scanPick=k});all('show',m=>{scan.show=m;scanPick=null});all('who',k=>{scanRole=k;scanPick=null});if($('scanBB'))$('scanBB').onchange=e=>{scanBB=e.target.value;scanPick=null;redrawResult();$('scanBB').focus({preventScroll:true})};if($('scanDays'))$('scanDays').onchange=e=>{scanAtr=+e.target.value;scanPick=null;redrawResult();$('scanDays').focus({preventScroll:true})};if($('scanOnly'))$('scanOnly').onchange=e=>{scanOnly=e.target.checked;redrawResult();$('scanOnly')?.focus({preventScroll:true})}
 if($('scanOne'))$('scanOne').onclick=()=>{
 const x=scan.maps.find(m=>m.rows.some(r=>r.passed&&scanKey(r)===scanPick)&&$('scanOut').dataset.map===m.market),r=x?.rows.find(r=>scanKey(r)===scanPick);if(!r)return
 const m=scanMember(x,r,freeName(r.role,new Set(save.members.map(m=>m.name))));save.members.push(m);persist();redrawResult();$('live').textContent=m.name+' 已加入我的軍隊。'
 }
 if($('scanSave'))$('scanSave').onclick=()=>{
 const taken=new Set(save.members.map(m=>m.name)),list=freshPasses().map(([x,r])=>{const name=freeName(r.role,taken);taken.add(name);return scanMember(x,r,name)})
 save.members.push(...list);persist()
 scanSaved={ids:list.map(m=>m.id),scan};scan=scanPick=null;scanScene();$('scanTeam').focus({preventScroll:true})
 }
}
/* 每張地圖的工作量。引擎依序算：頻率 → ATR 天數 → 角色 → 布林設定，盤中 K 棒多，比日線花時間。 */
function scanWork(maps){
 const each=scan.roles.flatMap(k=>Array(k==='Orbit'?scan.mas.length*scan.sds.length:1).fill(k)),sums=[0]
 for(const tf of Object.keys(tfNames).filter(k=>scan.tfs.includes(k)))for(let a=0;a<scan.atrs.length;a++)for(const k of each)sums.push(sums.at(-1)+workOf(k,tf)*scan.stops.length)
 const all=sums.at(-1);return {kind:'scan',units:Array(maps).fill(all),at:n=>sums[Math.min(sums.length-1,Math.round(n/scan.stops.length))]/all}
}
async function runScan(){
 if(busy||!chosen('maps').length||!perMap())return
 const list=chosen('maps'),id=++token
 busy=scanBusy=true;lastError='';scanSaved=scanPick=null;scanEdit=false;scanRole='';scanAtr=0;scanBB=null
 scan={rules:ruleOptions(end),maps:[],failed:[],roles:chosen('roles'),tfs:chosen('tfs'),stops:chosen('stops').map(Number),atrs:chosen('atrs').map(Number),mas:chosen('mas').map(Number),sds:chosen('sds').map(Number),end,show:null,stopped:false}
 const work=scanWork(list.length)
 scanRunning={done:0,total:list.length,market:list[0],work}
 identity();scanScene()
 for(const [i,m] of list.entries()){
 scanRunning={done:i,total:list.length,market:m,work}
 if(i)$('scanProg').innerHTML=scanProg()
 const cached=builtinCache.has(m)
 try{
 const file=await loadBuiltin(fileBank.get(m),id,m);if(id!==token)return
 const r=await compute({...marketOptions(m),mode:'scan',roles:scan.roles,tfs:scan.tfs,stops:scan.stops,atrs:scan.atrs,...(scan.mas.length&&scan.sds.length?{mas:scan.mas,sds:scan.sds}:{})},file,id);if(id!==token)return
 scan.maps.push({market:m,rows:r.rows,skipped:r.skipped,hold:r.hold,currency:r.currency})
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
