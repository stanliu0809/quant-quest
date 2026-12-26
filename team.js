/* 我的軍隊：招募、改名、排序、再次出征。 */
'use strict'
const sorts=[['夏普值排序',(a,b)=>sharpeOf(b)-sharpeOf(a)],['CAGR 排序',(a,b)=>nowOf(b).test.cagr-nowOf(a).test.cagr],['最大跌幅排序',(a,b)=>nowOf(a).test.mdd-nowOf(b).test.mdd],['加入時間排序',(a,b)=>save.members.indexOf(a)-save.members.indexOf(b)]]
const PAGE=60,ALL=''
let landing=null,seenLand=false
/* 篩選：數字看目前的實戰成績，照畫面顯示的位數比較。 */
const LIMITS=[['sharpe','夏普值',2,''],['mdd','最大跌幅 MDD',1,'%'],['cagr','CAGR',1,'%']]
let filter
const clearFilter=()=>{filter={roles:new Set(Object.keys(roles)),sharpe:['',''],mdd:['',''],cagr:['','']}}
clearFilter()
const limit=v=>{const t=v.normalize('NFKC').replace('%','').trim(),n=t===''?NaN:Number(t);return Number.isFinite(n)?n:null}
const fits=m=>filter.roles.has(m.role)&&LIMITS.every(([k,,d])=>{const v=+nowOf(m).test[k].toFixed(d),[a,b]=filter[k].map(limit);return (a===null||v>a)&&(b===null||v<b)})
const filtering=()=>filter.roles.size<3||LIMITS.some(([k])=>filter[k].some(v=>limit(v)!==null))
/* 數字篩選放在視窗裡，頁面上只留角色和排序。 */
const limitCount=()=>LIMITS.filter(([k])=>filter[k].some(v=>limit(v)!==null)).length
const rosterTools=()=>'<div class="mates-tools"><div class="opts" role="group" aria-label="角色">'+Object.keys(roles).map(k=>'<label class="pill"><input type="checkbox" id="f_'+k+'" data-frole="'+k+'" '+(filter.roles.has(k)?'checked':'')+'><span>'+roles[k].job+'</span></label>').join('')+'</div><button type="button" class="tool-btn'+(limitCount()?' on':'')+'" id="filterOpen">績效篩選'+(limitCount()?'（'+limitCount()+'）':'')+'</button>'+(filtering()?'<button type="button" class="all-btn" id="filterClear">清除篩選</button>':'')+'<label class="sort-pick">排序<select id="sortPick">'+sorts.map((s,i)=>'<option value="'+i+'" '+(i===sortBy?'selected':'')+'>'+s[0].replace('排序','').trim()+'</option>').join('')+'</select></label></div>'
function openFilter(){
 $('filterBody').innerHTML=LIMITS.map(([k,t,,u])=>'<div class="filter-row"><b>'+t+'</b>'+['大於','小於'].map((w,i)=>'<label>'+w+'<input id="f_'+k+i+'" data-flimit="'+k+'" data-i="'+i+'" inputmode="decimal" maxlength="7" autocomplete="off" aria-label="'+t+w+'" value="'+escapeHtml(filter[k][i])+'">'+u+'</label>').join('')+'</div>').join('')
 const show=()=>{page=0;unit=null;leaving=false;teamScene();still();$('filterSum').textContent='符合的夥伴有 '+save.members.filter(fits).length+' 位'}
 $('filterBody').oninput=e=>{const b=e.target;filter[b.dataset.flimit][b.dataset.i]=b.value;show()}
 $('filterReset').onclick=()=>{for(const [k] of LIMITS)filter[k]=['',''];show();$('filterBody').querySelectorAll('input').forEach(b=>b.value='')}
 $('filterDone').onclick=()=>$('filterBox').close()
 $('filterSum').textContent='符合的夥伴有 '+save.members.filter(fits).length+' 位';$('filterBox').showModal()
}
let page=0,sortBy=0,unit=null,teamBack='role',leaving=false
const sprite=(role,mood='ready',form=0)=>'<span class="sprite'+(form?' evolved':'')+'" style="'+heroAt(role,mood,form)+'" aria-hidden="true"></span>'
function openTeam(id){
 if(busy)return
 if(scene==='quest'||scene==='qscan')teamBack=['team','quest','qscan'].includes(questBack)?teamBack:questBack
 else if(scene==='review'||scene==='army'||scene==='report');
 else if(scene==='scan')teamBack=scanFrom
 else if(scene!=='team')teamBack=scene==='battle'?(result?'test':'gate'):scene
 unit=id||unit;page=0;if(id){const m=save.members.find(m=>m.id===id);if(m&&!fits(m))clearFilter();if(m)landing=m.market;page=Math.max(0,Math.floor(matesAt(landing).findIndex(m=>m.id===id)/PAGE))}
 leaving=false;lastError='';seenLand=false;go('team')
}
/* 地圖清單：依市場分組，同一組依代號排序。數字是通關的夥伴人數，會跟著篩選改變。 */
const matesAt=k=>save.members.filter(m=>(k===ALL||m.market===k)&&fits(m)).sort(sorts[sortBy][1])
function armyMaps(){
 const by=new Map
 for(const m of save.members){const e=by.get(m.market)||{code:m.market,name:m.mapName,region:m.own?OWN:m.region||regionOf(m.market),n:0,roles:{}};if(fits(m)){e.n++;e.roles[m.role]=(e.roles[m.role]||0)+1}by.set(m.market,e)}
 const order=[...regions,OWN],at=e=>{const i=order.indexOf(e.region);return i<0?99:i}
 return [...by.values()].sort((a,b)=>at(a)-at(b)||a.code.localeCompare(b.code,'en',{numeric:false}))
}
function mapList(maps){
 let last=null;const total=maps.reduce((n,e)=>n+e.n,0)
 const row=(k,name,n)=>'<button type="button" class="land'+(n?'':' none')+'" data-land="'+escapeHtml(k)+'" aria-pressed="'+(k===landing)+'"><span><b>'+escapeHtml(k||'全部地圖')+'</b>'+escapeHtml(name)+'</span><em>'+n+' 位</em></button>'
 return '<div class="land-list" id="landList">'+row(ALL,'',total)+maps.map(e=>{const head=e.region!==last?'<h3>'+escapeHtml(e.region)+'</h3>':'';last=e.region;return head+row(e.code,e.name,e.n)}).join('')+'</div>'
}
function mateRow(m){
 const x=nowOf(m),pair=(k,n,u='')=>'<span class="n"><small>'+format(x.train[k],n)+u+'</small><b>'+format(x.test[k],n)+u+'</b></span>',done=doneLevels(m).length
 return '<button type="button" class="mate" data-unit="'+escapeHtml(m.id)+'" aria-pressed="'+(m.id===unit)+'"><span class="mate-who">'+sprite(m.role,'ready',formOf(m))+'<strong>'+escapeHtml(m.name)+(landing===ALL?'<small>'+escapeHtml(m.market)+'</small>':'')+'</strong></span><span>'+tfNames[m.tf]+'</span><span>'+stopGear(m)+(bbOf(m)?'<small>'+bbText(bbOf(m))+'</small>':'')+'</span>'+pair('sharpe',2)+pair('mdd',1,'%')+pair('cagr',1,'%')+'<span class="dots" role="img" aria-label="完成到第'+LEVEL[done+1].no+'關">'+[1,2,3,4,5].map(n=>'<i class="'+(n<=done+1?'on':'')+'"></i>').join('')+'</span></button>'
}
/* 選中的夥伴：左邊是資料，右邊是下一步。 */
function unitSheet(m){
 const x=nowOf(m),next=nextLevel(m),kept=keptLabels(m),open=levelsOpen(),scanOk=open&&next<=LAST&&levelScanOpen(next)
 return '<section class="unit-bar" aria-label="選中的夥伴">'+sprite(m.role,'happy',formOf(m))+'<div class="bar-info"><form id="renameForm"><label for="unitName" class="sr-only">名稱</label><input id="unitName" maxlength="14" size="'+Math.max(6,[...m.name].reduce((n,c)=>n+(c>'\u2e80'?2:1),2))+'" value="'+escapeHtml(m.name)+'" autocomplete="off"><button>改名</button></form><p>'+[m.market+' '+m.mapName,'PF '+pfText(x.train.pf)+' / '+pfText(x.test.pf),'進場 '+x.train.trades+' / '+x.test.trades+' 次'].map(escapeHtml).join('　')+'</p><p>'+(kept.length?'已帶上　'+kept.map(escapeHtml).join('、'):'還沒有帶上其他設定')+'</p></div>'
 +'<div class="bar-go"><div><button class="primary" id="toQuest" '+(open?'':'disabled')+'>'+(next>LAST?'回顧關卡':'前往第'+LEVEL[next].no+'關')+'</button>'+(open&&next<=LAST?'<button class="secondary" id="sheetScan" '+(scanOk?'':'disabled title="手動完成第'+LEVEL[next].no+'關，就會開啟"')+'>'+(scanOk?'':LOCK)+'掃描這一關</button>':'')+'</div><div class="bar-more">'+(next>2&&next<=LAST?'<button id="toReview">回顧關卡</button>':'')+'<button id="deploy">重打第 I 關</button><button id="leave">'+(leaving?'確定離隊？再按一次':'請他離隊')+'</button></div></div></section>'
}
function teamScene(){
 const all=save.members.length,maps=armyMaps()
 if(!all)landing=null
 else if(landing!==ALL&&!maps.some(e=>e.code===landing))landing=save.members.find(m=>m.id===unit)?.market??maps[0]?.code??ALL
 const list=matesAt(landing);if(!list.some(m=>m.id===unit))unit=list[0]?.id||null
 const pages=Math.max(1,Math.ceil(list.length/PAGE));page=Math.min(page,pages-1)
 const shown=list.slice(page*PAGE,(page+1)*PAGE),here=maps.find(e=>e.code===landing),me=list.find(m=>m.id===unit)
 const two=t=>'<span class="n">'+t+'<small>樣本內 / <b>樣本外</b></small></span>',head='<div class="mate mate-head" aria-hidden="true"><span>夥伴</span><span>出征頻率</span><span>停損距離</span>'+two('夏普值')+two('最大跌幅 MDD')+two('CAGR')+'<span>進度</span></div>'
 const empty=t=>'<p class="roster-none">'+t+'</p>'
 $('stage').innerHTML='<div class="scene">'+'<header class="scene-heading"><h1>我的軍隊</h1></header>'+notice()+(!all?'<section class="parchment army-none"><h2>還沒有夥伴</h2><p>帶著角色出征，通關後在戰績畫面按「加入我的軍隊」，<br>這組角色、地圖和裝備就會來到這裡。</p></section>':'<div class="army-layout"><section class="parchment lands" aria-label="選擇地圖"><h2>地圖</h2>'+mapList(maps)+'</section><section class="parchment mates" aria-label="通關的夥伴"><div class="mates-title"><h2>'+(here?escapeHtml(here.code)+' '+escapeHtml(here.name):'全部地圖')+'</h2><span>'+list.length+' 位</span>'+rosterTools()+'</div><div class="mate-list" id="mateList">'+(list.length?head+shown.map(mateRow).join(''):empty('這張地圖沒有符合條件的夥伴。<br>放寬數字，或按「清除篩選」。'))+'</div>'+(pages>1?'<div class="roster-sort"><button id="pagePrev" aria-label="上一頁" '+(page?'':'disabled')+'>‹</button><span>第 '+(page+1)+' / '+pages+' 頁</span><button id="pageNext" aria-label="下一頁" '+(page<pages-1?'':'disabled')+'>›</button></div>':'')+(me?unitSheet(me):'')+'</section></div>')
 +(storageOK?'':'<p class="notice">這個瀏覽器目前無法保存進度，請用「匯出軍隊」留一份檔案。</p>')
 +'<div class="scene-actions">'+backBtn('teamReturn','返回冒險')+'<button class="secondary" id="teamExport" '+(all?'':'disabled')+'>匯出軍隊</button><button class="secondary" id="teamImport">匯入軍隊</button><button class="secondary" id="teamClear" '+(all?'':'disabled')+'>一鍵清空</button>'+(save.armies.length?'<button class="secondary" id="teamBadges">軍隊徽章　'+save.armies.length+'</button>':'')+'<p class="save-note">'+(native?'軍隊存在遊戲資料夾的「我的軍隊存檔.json」。':'軍隊存在這個瀏覽器裡，換電腦前請先匯出。')+'</p></div></div>'
 /* 重畫後保留兩邊的捲動位置和焦點。 */
 const again=(top)=>{const e=document.activeElement,id=e?.id,d=e?.dataset||{},a=$('landList')?.scrollTop||0,b=top?0:$('mateList')?.scrollTop||0;teamScene();if($('landList'))$('landList').scrollTop=a;if($('mateList'))$('mateList').scrollTop=b;$('stage').firstElementChild.style.animation='none';(d.unit!==undefined?document.querySelector('.mate[aria-pressed=true]'):d.land!==undefined?document.querySelector('.land[aria-pressed=true]'):id?$(id):null)?.focus({preventScroll:true})}
 document.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>{unit=b.dataset.unit;leaving=false;lastError='';again()})
 document.querySelectorAll('[data-land]').forEach(b=>b.onclick=()=>{landing=b.dataset.land;unit=null;page=0;leaving=false;lastError='';again(true)})
 if(!seenLand){seenLand=true;setTimeout(()=>{for(const [box,q] of [['landList','.land'],['mateList','.mate']]){const b=$(box),x=b?.querySelector(q+'[aria-pressed=true]');if(x)b.scrollTop+=x.getBoundingClientRect().top-b.getBoundingClientRect().top-b.clientHeight/2+x.clientHeight/2}})}
 if($('sortPick'))$('sortPick').onchange=e=>{sortBy=+e.target.value;page=0;unit=null;again(true)}
 if($('filterOpen'))$('filterOpen').onclick=openFilter
 const refilter=()=>{page=0;leaving=false;again(true)}
 document.querySelectorAll('[data-frole]').forEach(b=>b.onchange=()=>{filter.roles[b.checked?'add':'delete'](b.dataset.frole);refilter()})
 if($('filterClear'))$('filterClear').onclick=()=>{clearFilter();refilter()}
 if($('pagePrev')){const turn=d=>{page+=d;unit=list[page*PAGE].id;again(true)};$('pagePrev').onclick=()=>turn(-1);$('pageNext').onclick=()=>turn(1)}
 $('teamReturn').onclick=()=>{lastError='';go(backTo(teamBack))}
 $('teamExport').onclick=()=>download('量化冒險誌_我的軍隊.json',JSON.stringify(save,null,1))
 if($('teamBadges'))$('teamBadges').onclick=()=>openReport(save.armies.at(-1).id)
 $('teamClear').onclick=askClear;$('teamImport').onclick=()=>$('teamFile').click()
 const m=save.members.find(x=>x.id===unit);if(!m)return
 $('renameForm').onsubmit=e=>{e.preventDefault();const v=$('unitName').value.trim();if(v){m.name=v;persist();again()}}
 $('leave').onclick=()=>{if(!leaving){leaving=true;return again()}leaving=false;save.members=save.members.filter(x=>x!==m);unit=null;persist();again()}
 $('toQuest').onclick=()=>nextLevel(m)>LAST?openReview(m.id):openQuest(m.id)
 if($('toReview'))$('toReview').onclick=()=>openReview(m.id)
 if($('sheetScan'))$('sheetScan').onclick=()=>openQScan(nextLevel(m))
 $('deploy').onclick=()=>{
 lastError=''
 if(!m.own&&!FIRST_MAPS.includes(m.market)&&!mapsOpen()){message('這張地圖還藏著，完成 '+MAPS_AT+' 次出征後就能帶他前往。');return}
 if(!m.own&&!mapShown(m.market)){message('這張地圖目前還不能前往。');return}
 if(!tfOpen(m.tf)){message('這位夥伴的出征頻率目前還不能用來重打第 I 關。');return}
 role=m.role;stop=m.stop;atr=atrOf(m);if(bbOf(m))[bbDays,bbWidth]=bbOf(m);tf=m.tf;end=m.end;$('missionEnd').value=m.end;result=null
 market=m.market;region=m.own?OWN:m.region
 if(!available()){lastError='請先重新載入 '+m.market+' 的行情，再帶 '+m.name+' 出征。';if(m.own&&!fileBank.has(m.market))market='0050';return go('map')}
 go('gate')
 }
}
/* Aero1、Aero2……用還沒被用過的最小號碼。 */
function freeName(role,taken){let i=1;while(taken.has(roles[role].job+i))i++;return roles[role].job+i}
function recruit(){
 const o=result.options,had=findMember(o);if(had)return openTeam(had.id)
 $('recruitArt').innerHTML=sprite(o.role,'happy')
 $('recruitInfo').textContent=o.role+' ・ '+o.market+' '+mapName(o.market)+' ・ '+gearOf(o)+' ・ '+tfNames[o.tf]
 $('recruitName').value=freeName(o.role,new Set(save.members.map(m=>m.name)));$('recruit').showModal();$('recruitName').select()
}
$('recruitForm').onsubmit=e=>{
 e.preventDefault();const name=$('recruitName').value.trim();if(!name||!result?.passed)return
 const m=newMember(result,name);save.members.push(m);levelsWere=true;persist();$('recruit').close();briefed=0;openQuest(m.id,2);window.scrollTo(0,0)
}
/* 一鍵清空：只清夥伴名單，徽章、解鎖進度和通關條件都保留。 */
function askClear(){$('clearSum').textContent='共 '+save.members.length+' 位夥伴，清空後無法復原。需要保留的話，請先匯出軍隊。徽章、新地圖和參數掃描不受影響。';$('clearBox').showModal()}
$('clearNo').onclick=()=>$('clearBox').close()
$('clearYes').onclick=()=>{
 save.members=[];levelsWere=false;quest=scanSaved=army.res=null;Object.assign(qs,{out:null,saved:null});unit=landing=null;clearFilter();persist();$('clearBox').close();lastError='';teamScene();$('live').textContent='我的軍隊已清空。'
}
$('recruitCancel').onclick=()=>$('recruit').close()
$('teamBtn').onclick=()=>openTeam()
$('teamFile').onchange=async()=>{
 const f=$('teamFile').files[0];$('teamFile').value='';if(!f)return
 try{const n=mergeSave(JSON.parse(await f.text()));lastError='';landing=null;teamScene();message(n?'已加入 '+n+' 位夥伴。':'檔案裡的夥伴都已經在隊伍中。')}
 catch(e){message(e instanceof SyntaxError?'這不是有效的軍隊檔。':e.message)}
}
