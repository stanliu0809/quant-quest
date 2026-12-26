/* 第 II 到第 V 關的參數掃描：一次讓多位夥伴試過所有工具，每位挑一項帶上。手動完成過那一關才會開啟。 */
'use strict'
const TOOLS={2:[['start','進場時間'],['stop','停止時間'],['day','交易星期']],3:[['be','保本令'],['trail','移動停利']],4:[['adx','ADX 高於門檻'],['calm','ADX 低於門檻'],['above','股價大於 EMA'],['stack','0050 多頭排列'],['event','重大事件避開']],5:[['risk','單次出征預算'],['count','每日出征次數']]}
let qs={n:2,people:new Set(),fams:new Set(TOOLS[2].map(x=>x[0])),out:null,show:null,choice:{},saved:null,running:null,from:'team'}
const waiting=n=>save.members.filter(m=>nextLevel(m)===n)
const canScan=m=>m.own?mapsOf(m).every(k=>fileBank.has(k)):true
/* 重大事件只適用美股行情，沒有美股夥伴時不列出。 */
const toolsOf=n=>TOOLS[n].filter(x=>x[0]!=='event'||waiting(n).some(isUS))
const hasTools=(m,n)=>n!==2||/^\d+$/.test(m.tf)||m.tf==='D'
const waitGroups=()=>{const g=new Map();for(const m of waiting(qs.n))if(canScan(m)){if(!g.has(m.market))g.set(m.market,[]);g.get(m.market).push(m)}return [...g].map(([k,l])=>[k,l.sort((a,b)=>sharpeOf(b)-sharpeOf(a))])}
function openQScan(n,from){
 if(busy||!levelsOpen()||!levelScanOpen(n)||briefing(n,()=>openQScan(n,from)))return
 if(scene!=='qscan')qs.from=from||scene
 if(qs.n!==n||!qs.out||qs.saved)Object.assign(qs,{n,out:null,show:null,choice:{},saved:null,people:new Set(waiting(n).filter(canScan).map(m=>m.id)),fams:new Set(toolsOf(n).map(x=>x[0]))})
 lastError='';go('qscan')
}
const qsProg=p=>'<p>第 '+(p.done+1)+' / '+p.total+' 批　<b>'+escapeHtml(p.market)+'</b></p>'+batchBar(p.done,p.total,0,1,false,p.work)+'<small id="loadingMessage" role="status">準備行情資料…</small><small id="batchLeft"></small>'
function qsForm(){
 const groups=waitGroups(),n=qs.people.size,left=waiting(qs.n).filter(m=>!canScan(m)).length
 const head=(k,t)=>'<div class="pick-head"><h2>'+t+'</h2><span data-qcount="'+k+'"></span><div><button type="button" data-qall="'+k+'">全選</button>/<button type="button" data-qnone="'+k+'">全不選</button></div></div>'
 if(!groups.length)return '<section class="parchment qs-empty"><h2>前往我的軍隊選擇要挑戰的角色</h2></section>'
 return '<section class="parchment scan-setup"><div class="scan-form"><fieldset aria-label="夥伴">'+head('people','夥伴')+'<div class="pick-maps" id="pickPeople">'+groups.map(([k,l])=>'<label class="pick-region"><input type="checkbox" data-qgroup="'+escapeHtml(k)+'"><span>'+escapeHtml(k)+' '+escapeHtml(l[0].mapName)+' <small>'+l.length+' 位</small></span></label><div class="ticks">'+l.map(m=>'<label class="tick"><input type="checkbox" data-person="'+escapeHtml(m.id)+'" '+(qs.people.has(m.id)?'checked':'')+'><span><b>'+escapeHtml(m.name)+'</b>'+tfNames[m.tf]+'・'+m.stop+' 倍</span></label>').join('')+'</div>').join('')+'</div></fieldset><div class="scan-side"><fieldset aria-label="工具">'+head('fams','工具')+'<div class="ticks qs-tools">'+toolsOf(qs.n).map(([k,t])=>'<label class="tick"><input type="checkbox" data-fam="'+k+'" '+(qs.fams.has(k)?'checked':'')+'><span>'+t+'</span></label>').join('')+'</div>'+'</fieldset><p class="qs-note">每位夥伴會試過勾選工具的所有設定，一次帶一項。遊戲只在三項都成立的設定裡，挑練功夏普值最高的一項：練功有證據、實戰沒有變差、仍符合第 I 關判定。沒有合適的就維持原樣。</p>'+(left?'<p class="qs-note">另有 '+left+' 位使用自備行情，需先到地圖頁重新載入 CSV。</p>':'')+'</div></div></section>'
}
function qsCount(){
 const all=waitGroups().flatMap(g=>g[1]),n=all.filter(m=>qs.people.has(m.id)).length
 document.querySelector('[data-qcount=people]').textContent='已選 '+n+' / '+all.length;document.querySelector('[data-qcount=fams]').textContent='已選 '+qs.fams.size+' / '+toolsOf(qs.n).length
 for(const [k,l] of waitGroups()){const b=[...document.querySelectorAll('[data-qgroup]')].find(x=>x.dataset.qgroup===k),c=l.filter(m=>qs.people.has(m.id)).length;b.checked=c===l.length;b.indeterminate=c>0&&c<l.length}
 $('qsGo').disabled=!n||!qs.fams.size;$('qsGo').textContent=n?'掃描 '+n+' 位夥伴':'請勾選夥伴'
}
const qsRow=(r,id)=>r.rows.find(x=>x.id===id)
const qsBest=r=>r.rows.filter(x=>x.keep).sort((a,b)=>b.train.sharpe-a.train.sharpe)[0]?.id||''
const arrow=(a,b)=>format(a)+' → <b class="'+(Math.abs(b-a)<.005?'':b>a?'up':'down')+'">'+format(b)+'</b>'
function qsResult(){
 const L=LEVEL[qs.n],who=id=>save.members.find(m=>m.id===id),rows=qs.out.rows,cur=rows.find(r=>r.id===qs.show)||rows[0]
 const m=who(cur.id),pick=qs.choice[cur.id]
 const line=r=>{const p=who(r.id),x=qsRow(r,qs.choice[r.id]);return '<tr class="'+(r===cur?'on':'')+'"><td><button data-qshow="'+escapeHtml(r.id)+'" aria-pressed="'+(r===cur)+'"><b>'+escapeHtml(p.name)+'</b> '+escapeHtml(p.market)+'</button></td><td class="l">'+(x?escapeHtml(x.label):'<span class="dim">'+L.plain+'</span>')+'</td><td>'+(x?arrow(r.before.train.sharpe,x.train.sharpe):format(r.before.train.sharpe))+'</td><td>'+(x?arrow(r.before.test.sharpe,x.test.sharpe):format(r.before.test.sharpe))+'</td><td>'+r.rows.filter(y=>y.keep).length+'</td></tr>'}
 const opt=x=>{const on=(x?.id||'')===pick;return '<label class="qs-opt '+(on?'on':'')+(x?.reasons.length?' off':'')+'"><input type="radio" name="qsOpt" value="'+(x?.id||'')+'" '+(on?'checked':'')+(qs.saved||x?.reasons.length?' disabled':'')+'><span>'+(x?escapeHtml(x.label):L.plain)+'</span><span>'+format((x||cur.before).train.sharpe)+'</span><span>'+format((x||cur.before).test.sharpe)+'</span><i class="'+(x?.keep?'ok':'')+'" title="'+(x?escapeHtml([x.ok?'練功有證據':x.why,x.better?'實戰沒有變差':'實戰變差',...x.reasons].join('；')):'')+'">'+(!x?'':x.keep?'✓ 三項成立':x.ok?(x.better?'不符第 I 關判定':'實戰變差'):'練功證據不足')+'</i></label>'}
 return '<div class="qs-result"><section class="parchment qs-list"><table><thead><tr><th scope="col">夥伴</th><th scope="col" class="l">帶上的設定</th><th scope="col">練功夏普值</th><th scope="col">實戰夏普值</th><th scope="col">可用</th></tr></thead><tbody>'+rows.map(line).join('')+'</tbody></table></section><section class="parchment qs-detail"><h2>'+escapeHtml(m.name)+'<small>'+escapeHtml(m.market)+'　'+tfNames[m.tf]+'　'+gearOf(m)+'</small></h2><div class="qs-opt head" aria-hidden="true"><span></span><span>設定</span><span>練功</span><span>實戰</span><i></i></div><div class="qs-opts" id="qsOpts" role="radiogroup" aria-label="選擇設定">'+opt(null)+[...cur.rows].sort((a,b)=>b.keep-a.keep||b.train.sharpe-a.train.sharpe).map(opt).join('')+'</div></section></div>'
 +(qs.out.failed.length?'<p class="notice">'+qs.out.failed.length+' 位夥伴無法掃描　'+[...new Set(qs.out.failed.map(f=>f[1]))].map(escapeHtml).join('　')+'</p>':'')
}
function qscanScene(){
 const L=LEVEL[qs.n],p=qs.running,has=qs.out?.rows.length,kept=has?qs.out.rows.filter(r=>qs.choice[r.id]).length:0
 const actions=p?'<button class="danger" id="qsStop">停止掃描</button>':has?(qs.saved?'<p class="qs-sum">已儲存，'+kept+' 位帶上設定'+'</p><button class="secondary" id="qsUndo">復原</button><button class="secondary" id="qsTeam">我的軍隊</button>'+(qs.n<LAST?'<button class="primary" id="qsNext">'+(levelScanOpen(qs.n+1)?'掃描':'手動挑戰')+'第'+LEVEL[qs.n+1].no+'關</button>':'')
 :'<p class="qs-sum"><b>'+kept+'</b> 位帶上設定，<b>'+(qs.out.rows.length-kept)+'</b> 位維持原樣</p>'+'<button class="secondary" id="qsAgain">重新勾選</button><button class="primary" id="qsSave">一鍵儲存，完成這一關</button>')
 :''+backBtn('qsBack','返回')+(waitGroups().length?'<button class="secondary" id="qsRules">通關條件</button><button class="primary" id="qsGo">開始掃描</button>':'<button class="primary" id="qsTeam">我的軍隊</button>')
 $('stage').innerHTML='<div class="scene">'+heading('參數掃描','第'+L.no+'關　'+L.name,L.aim)+notice()+(p?'<section class="parchment scan-wait">'+Art.arenas(p.roles,qs.n-2)+'<div id="qsProg">'+qsProg(p)+'</div></section>':has?qsResult():qsForm())+'<div class="scene-actions">'+actions+'</div></div>'
 const on=(id,f)=>{if($(id))$(id).onclick=f},each=(q,f)=>document.querySelectorAll(q).forEach(f)
 on('qsBack',()=>{lastError='';if(qs.from==='quest'&&quest&&questMember())openQuest(quest.id,quest.n);else openTeam()})
 on('qsStop',()=>qsStop());on('qsGo',()=>qsRun());on('qsTeam',()=>openTeam());on('qsNext',()=>{const n=qs.n+1;qs.out=null;if(levelScanOpen(n))openQScan(n);else toLevel(n)})
 on('qsAgain',()=>{qs.out=null;qscanScene();still()})
 on('qsRules',()=>showRules(null,false,1))
 if($('qsGo')){
 const sync=()=>{each('[data-person]',b=>b.checked=qs.people.has(b.dataset.person));each('[data-fam]',b=>b.checked=qs.fams.has(b.dataset.fam));qsCount()}
 const set=(s,v,yes)=>v.forEach(x=>s[yes?'add':'delete'](x)),pool=k=>k==='fams'?toolsOf(qs.n).map(x=>x[0]):waitGroups().flatMap(g=>g[1]).map(m=>m.id)
 each('[data-person]',b=>b.onchange=()=>{set(qs.people,[b.dataset.person],b.checked);qsCount()});each('[data-fam]',b=>b.onchange=()=>{set(qs.fams,[b.dataset.fam],b.checked);qsCount()})
 each('[data-qgroup]',b=>b.onchange=()=>{set(qs.people,waitGroups().find(g=>g[0]===b.dataset.qgroup)[1].map(m=>m.id),b.checked);sync()})
 each('[data-qall]',b=>b.onclick=()=>{set(qs[b.dataset.qall],pool(b.dataset.qall),true);sync()});each('[data-qnone]',b=>b.onclick=()=>{qs[b.dataset.qnone].clear();sync()})
 qsCount()
 }
 if(has&&!p){
 const redraw=()=>{const a=document.querySelector('.qs-list')?.scrollTop,o=$('qsOpts')?.scrollTop;qscanScene();still();document.querySelector('.qs-list').scrollTop=a;return o}
 each('[data-qshow]',b=>b.onclick=()=>{qs.show=b.dataset.qshow;redraw();[...document.querySelectorAll('[data-qshow]')].find(x=>x.dataset.qshow===qs.show)?.focus({preventScroll:true})})
 each('[name=qsOpt]',b=>b.onchange=()=>{const id=(qs.out.rows.find(r=>r.id===qs.show)||qs.out.rows[0]).id;qs.choice[id]=b.value;const o=redraw();$('qsOpts').scrollTop=o;document.querySelector('[name=qsOpt]:checked')?.focus({preventScroll:true})})
 on('qsSave',()=>{
 qs.saved=qs.out.rows.map(r=>{const m=save.members.find(x=>x.id===r.id),old=m.quest?JSON.stringify(m.quest):null,x=qsRow(r,qs.choice[r.id]);m.quest??={}
 const now={tries:(m.quest[qs.n]?.tries||0)+1,done:true,kept:!!x,labels:x?[x.label]:[],patch:x?x.patch:null,after:x?{train:x.train,test:x.test,line:x.line}:null}
 m.quest[qs.n]=now
 return [r.id,old]})
 persist();if(qs.n===5)openMinutes();redraw()
 })
 on('qsUndo',()=>{for(const [id,old] of qs.saved){const m=save.members.find(x=>x.id===id);if(m){if(old)m.quest=JSON.parse(old);else delete m.quest}}qs.saved=null;persist();redraw()})
 }
}
async function qsRun(){
 if(busy)return
 const jobs=[];for(const [k,l] of waitGroups()){const some=l.filter(m=>qs.people.has(m.id));const ends=[...new Set(some.map(m=>m.end))];for(const e of ends){const same=some.filter(m=>m.end===e);for(let i=0;i<same.length;i+=20)jobs.push([k,e,same.slice(i,i+20)])}}
 if(!jobs.length||!qs.fams.size)return
 const id=++token;busy=true;lastError='';Object.assign(qs,{out:{rows:[],failed:[]},choice:{},saved:null,show:null})
 const load={kind:'qscan',units:jobs.map(j=>j[2].reduce((s,m)=>s+workOf(m.role,m.tf)*(1+toolset(m,qs.n).filter(f=>qs.fams.has(f.id)).reduce((n,f)=>n+f.options.length,0)),0))}
 for(const [i,[k,e,list]] of jobs.entries()){
 qs.running={work:load,done:i,total:jobs.length,market:k+' '+list[0].mapName,roles:Object.keys(roles).filter(r=>jobs.some(j=>j[2].some(m=>m.role===r)))}
 if(i)$('qsProg').innerHTML=qsProg(qs.running);else{identity();qscanScene()}
 const cached=builtinCache.has(k),work=list.filter(m=>hasTools(m,qs.n)&&(m.tf!=='D'||qs.n!==2||qs.fams.has('day')))
 for(const m of list)if(!work.includes(m)){const x=nowOf(m,qs.n);qs.out.rows.push({id:m.id,before:{train:x.train,test:x.test},rows:[]})}
 if(work.length)try{
 const file=await loadBuiltin(fileBank.get(k),id,k);if(id!==token)return
 const r=await compute({market:k,end:e,...ruleOptions(e),...(list[0].own?{us:!!fileMeta.get(k)?.us}:{sourceMinutes:5}),mode:'campaign',phase:'scan',level:qs.n,families:[...qs.fams],members:work.map(m=>({id:m.id,role:m.role,tf:m.tf,stop:m.stop,atr:atrOf(m),...bbPart(m),cfg:cfgOf(m,qs.n)}))},file,id);if(id!==token)return
 for(const x of r.members)if(x.error)qs.out.failed.push([x.id,x.error]);else qs.out.rows.push(x)
 }catch(err){if(id!==token)return;for(const m of work)qs.out.failed.push([m.id,String(err.message).slice(0,140)])}
 if(!cached&&jobs[i+1]?.[0]!==k)builtinCache.delete(k)
 }
 qsEnd()
}
function qsEnd(){
 busy=false;qs.running=null
 for(const r of qs.out.rows)qs.choice[r.id]=qsBest(r)
 qs.out.rows.sort((a,b)=>!!qs.choice[b.id]-!!qs.choice[a.id]||sharpeOf(save.members.find(m=>m.id===b.id))-sharpeOf(save.members.find(m=>m.id===a.id)))
 qs.show=qs.out.rows[0]?.id
 if(!qs.out.rows.length){lastError=qs.out.failed[0]?.[1]||'';qs.out=null}
 identity();qscanScene();$('live').textContent=qs.out?'掃描完成。':'已停止掃描。'
}
async function qsStop(){
 token++
 if(native){try{await req('stop','')}catch{}}else{worker?.terminate();worker=null}
 qsEnd()
}
