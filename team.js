/* 我的團隊：招募、改名、排序、再次出征。 */
'use strict'
const sorts=[['等級排序',(a,b)=>level(b)-level(a)||nowOf(b).test.sharpe-nowOf(a).test.sharpe],['年化收穫排序',(a,b)=>nowOf(b).test.cagr-nowOf(a).test.cagr],['最大損失排序',(a,b)=>nowOf(a).test.mdd-nowOf(b).test.mdd],['加入時間排序',(a,b)=>save.members.indexOf(a)-save.members.indexOf(b)]]
const PAGE=70
/* 篩選：數字看目前的實戰成績，照畫面顯示的位數比較。 */
const LIMITS=[['sharpe','夏普值',2,''],['mdd','最大損失',1,'%'],['cagr','年化收穫',1,'%']]
let filter
const clearFilter=()=>{filter={roles:new Set(Object.keys(roles)),sharpe:['',''],mdd:['',''],cagr:['','']}}
clearFilter()
const limit=v=>{const t=v.normalize('NFKC').replace('%','').trim(),n=t===''?NaN:Number(t);return Number.isFinite(n)?n:null}
const fits=m=>filter.roles.has(m.role)&&LIMITS.every(([k,,d])=>{const v=+nowOf(m).test[k].toFixed(d),[a,b]=filter[k].map(limit);return (a===null||v>a)&&(b===null||v<b)})
const filtering=()=>filter.roles.size<3||LIMITS.some(([k])=>filter[k].some(v=>limit(v)!==null))
const sortBar=(x='')=>'<div class="roster-sort"><button id="sortPrev'+x+'" data-sort="-1" aria-label="上一種排序">‹</button><span aria-live="polite">'+sorts[sortBy][0]+'</span><button id="sortNext'+x+'" data-sort="1" aria-label="下一種排序">›</button></div>'
const rosterTools=()=>'<div class="roster-tools" role="group" aria-label="排序與篩選">'+sortBar()+'<div class="tool-roles">'+Object.keys(roles).map(k=>'<label class="tick"><input type="checkbox" id="f_'+k+'" data-frole="'+k+'" '+(filter.roles.has(k)?'checked':'')+'><span>'+roles[k].job+'</span></label>').join('')+'</div><button type="button" id="filterClear" '+(filtering()?'':'disabled')+'>清除篩選</button><div class="tool-nums"><em>實戰成績</em>'+LIMITS.map(([k,t,,u])=>'<div><b>'+t+'</b>'+['大於','小於'].map((w,i)=>'<label>'+w+'<input id="f_'+k+i+'" data-flimit="'+k+'" data-i="'+i+'" inputmode="decimal" maxlength="7" autocomplete="off" aria-label="'+t+w+'" value="'+escapeHtml(filter[k][i])+'">'+u+'</label>').join('')+'</div>').join('')+'</div></div>'
let page=0,sortBy=0,unit=null,teamBack='role',leaving=false
const sprite=(role,mood='ready',form=0)=>'<span class="sprite'+(form?' evolved':'')+'" style="'+heroAt(role,mood,form)+'" aria-hidden="true"></span>'
function openTeam(id){
 if(busy)return
 if(scene==='quest'||scene==='qscan')teamBack=['team','quest','qscan'].includes(questBack)?teamBack:questBack
 else if(scene==='review'||scene==='army'||scene==='report');
 else if(scene==='scan')teamBack=scanFrom
 else if(scene!=='team')teamBack=scene==='battle'?(result?'test':'gate'):scene
 unit=id||unit;page=0;if(id){if(!fits(save.members.find(m=>m.id===id)))clearFilter();page=Math.max(0,Math.floor(save.members.filter(fits).sort(sorts[sortBy][1]).findIndex(m=>m.id===id)/PAGE))}
 leaving=false;lastError='';go('team')
}
function spark(line){
 if(line.length<4)return ''
 const lo=Math.min(...line),hi=Math.max(...line),half=line.length/2
 const p=line.map((v,i)=>(i/(line.length-1)*300).toFixed(1)+','+(62-(v-lo)/(hi-lo||1)*54).toFixed(1))
 return '<svg class="unit-line" viewBox="0 0 300 82" role="img" aria-label="八年金幣走勢"><rect x="150" width="150" height="66" fill="#e3e9d0"/><polyline points="'+p.slice(0,half+1).join(' ')+'" fill="none" stroke="#a58a4d" stroke-width="2"/><polyline points="'+p.slice(half).join(' ')+'" fill="none" stroke="#3d6a49" stroke-width="2"/><text x="2" y="79">練功四年</text><text x="298" y="79" text-anchor="end">實戰四年</text></svg>'
}
function unitSheet(m){
 if(!m)return '<aside class="parchment unit-sheet empty"><h3>還沒有夥伴</h3><p>帶著角色出征，實戰通關後，在戰績畫面按「收入我的團隊」，這組角色、地圖和裝備就會來到這裡。</p></aside>'
 const x=nowOf(m),next=nextLevel(m),kept=keptLabels(m)
 const row=(n,a,b)=>'<tr><th scope="row">'+n+'</th><td>'+a+'</td><td>'+b+'</td></tr>'
 return '<aside class="parchment unit-sheet"><div class="sheet-body"><div class="unit-head">'+sprite(m.role,'happy',formOf(m))+'<div><span class="unit-lv">Lv.'+level(m)+'</span><h3>'+escapeHtml(m.name)+'</h3><p>'+m.role+' ・ '+roles[m.role].job+'</p></div></div>'
 +'<form id="renameForm"><label for="unitName">名稱</label><input id="unitName" maxlength="10" value="'+escapeHtml(m.name)+'" autocomplete="off"><button>改名</button></form>'
 +'<dl class="unit-gear"><div><dt>地圖</dt><dd>'+escapeHtml(m.market)+' ・ '+escapeHtml(m.mapName)+'</dd></div><div><dt>警戒距離</dt><dd>'+stopGear(m)+'</dd></div>'+(bbOf(m)?'<div><dt>布林通道</dt><dd>'+bbOf(m)[0]+' 期均線・'+bbOf(m)[1]+' 倍標準差</dd></div>':'')+'<div><dt>出征頻率</dt><dd>'+tfNames[m.tf]+'</dd></div><div><dt>遠征結束日</dt><dd>'+m.end+'</dd></div>'+(kept.length?'<div><dt>已帶上</dt><dd>'+kept.map(escapeHtml).join('、')+'</dd></div>':'')+'</dl>'
 +'<div class="unit-path">'+[2,3,4,5].map(n=>'<span class="'+(m.quest?.[n]?.done?'on':'')+'">'+LEVEL[n].no.trim()+'</span>').join('')+'<em>'+(next>LAST?'五關全部完成':'下一站　'+LEVEL[next].name)+'</em></div>'
 +'<table><thead><tr><td></td><th scope="col">練功</th><th scope="col">實戰</th></tr></thead><tbody>'+row('夏普徽章',format(x.train.sharpe),format(x.test.sharpe))+row('最大損失',format(x.train.mdd,1)+'%',format(x.test.mdd,1)+'%')+row('年化收穫',format(x.train.cagr,1)+'%',format(x.test.cagr,1)+'%')+row('出擊次數',x.train.trades,x.test.trades)+'</tbody></table>'+spark(x.line)+'</div>'
 +'<div class="sheet-foot"><button class="primary" id="toQuest" '+(levelsOpen()?'':'disabled')+'>'+(!levelsOpen()?'集滿三名夥伴，開啟第 II 關':next>LAST?'回顧關卡':'前往第'+LEVEL[next].no+'關')+'</button>'+(next>LAST||!levelsOpen()?'':levelScanOpen(next)?'<button class="secondary sheet-scan" id="sheetScan">第'+LEVEL[next].no+'關參數掃描</button>':'<p class="sheet-lock">'+LOCK+'手動完成第'+LEVEL[next].no+'關，就會開啟參數掃描</p>')+'<div class="unit-more">'+(next>2&&next<=LAST?'<button class="secondary" id="toReview">回顧關卡</button>':'')+'<button class="secondary" id="deploy">重打第 I 關</button><button class="secondary" id="leave">'+(leaving?'確定離隊？再按一次':'請他離隊')+'</button></div></div></aside>'
}
function teamScene(){
 const list=save.members.filter(fits).sort(sorts[sortBy][1]),all=save.members.length
 if(!list.some(m=>m.id===unit))unit=list[0]?.id||null
 const pages=Math.max(1,Math.ceil(list.length/PAGE));page=Math.min(page,pages-1)
 const shown=list.slice(page*PAGE,(page+1)*PAGE),slots=Math.max(28,Math.ceil(shown.length/7)*7)
 const cells=shown.map(m=>'<button class="unit '+(m.id===unit?'selected':'')+'" data-unit="'+escapeHtml(m.id)+'" aria-pressed="'+(m.id===unit)+'"><span class="unit-top">'+sprite(m.role,'ready',formOf(m))+'</span><span class="unit-lvl">Lv.'+level(m)+'</span><strong>'+escapeHtml(m.name)+'</strong><small>'+escapeHtml(m.market)+(doneLevels(m).length?' ・ 過'+LEVEL[nextLevel(m)-1].no+'關':'')+'</small></button>').join('')+'<span class="unit vacant" aria-hidden="true"></span>'.repeat(slots-shown.length)
 $('stage').innerHTML='<div class="scene">'+heading('我的團隊','一起走過實戰的夥伴','每位夥伴，都記著一組通關的角色、地圖與裝備。')+notice()+'<div class="team-layout"><section class="parchment roster" aria-label="團隊成員">'+(all?rosterTools():'')+'<div class="roster-grid">'+(all&&!list.length?'<p class="roster-none">沒有符合條件的夥伴。<br>放寬數字，或按「清除篩選」。</p>':cells)+'</div><div class="roster-bar"><span>'+(filtering()?'符合 '+list.length+' / '+all+' 位':'夥伴 '+all+' 位')+'</span>'+(pages>1?'<div class="roster-sort"><button id="pagePrev" aria-label="上一頁" '+(page?'':'disabled')+'>‹</button><span>第 '+(page+1)+' / '+pages+' 頁</span><button id="pageNext" aria-label="下一頁" '+(page<pages-1?'':'disabled')+'>›</button></div>':'')+sortBar('B')+'</div></section>'+(all&&!list.length?'<aside class="parchment unit-sheet empty"><h3>沒有符合的夥伴</h3><p>調整左邊的篩選條件，就能再看到他們。</p></aside>':unitSheet(list.find(m=>m.id===unit)))+'</div>'
 +(storageOK?'':'<p class="notice">這個瀏覽器目前無法保存進度，請用「匯出團隊」留一份檔案。</p>')
 +'<div class="scene-actions"><button class="secondary" id="teamExport" '+(all?'':'disabled')+'>匯出團隊</button><button class="secondary" id="teamImport">匯入團隊</button>'+(save.armies.length?'<button class="secondary" id="teamBadges">軍隊徽章　'+save.armies.length+'</button>':'')+'<button class="primary" id="teamReturn">返回冒險</button></div><p class="caption">等級＝實戰夏普 × 20，方便比較。'+(native?'團隊存在遊戲資料夾的「我的團隊存檔.json」。':'團隊存在這個瀏覽器裡，換電腦或清除瀏覽資料前，請先匯出。')+'<br>歷史通關不代表未來也會通關。</p></div>'
 const again=()=>{const id=document.activeElement?.id,u=document.activeElement?.dataset?.unit,y=document.querySelector('.roster-grid').scrollTop;teamScene();document.querySelector('.roster-grid').scrollTop=y;$('stage').firstElementChild.style.animation='none';(u?document.querySelector('.unit.selected'):id?$(id):null)?.focus({preventScroll:true})}
 document.querySelectorAll('[data-unit]').forEach(b=>b.onclick=()=>{unit=b.dataset.unit;leaving=false;lastError='';again()})
 document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{sortBy=(sortBy+sorts.length+ +b.dataset.sort)%sorts.length;page=0;unit=null;again()})
 const refilter=()=>{page=0;leaving=false;again();document.querySelector('.roster-grid').scrollTop=0}
 document.querySelectorAll('[data-frole]').forEach(b=>b.onchange=()=>{filter.roles[b.checked?'add':'delete'](b.dataset.frole);refilter()})
 document.querySelectorAll('[data-flimit]').forEach(b=>{
 const f=()=>{const at=b.selectionStart;filter[b.dataset.flimit][b.dataset.i]=b.value;refilter();const x=$(b.id);x.focus({preventScroll:true});x.setSelectionRange(at,at)}
 b.oninput=e=>{if(!e.isComposing)f()};b.addEventListener('compositionend',f)
 })
 if($('filterClear'))$('filterClear').onclick=()=>{clearFilter();refilter()}
 if($('pagePrev')){const turn=d=>{page+=d;unit=list[page*PAGE].id;again()};$('pagePrev').onclick=()=>turn(-1);$('pageNext').onclick=()=>turn(1)}
 $('teamReturn').onclick=()=>{lastError='';go(backTo(teamBack))}
 $('teamExport').onclick=()=>download('量化冒險誌_我的團隊.json',JSON.stringify(save,null,1))
 if($('teamBadges'))$('teamBadges').onclick=()=>openReport(save.armies.at(-1).id)
 $('teamImport').onclick=()=>$('teamFile').click()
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
/* 騎兵1、騎兵2……用還沒被用過的最小號碼。 */
function freeName(role,taken){let i=1;while(taken.has(roles[role].job+i))i++;return roles[role].job+i}
function recruit(){
 const o=result.options,had=findMember(o);if(had)return openTeam(had.id)
 $('recruitArt').innerHTML=sprite(o.role,'happy')
 $('recruitInfo').textContent=o.role+' '+roles[o.role].job+' ・ '+o.market+' '+mapName(o.market)+' ・ '+gearOf(o)+' ・ '+tfNames[o.tf]
 $('recruitName').value=freeName(o.role,new Set(save.members.map(m=>m.name)));$('recruit').showModal();$('recruitName').select()
}
$('recruitForm').onsubmit=e=>{
 e.preventDefault();const name=$('recruitName').value.trim();if(!name||!result?.passed)return
 const m=newMember(result,name);save.members.push(m);persist();$('recruit').close();openTeam(m.id)
}
$('recruitCancel').onclick=()=>$('recruit').close()
$('teamBtn').onclick=()=>openTeam()
$('teamFile').onchange=async()=>{
 const f=$('teamFile').files[0];$('teamFile').value='';if(!f)return
 try{const n=mergeSave(JSON.parse(await f.text()));lastError='';teamScene();message(n?'已加入 '+n+' 位夥伴。':'檔案裡的夥伴都已經在隊伍中。')}
 catch(e){message(e instanceof SyntaxError?'這不是有效的團隊檔。':e.message)}
}
