/* 第 VI 關 C-BOT 全境指揮官：Aero、Breach、Orbit 各一位，找出彼此低相關、兩區都贏過 0050 的組合。選定後頒發徽章，並提供報告書。
   規則：三位在不同地圖。樣本內練功區與樣本外實戰區開始時各分三分之一資金，區內不再平衡。金額以 100 萬起算，方便互相比較。 */
'use strict'
const JOBS=['Aero','Breach','Orbit'],JOB_COLOR={army:'#1f5a3f',Aero:'#b98222',Breach:'#b2452f',Orbit:'#7d5a93',hold:'#8a8371'}
/* 八年內通過第 I 關的 Orbit集中在這幾張地圖，招募時先幫玩家勾好。 */
const MAGE_MAPS=['00625K','00660']
const ARMY_SHOW=20,CAPS=[.2,.3,.4,.5]
let army={step:'pick',cap:.3,off:new Set(),res:null,show:0,sort:'avg',run:null},reportId=null,reportTab='army'
const veterans=()=>save.members.filter(m=>nextLevel(m)>LAST)
/* 同一支軍隊的比較期間必須相同，以最多夥伴使用的結束日為準。 */
function armyEnd(){const n={};for(const m of veterans())n[m.end]=(n[m.end]||0)+1;return Object.keys(n).sort((a,b)=>n[b]-n[a])[0]}
const armyPool=()=>{const e=armyEnd();return veterans().filter(m=>m.end===e&&canScan(m))}
const offKey=m=>m.role+'|'+m.market
const armyPeople=()=>armyPool().filter(m=>!army.off.has(offKey(m)))
function openArmy(){if(busy||!veterans().length||briefing(6,openArmy))return;lastError='';army.step=army.res&&army.res.list?.length?'list':'pick';go('army')}
const n1=v=>format(v,1)+'%',cf=v=>format(Math.abs(v)<.005?0:v)

/* ---------- 選擇候選夥伴 ---------- */
function armyPick(){
 const pool=armyPool(),end=armyEnd(),H=benchOf(end),left=veterans().length-pool.length
 const col=r=>{
 const l=pool.filter(m=>m.role===r),g=new Map();for(const m of l)g.set(m.market,(g.get(m.market)||0)+1)
 const maps=[...g].sort((a,b)=>b[1]-a[1]),need=r==='Orbit'?'Orbit 很難通過第 I 關。可以帶你去掃描比較有機會的地圖。':'還沒有 '+roles[r].job+' 完成前五關。'
 return '<section class="parchment army-col"><header>'+sprite(r,l.length?'happy':'ready',l.length?4:0)+'<div><h2>'+roles[r].job+'</h2><span data-acount="'+r+'"></span></div>'+(l.length?'<div class="army-all"><button type="button" data-aall="'+r+'">全選</button>/<button type="button" data-anone="'+r+'">全不選</button></div>':'')+'</header>'
 +(l.length?'<div class="army-maps">'+maps.map(([k,n])=>'<label class="tick"><input type="checkbox" data-amap="'+escapeHtml(r+'|'+k)+'" '+(army.off.has(r+'|'+k)?'':'checked')+'><span><b>'+escapeHtml(k)+'</b> '+escapeHtml(mapName(k))+'<small>'+n+' 位</small></span></label>').join('')+'</div>':'<p class="army-need">'+need+'</p>')
 +(!l.length?'<button type="button" class="secondary" data-hire="'+r+'">招募 '+roles[r].job+'</button>':'')+'</section>'
 }
 return '<div class="army-cols">'+JOBS.map(col).join('')+'<section class="parchment army-set"><h2>相關係數上限</h2><p>三位兩兩之間，兩區都不能超過這個數字。越低，漲跌越不同步。</p><div class="minutes two">'+CAPS.map(v=>'<button type="button" class="pickbtn" data-cap="'+v+'" aria-pressed="'+(v===army.cap)+'"><i aria-hidden="true">✓</i>'+v+'</button>').join('')+'</div><h2 class="second">徽章條件</h2><ul><li>三種職業各一位，地圖不同</li><li>資金各三分之一</li><li>樣本內練功區夏普值至少 1.00</li><li>樣本外實戰區夏普值至少達到 0050'+(H?'<b>'+format(H.test.sharpe)+'</b>':'')+'</li><li>兩區最大跌幅都低於 0050'+(H?'<b>練功 '+n1(H.train.mdd)+'、實戰 '+n1(H.test.mdd)+'</b>':'')+'</li><li>夏普值下滑不超過 0.50</li></ul></section></div>'
 +(left?'<p class="caption">另有 '+left+' 位的結束日不同，或需要重新載入自備行情，這次沒有列入。</p>':'')
}
function countArmy(){
 const l=armyPeople(),all=armyPool()
 for(const r of JOBS)document.querySelector('[data-acount="'+r+'"]').textContent=all.some(m=>m.role===r)?'已選 '+l.filter(m=>m.role===r).length+' / '+all.filter(m=>m.role===r).length+' 位':'0 位'
 const empty=JOBS.filter(r=>all.some(m=>m.role===r)&&!l.some(m=>m.role===r));$('armyGo').disabled=!!empty.length
 $('armySum').textContent=empty.length?'請至少勾選一張 '+empty.map(r=>roles[r].job).join('、')+' 的地圖':''
}
/* 帶玩家到第 I 關的參數掃描，先勾好適合的職業和地圖。 */
function hire(r){
 if(!mapsOpen()||!scanOpen()){message('完成 '+(mapsOpen()?SCAN_AT:MAPS_AT)+' 次出征，開啟新地圖和參數掃描後，就能前往招募。');return}
 openScan();scanEdit=true;picks.roles=new Set([r]);picks.stops=new Set(choices().stops);picks.atrs=new Set(['14']);if(r==='Orbit'){picks.mas=new Set(choices().mas);picks.sds=new Set(choices().sds)};picks.maps=new Set(r==='Orbit'?MAGE_MAPS.filter(mapShown):mapsIn('台灣市場'))
 picks.tfs=new Set(choices().tfs.filter(k=>r!=='Orbit'||!isMinute(k)));scanScene()
}

/* ---------- 計算 ---------- */
const curveBank=new Map(),zoneBank=new Map(),curveKey=m=>memberKey(m)+JSON.stringify(cfgOf(m))+mapsOf(m).slice(1).map(k=>'&'+k).join('')
/* 第 V 關帶上多商品的夥伴，資金平均分給每一張地圖。soloOf 拆成一張地圖一位，分開計算後再合併。 */
const mapsOf=m=>[m.market,...(m.quest?.[5]?.done&&m.quest[5].kept&&m.quest[5].maps||[])]
const soloOf=m=>mapsOf(m).map(k=>({...m,market:k,quest:{...m.quest,5:{...m.quest?.[5],maps:null}}}))
const marketText=m=>{const n=mapsOf(m).length;return m.market+(n>1?' 等 '+n+' 張':'')}
/* 0050 的交易日當作共同日曆。a 是起點，b 是樣本外實戰區第一天，n 是總天數。 */
function calendar(until){
 const d=dates(until),n=x=>Date.parse(x+'T00:00:00Z')/864e5,i=BENCH.days.findIndex(t=>t>=n(d.a)),j=BENCH.days.findLastIndex(t=>t<n(d.e)),days=BENCH.days.slice(i,j+1)
 return {days,b:days.findIndex(t=>t>=n(d.m)),n:days.length,hold:Float64Array.from(BENCH.close.slice(i,j+1))}
}
/* 沒有交易的日子沿用前一天淨值，再以第一天為 1。 */
function onCalendar(C,days,eq){
 const out=new Float64Array(C.n);let k=-1;for(let i=0;i<C.n;i++){while(k+1<days.length&&days[k+1]<=C.days[i])k++;out[i]=k<0?eq[0]:eq[k]}
 const s=out[0];for(let i=0;i<C.n;i++)out[i]/=s;return out
}
/* 一段淨值的夏普值、最大跌幅、年化，算法和引擎的 seg_metrics 相同。 */
function zoneStats(e,C,i,j){
 let top=e[i],mdd=0,sum=0,sq=0,day=0,bottom=e[i];const n=j-i-1
 for(let k=i+1;k<j;k++){const r=e[k]/e[k-1]-1;sum+=r;sq+=r*r;if(-r>day)day=-r;if(e[k]<bottom)bottom=e[k];if(e[k]>top)top=e[k];else{const d=1-e[k]/top;if(d>mdd)mdd=d}}
 const avg=sum/n,sd=Math.sqrt(Math.max(0,sq/n-avg*avg));return {sharpe:sd>1e-12?avg/sd*Math.sqrt(252):0,mdd:mdd*100,day:day*100,low:(1-bottom/e[i])*100,cagr:((e[j-1]/e[i])**(365.25/(C.days[j-1]-C.days[i]))-1)*100}
}
/* 每日報酬減平均後化為單位向量，兩個向量相乘就是相關係數。沒有交易時回傳 null。 */
function unitReturns(e,i,j){
 const r=new Float64Array(j-i-1);let s=0;for(let k=0;k<r.length;k++)s+=r[k]=e[i+k+1]/e[i+k]-1
 s/=r.length;let q=0;for(let k=0;k<r.length;k++)q+=(r[k]-=s)**2
 if(q<1e-18)return null;q=Math.sqrt(q);for(let k=0;k<r.length;k++)r[k]/=q;return r
}
const dot=(a,b)=>{let s=0;for(let k=0;k<a.length;k++)s+=a[k]*b[k];return s}
/* 多條淨值合併。資金平均分配，樣本外實戰區第一天收盤重新平均分配一次。 */
function blend(list,C){
 const out=new Float64Array(C.n),q=C.b;for(let i=0;i<=q;i++)for(const e of list)out[i]+=e[i]/list.length
 const base=out[q];for(let i=q+1;i<C.n;i++){let s=0;for(const e of list)s+=e[i]/e[q]/list.length;out[i]=base*s}
 return out
}
const armyJudge=(t,v,H)=>[t.sharpe>=1,v.sharpe>=H.test.sharpe,t.mdd<H.train.mdd,v.mdd<H.test.mdd,t.sharpe-v.sharpe<=.5].every(Boolean)
/* 整理淨值佔整體的比例。組合越多，後面的比較越花時間。 */
const armyShare=l=>{const n=JOBS.reduce((s,r)=>s*l.filter(m=>m.role===r).length,1);return n>2e5?.85:.98}
async function loadCurves(people,id,step){
 const jobs=[],by=new Map(),failed=[]
 for(const m of people.flatMap(soloOf)){const k=curveKey(m);if(curveBank.has(k))continue;if(!by.has(m.market))by.set(m.market,new Map());by.get(m.market).set(k,m)}
 for(const [k,g] of by){const l=[...g];for(let i=0;i<l.length;i+=200)jobs.push([k,l.slice(i,i+200)])}
 const work={kind:'army',units:jobs.map(j=>j[1].reduce((s,[,m])=>s+workOf(m.role,m.tf),0))}
 for(const [i,[k,l]] of jobs.entries()){
 if(step)step(k,i,jobs.length);else army.run={title:'整理每位夥伴的八年淨值',lo:0,hi:armyShare(people),done:i,total:jobs.length,text:k+' '+mapName(k),work};if(!step)$('armyProg').innerHTML=armyProg()
 const cached=builtinCache.has(k),x=l[0][1]
 try{
 const file=await loadBuiltin(fileBank.get(k),id,k);if(id!==token)return
 const r=await compute({market:k,end:x.end,...(x.own?{us:!!fileMeta.get(k)?.us}:{sourceMinutes:5}),mode:'campaign',phase:'army',detail:true,members:l.map(([,m],n)=>({id:String(n),role:m.role,tf:m.tf,stop:m.stop,atr:atrOf(m),...bbPart(m),cfg:cfgOf(m)}))},file,id);if(id!==token)return
 r.members.forEach(y=>{const key=l[+y.id][0];if(y.error)failed.push(l[+y.id][1].name+'：'+y.error);else{zoneBank.set(key,y.zones);curveBank.set(key,onCalendar(calendar(x.end),r.days,y.eq))}})
 }catch(e){if(id!==token)return;failed.push(k+'：'+String(e.message).slice(0,120))}
 if(!cached&&jobs[i+1]?.[0]!==k)builtinCache.delete(k)
 }
 for(const m of people){const l=soloOf(m);if(l.length<2)continue;const e=l.map(x=>curveBank.get(curveKey(x)));if(e.every(Boolean))curveBank.set(curveKey(m),blend(e,calendar(m.end)))}
 return failed
}
async function armyRun(){
 if(busy)return
 const id=++token,people=armyPeople(),end=armyEnd(),H=benchOf(end),missing=JOBS.filter(r=>!people.some(m=>m.role===r));lastError=''
 if(!H){message('0050 的行情沒有涵蓋這段期間，無法比較。請調整結束日。');return}
 if(missing.length){army.res={missing,list:[]};return armyEnded(true)}
 busy=true;army.step='run';army.res=null;batch=null;army.run={title:'整理每位夥伴的八年淨值',lo:0,hi:armyShare(people),done:0,total:1,text:'',left:''};identity();armyScene()
 const failed=await loadCurves(people,id);if(id!==token||!failed)return
 const C=calendar(end),seen=new Set(),G={Aero:[],Breach:[],Orbit:[]}
 /* 淨值完全相同的夥伴只留一位，例如帶了沒有作用的設定。 */
 for(const m of people){
 const e=curveBank.get(curveKey(m));if(!e)continue
 const sig=m.role+m.market+e[C.b-1]+'|'+e[C.b+300]+'|'+e[C.n-1]+'|'+e[300]+'|'+e[700];if(seen.has(sig))continue;seen.add(sig)
 const u=[unitReturns(e,0,C.b),unitReturns(e,C.b,C.n)];if(!u[0]||!u[1])continue
 const now=nowOf(m);G[m.role].push({m,e,u,w:Float64Array.from(e,(v,i)=>i<C.b?v:v/e[C.b]),trades:[now.train.trades,now.test.trades]})
 }
 const [A,B,O]=JOBS.map(r=>G[r]),cap=army.cap,best=new Map(),hi=armyShare(people),f={all:A.length*B.length*O.length,maps:0,corr:0,pass:0},cor=(x,y)=>[dot(x.u[0],y.u[0]),dot(x.u[1],y.u[1])],low=c=>c[0]<=cap&&c[1]<=cap
 const apart=(x,y)=>{const l=mapsOf(y.m);return !mapsOf(x.m).some(k=>l.includes(k))},okBO=B.map(b=>O.map(o=>apart(b,o))),okAO=A.map(a=>O.map(o=>apart(a,o))),BO=B.map(b=>O.map(o=>cor(b,o))),AO=A.map(a=>O.map(o=>cor(a,o))),two=new Float64Array(C.n),e=new Float64Array(C.n);let tick=Date.now()
 for(let i=0;i<A.length;i++)for(let j=0;j<B.length;j++){
 if(Date.now()-tick>60){
 army.run={title:'比較所有組合',lo:hi,hi:1,plain:true,done:i,total:A.length,text:'通過 '+f.pass.toLocaleString()+' 組',left:''};$('armyProg').innerHTML=armyProg()
 await new Promise(r=>setTimeout(r));if(id!==token)return;tick=Date.now()
 }
 const a=A[i],b=B[j];if(!apart(a,b))continue
 let ab=null,made=false
 for(let k=0;k<O.length;k++){
 const o=O[k];if(!okAO[i][k]||!okBO[j][k])continue
 f.maps++;if(!low(BO[j][k])||!low(AO[i][k]))continue
 ab??=cor(a,b);if(!low(ab))continue
 f.corr++;if(!made){for(let t=0;t<C.n;t++)two[t]=a.w[t]+b.w[t];made=true}
 for(let t=0;t<C.n;t++)e[t]=(two[t]+o.w[t])/3
 const tr=zoneStats(e,C,0,C.b);if(!(tr.sharpe>=1))continue
 const te=zoneStats(e,C,C.b,C.n);tr.trades=a.trades[0]+b.trades[0]+o.trades[0];te.trades=a.trades[1]+b.trades[1]+o.trades[1]
 if(!armyJudge(tr,te,H))continue
 f.pass++;const key=[a,b,o].map(x=>mapsOf(x.m).join('+')).join('|'),avg=(tr.sharpe+te.sharpe)/2,old=best.get(key)
 if(!old||avg>old.avg)best.set(key,{who:[a.m,b.m,o.m],train:tr,test:te,avg,corr:[[ab[0],AO[i][k][0],BO[j][k][0]],[ab[1],AO[i][k][1],BO[j][k][1]]]})
 }
 }
 army.res={end,cap,f,H,failed,used:[A.length,B.length,O.length],unique:best.size,list:[...best.values()]};armySort();busy=false;armyEnded(true)
}
function armySort(){
 const by={avg:x=>x.avg,train:x=>x.train.sharpe,test:x=>x.test.sharpe,corr:x=>-Math.max(...x.corr.flat())}[army.sort];army.res.list.sort((a,b)=>by(b)-by(a));army.show=0
}
function armyEnded(done){
 busy=false;army.run=null;army.step=army.res?'list':'pick'
 identity();armyScene();$('live').textContent=army.res?.list.length?'掃描完成，找到 '+army.res.list.length+' 種組合。':'掃描完成。'
}
async function armyStop(){
 token++;if(native){try{await req('stop','')}catch{}}else{worker?.terminate();worker=null}
 army.res=null;armyEnded(false)
}
const armyProg=()=>{const p=army.run;return '<p><b>'+p.title+'</b>　'+p.done+' / '+p.total+'　'+escapeHtml(p.text)+'</p>'+batchBar(p.done,p.total,p.lo||0,p.hi||1,p.plain,p.work)+'<small id="loadingMessage" role="status">計算中…</small>'+'<small id="batchLeft"></small>'}

/* ---------- 排名 ---------- */
const pairs=[['Aero','Breach'],['Aero','Orbit'],['Breach','Orbit']]
const gear=m=>gearOf(m)+'・'+tfNames[m.tf]
const sameArmy=x=>save.armies.find(a=>a.end===army.res.end&&a.who.every((w,i)=>w.key===curveKey(x.who[i])))
function armyList(){
 const R=army.res
 if(R.missing)return '<section class="parchment qs-empty"><h2>還缺 '+R.missing.map(r=>roles[r].job).join('、')+'</h2><p>每支軍隊需要三種職業各一位。帶他們完成前五關，再回來掃描。</p>'+(R.missing.includes('Aero')?'<p>Aero 靠均線交叉進場，盤中的分 K 訊號較多，比較容易通關。</p>':'')+'<div class="army-hires">'+R.missing.map(r=>'<button type="button" class="secondary" data-hire="'+r+'">招募 '+roles[r].job+'</button>').join('')+'</div></section>'
 const f=R.f,num=v=>v.toLocaleString(),funnel='<p class="army-funnel">'+[['全部組合',f.all],['地圖不同',f.maps],['相關係數 '+R.cap+' 以下',f.corr],['符合徽章條件',f.pass]].map(([t,v])=>'<span>'+t+' <b>'+num(v)+'</b></span>').join('<i>➜</i>')+'</p>'+(R.failed.length?'<p class="notice">'+R.failed.length+' 筆無法計算　'+R.failed.slice(0,3).map(escapeHtml).join('　')+'</p>':'')
 if(!R.list.length)return funnel+'<section class="parchment qs-empty"><h2>這次沒有符合條件的軍隊</h2><p>可以放寬相關係數上限，或招募更多不同地圖的夥伴。</p></section>'
 const top=R.list.slice(0,ARMY_SHOW),x=top[army.show],sorts={avg:'兩區平均',train:'練功夏普值',test:'實戰夏普值',corr:'相關性低'}
 const line=(y,i)=>'<tr class="'+(i===army.show?'on':'')+'"><td><button data-arow="'+i+'" aria-pressed="'+(i===army.show)+'"><b>'+(i+1)+'</b></button></td>'+y.who.map(m=>'<td class="l">'+escapeHtml(m.name)+'<small>'+escapeHtml(marketText(m))+'</small></td>').join('')+'<td>'+format(y.train.sharpe)+'</td><td>'+format(y.test.sharpe)+'</td><td>'+cf(Math.max(...y.corr.flat()))+'</td></tr>'
 const row=(t,k,d,u)=>'<tr><th scope="row">'+t+'</th>'+['train','test'].map(z=>'<td><b>'+format(x[z][k],d)+u+'</b>'+(k==='trades'?'':'<small>0050 '+format(R.H[z][k],d)+u+'</small>')+'</td>').join('')+'</tr>'
 return funnel+'<div class="qs-result army-result"><section class="parchment qs-list"><div class="army-sort"><span>排名依</span>'+Object.entries(sorts).map(([k,t])=>'<button type="button" class="pickbtn" data-asort="'+k+'" aria-pressed="'+(k===army.sort)+'"><i aria-hidden="true">✓</i>'+t+'</button>').join('')+'</div><table><thead><tr><th scope="col">名次</th><th scope="col" class="l">Aero</th><th scope="col" class="l">Breach</th><th scope="col" class="l">Orbit</th><th scope="col">練功夏普值</th><th scope="col">實戰夏普值</th><th scope="col">最高相關</th></tr></thead><tbody>'+top.map(line).join('')+'</tbody></table></section>'
 +'<section class="parchment qs-detail army-detail"><div class="army-trio">'+x.who.map(m=>'<div>'+sprite(m.role,'happy',4)+'<b>'+escapeHtml(m.name)+'</b><span>'+escapeHtml(marketText(m))+(mapsOf(m).length>1?'':' '+escapeHtml(m.mapName))+'</span><small>'+gear(m)+'</small></div>').join('')+'</div><table class="army-score"><thead><tr><td></td><th scope="col">樣本內練功區</th><th scope="col">樣本外實戰區</th></tr></thead><tbody>'+row('夏普值','sharpe',2,'')+row('最大跌幅 MDD','mdd',1,'%')+row('CAGR','cagr',1,'%')+row('進場次數','trades',0,' 次')+pairs.map((p,i)=>'<tr class="cor"><th scope="row">'+p.join(' 與 ')+' 相關</th><td>'+cf(x.corr[0][i])+'</td><td>'+cf(x.corr[1][i])+'</td></tr>').join('')+'</tbody></table></section></div>'
 +'<p class="caption">共 '+num(R.unique)+' 種地圖搭配符合條件，每種只留最好的一組，列出前 '+top.length+' 名。名單看過實戰成績才排出來，未來的表現通常不會這麼好。</p>'
}
const badgeStrip=()=>save.armies.length?'<div class="badge-strip"><span>我的徽章</span>'+save.armies.slice(-6).reverse().map(a=>'<button type="button" data-badge="'+escapeHtml(a.id)+'"><img src="badge.webp" alt=""><small>'+a.who.map(w=>escapeHtml(w.market)).join('・')+'</small></button>').join('')+'</div>':''
function armyScene(){
 if(!veterans().length)return openTeam()
 const y=army.step,x=army.res?.list[army.show],had=x&&sameArmy(x)
 const acts=y==='run'?'<button class="danger" id="armyStop">停止掃描</button>':y==='list'?'<button class="secondary" id="armyAgain">重新選擇</button>'+(x?'<button class="primary" id="armyTake">'+(had?'查看這支軍隊的報告書':'選定這支軍隊，領取徽章')+'</button>':''):'<button class="secondary" id="armyBack">我的軍隊</button><span id="armySum" class="qs-sum"></span><button class="primary" id="armyGo">開始掃描軍隊</button>'
 $('stage').innerHTML='<div class="scene">'+heading('第 VI 關','C-BOT 全境指揮官',y==='list'?'比較彼此低相關的組合，選出你的軍隊。':'Aero、Breach、Orbit 各一位，組成漲跌不同步的軍隊。')+notice()+(y==='run'?'<section class="parchment scan-wait">'+Art.arenas(JOBS,4)+'<div id="armyProg">'+armyProg()+'</div></section>':y==='list'?armyList():badgeStrip()+armyPick())+'<div class="scene-actions">'+acts+'</div></div>'
 const on=(id,f)=>{if($(id))$(id).onclick=f},each=(q,f)=>document.querySelectorAll(q).forEach(f),redraw=()=>{const a=document.activeElement?.dataset||{},t=document.querySelector('.qs-list')?.scrollTop;armyScene();still();const l=document.querySelector('.qs-list');if(l)l.scrollTop=t;for(const k of['arow','asort','cap'])if(a[k])document.querySelector('[data-'+k+'="'+a[k]+'"]')?.focus({preventScroll:true})}
 on('armyBack',()=>openTeam());on('armyStop',armyStop);on('armyAgain',()=>{army.step='pick';armyScene()});on('armyGo',armyRun)
 on('armyTake',()=>had?openReport(had.id):takeArmy(x))
 each('[data-badge]',b=>b.onclick=()=>openReport(b.dataset.badge));each('[data-hire]',b=>b.onclick=()=>hire(b.dataset.hire))
 each('[data-cap]',b=>b.onclick=()=>{army.cap=+b.dataset.cap;each('[data-cap]',z=>z.setAttribute('aria-pressed',z===b))})
 each('[data-arow]',b=>b.onclick=()=>{army.show=+b.dataset.arow;redraw()});each('[data-asort]',b=>b.onclick=()=>{army.sort=b.dataset.asort;armySort();redraw()})
 each('[data-amap]',b=>b.onchange=()=>{army.off[b.checked?'delete':'add'](b.dataset.amap);countArmy()})
 const all=(r,yes)=>{each('[data-amap]',b=>{if(b.dataset.amap.startsWith(r+'|')){b.checked=yes;army.off[yes?'delete':'add'](b.dataset.amap)}});countArmy()}
 each('[data-aall]',b=>b.onclick=()=>all(b.dataset.aall,true));each('[data-anone]',b=>b.onclick=()=>all(b.dataset.anone,false))
 if(y==='pick')countArmy()
}

/* ---------- 徽章與紀錄 ---------- */
const toSeg=s=>({sharpe:s.sharpe,mdd:s.mdd,cagr:s.cagr,trades:s.trades||0})
function takeArmy(x){
 const R=army.res,C=calendar(R.end),es=x.who.map(m=>curveBank.get(curveKey(m))),all=blend(es,C),hold=Float64Array.from(C.hold,v=>v/C.hold[0]),series=[all,...es,hold]
 const at=[];for(let i=0;i<C.n;i+=5)at.push(i);if(at.at(-1)!==C.n-1)at.push(C.n-1)
 /* 回檔每五天取最深的一天，圖上才不會漏掉最低點。 */
 const deep=e=>{let top=0;const d=Array.from(e,v=>{top=Math.max(top,v);return (1-v/top)*100});return at.map((i,k)=>+Math.max(...d.slice(k?at[k-1]+1:0,i+1)).toFixed(1))}
 const years={},yr=i=>new Date(C.days[i]*864e5).getUTCFullYear();for(let i=1;i<C.n;i++)(years[yr(i)]??=[i-1,i])[1]=i
 const a={id:newId(),made:new Date().toLocaleDateString('sv-SE'),end:R.end,cap:R.cap,avg:x.avg,train:toSeg(x.train),test:toSeg(x.test),hold:{train:toSeg(R.H.train),test:toSeg(R.H.test)},corr:x.corr.map(l=>[...l]),
 who:x.who.map(m=>{const s=nowOf(m);return {key:curveKey(m),name:m.name,role:m.role,market:m.market,mapName:m.mapName+(mapsOf(m).length>1?' 等 '+mapsOf(m).length+' 張':''),tf:m.tf,stop:m.stop,atr:atrOf(m),...bbPart(m),levels:[2,3,4,5].map(n=>m.quest?.[n]?.kept?m.quest[n].labels.join('、'):''),train:toSeg(s.train),test:toSeg(s.test)}}),
 mid:at.findIndex(i=>i>=C.b),days:at.map(i=>C.days[i]),lines:series.map(e=>at.map(i=>Math.round(e[i]*1e6))),deep:[deep(all),deep(hold)],years:Object.entries(years).map(([y,[i,j]])=>[+y,...series.map(e=>+((e[j]/e[i]-1)*100).toFixed(1))])}
 const first=!leverOpen();save.armies.push(a);persist();identity();reportId=a.id
 $('badgeWho').textContent=a.who.map(w=>w.name).join('、')+' 組成軍隊。樣本內練功區夏普值達到 1.00，樣本外實戰區夏普值不輸 0050 長期持有，兩區最大跌幅都較低。'+(first?'槓桿交易地圖也開放了。':'');$('badgeDialog').showModal()
}
$('badgeStay').onclick=()=>{$('badgeDialog').close();if(scene==='army')armyScene()}
$('badgeDialog').oncancel=e=>{e.preventDefault();$('badgeStay').click()}
$('badgeOpen').onclick=()=>{$('badgeDialog').close();openReport(reportId)}
/* 存檔檢查：徽章資料只接受預期的格式。 */
function cleanArmies(list){
 const ok=Number.isFinite,str=(s,n)=>String(s??'').slice(0,n),seg=s=>{if(!s||!['sharpe','mdd','cagr','trades'].every(k=>ok(s[k])))throw 0;return toSeg(s)},nums=(l,n)=>{if(!Array.isArray(l)||l.length!==n||!l.every(ok))throw 0;return [...l]}
 return (Array.isArray(list)?list:[]).slice(-50).map(a=>{try{
 const n=a.days.length;if(n<20||n>900||a.who.length!==3||a.lines.length!==5||a.deep.length!==2||!/^\d{4}-\d{2}-\d{2}$/.test(a.end)||!(a.mid>0&&a.mid<n)||!Array.isArray(a.years)||a.years.length>12)return null
 return {id:str(a.id,40),made:str(a.made,10),end:a.end,cap:+a.cap||.3,avg:+a.avg||0,train:seg(a.train),test:seg(a.test),hold:{train:seg(a.hold.train),test:seg(a.hold.test)},corr:[nums(a.corr[0],3),nums(a.corr[1],3)],
 who:a.who.map((w,i)=>{if(w.role!==JOBS[i]||!tfNames[w.tf]||!(w.stop>=1&&w.stop<=6))throw 0;return {key:str(w.key,600),name:englishName(str(w.name,14)),role:w.role,market:str(w.market,24),mapName:str(w.mapName,40),tf:w.tf,stop:+w.stop,atr:atrOf(w),...bbPart(w),levels:[0,1,2,3].map(k=>str(w.levels?.[k],200)),train:seg(w.train),test:seg(w.test)}}),
 mid:Math.floor(a.mid),days:nums(a.days,n),lines:a.lines.map(l=>nums(l,n)),deep:a.deep.map(l=>nums(l,n)),years:a.years.map(y=>nums(y,6))}
 }catch{return null}}).filter(Boolean)
}

/* ---------- 報告書畫面 ---------- */
const reportArmy=()=>save.armies.find(a=>a.id===reportId)
function openReport(id){if(busy)return;reportId=id;reportTab='army';lastError='';go('report')}
const RULES_OF={Aero:['EMA 20 由下往上穿越 EMA 50，下一根開盤進場','EMA 20 由上往下穿越 EMA 50，下一根開盤出場'],Breach:['收盤價高於前 20 根 K 棒的最高價，下一根開盤進場','獲利達到停損距離的 1.5 倍（1.5R）時停利出場'],Orbit:['收盤價低於布林下軌（{bb}），下一根開盤進場','收盤價回到布林中軌以上，下一根開盤出場']}
const rulesOf=w=>RULES_OF[w.role].map(t=>t.replace('{bb}',()=>bbText(bbOf(w))))
const stopText=w=>'進場價往下 '+stopGear(w)+'，碰到就出場'
const levelText=(w,i)=>w.levels[i]||'不加濾網'
/* 折線圖。series 是 [數列, 顏色, 線寬, 虛線]。 */
function reportChart(a,series,w=860,h=300){
 const L=58,R=10,T=10,B=24,all=series.flatMap(s=>s[0]),lo=Math.min(...all),hi=Math.max(...all),step=[1e5,2e5,5e5,1e6,2e6,5e6,1e7,2e7,5e7].find(s=>(hi-lo)/s<=5)||1e8,a0=Math.floor(lo/step)*step,b0=Math.ceil(hi/step)*step
 const x=i=>L+(a.days[i]-a.days[0])/(a.days.at(-1)-a.days[0])*(w-L-R),y=v=>T+(b0-v)/(b0-a0)*(h-T-B);let s='<rect x="'+x(a.mid)+'" y="'+T+'" width="'+(w-R-x(a.mid))+'" height="'+(h-T-B)+'" fill="#e3e9d0" opacity=".6"/>'
 for(let v=a0;v<=b0;v+=step)s+='<line x1="'+L+'" x2="'+(w-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#dccfae"/><text x="'+(L-7)+'" y="'+(y(v)+4)+'" text-anchor="end">'+v/1e4+' 萬</text>'
 let last=0;a.days.forEach((d,i)=>{const yy=new Date(d*864e5).getUTCFullYear();if(i&&yy!==last)s+='<text x="'+x(i)+'" y="'+(h-6)+'" text-anchor="middle">'+yy+'</text>';last=yy})
 s+='<text x="'+(x(a.mid)-8)+'" y="'+(T+14)+'" text-anchor="end" class="zone">樣本內練功區</text><text x="'+(x(a.mid)+8)+'" y="'+(T+14)+'" class="zone">樣本外實戰區</text>'
 return '<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="八年淨值曲線">'+s+series.map(([l,c,sw,dash])=>'<polyline fill="none" stroke="'+c+'" stroke-width="'+sw+'" stroke-linejoin="round" '+(dash?'stroke-dasharray="6 4" ':'')+'points="'+l.map((v,i)=>x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ')+'"/>').join('')+'</svg>'
}
const legend=l=>'<p class="report-key">'+l.map(([t,c,dash])=>'<span><i style="border-top:3px '+(dash?'dashed':'solid')+' '+c+'"></i>'+escapeHtml(t)+'</span>').join('')+'</p>'
function reportScene(){
 const a=reportArmy();if(!a)return openArmy()
 const d=dates(a.end),t=reportTab,i=JOBS.indexOf(t),w=a.who[i],cols=[['army','軍隊',a.train,a.test],...a.who.map(v=>[v.role,roles[v.role].job,v.train,v.test]),['hold','0050 長期持有',a.hold.train,a.hold.test]]
 const cell=(k,f,u)=>cols.map(c=>'<td class="'+c[0]+'">'+format(c[2][k],f)+u+'<b>'+format(c[3][k],f)+u+'</b></td>').join('')
 const main=t==='army'?'<table class="report-table"><thead><tr><th scope="col">樣本內練功區<b>樣本外實戰區</b></th>'+cols.map(c=>'<th scope="col"><i style="background:'+JOB_COLOR[c[0]]+'"></i>'+c[1]+'</th>').join('')+'</tr></thead><tbody><tr><th scope="row">夏普值</th>'+cell('sharpe',2,'')+'</tr><tr><th scope="row">最大跌幅 MDD</th>'+cell('mdd',1,'%')+'</tr><tr><th scope="row">CAGR</th>'+cell('cagr',1,'%')+'</tr></tbody></table>'+legend([['軍隊',JOB_COLOR.army],['0050 長期持有',JOB_COLOR.hold,1]])
 :'<dl class="report-rules"><div><dt>進場</dt><dd>'+rulesOf(w)[0]+'</dd></div><div><dt>出場</dt><dd>'+rulesOf(w)[1]+'</dd></div><div><dt>停損</dt><dd>'+stopText(w)+'</dd></div>'+[2,3,4,5].map((n,k)=>'<div><dt>'+LEVEL[n].name+'</dt><dd>'+escapeHtml(levelText(w,k))+'</dd></div>').join('')+'</dl><table class="report-table one"><thead><tr><td></td><th scope="col">夏普值</th><th scope="col">最大跌幅 MDD</th><th scope="col">CAGR</th><th scope="col">進場次數</th></tr></thead><tbody>'+[['樣本內練功區',w.train],['樣本外實戰區',w.test]].map(([n,s])=>'<tr><th scope="row">'+n+'</th><td>'+format(s.sharpe)+'</td><td>'+n1(s.mdd)+'</td><td>'+n1(s.cagr)+'</td><td>'+s.trades+'</td></tr>').join('')+'</tbody></table>'+legend([[w.name,JOB_COLOR[t]],['0050 長期持有',JOB_COLOR.hold,1]])
 $('stage').innerHTML='<div class="scene">'+heading('第 VI 關','軍隊報告書',d.a+' 至 '+d.testLast)+notice()+'<div class="report"><aside class="parchment report-side"><img src="badge.webp" alt="C-BOT 全境指揮官徽章"><p>'+a.made+' 獲得</p><h3>相關係數</h3><table><thead><tr><td></td><th scope="col">練功</th><th scope="col">實戰</th></tr></thead><tbody>'+pairs.map((p,k)=>'<tr><th scope="row">'+p.join(' 與 ')+'</th><td>'+cf(a.corr[0][k])+'</td><td>'+cf(a.corr[1][k])+'</td></tr>').join('')+'</tbody></table></aside><section class="parchment report-main"><div class="report-tabs" role="group" aria-label="報告內容">'+[['army','軍隊總覽'],...a.who.map(v=>[v.role,roles[v.role].job+'　'+v.market])].map(([k,n])=>'<button type="button" class="pickbtn" data-rtab="'+k+'" aria-pressed="'+(k===t)+'"><i aria-hidden="true">✓</i>'+escapeHtml(n)+'</button>').join('')+'</div>'+main+'<div class="report-chart" id="reportChart"></div></section></div><div class="scene-actions">'+backBtn('reportBack','返回')+'<button class="secondary" id="reportCsv">匯出策略細節 CSV</button><button class="primary" id="reportPdf">匯出報告書 PDF</button></div></div>'
 drawReport();document.querySelectorAll('[data-rtab]').forEach(b=>b.onclick=()=>{reportTab=b.dataset.rtab;reportScene();still();document.querySelector('[data-rtab="'+reportTab+'"]').focus({preventScroll:true})})
 $('reportBack').onclick=openArmy;$('reportCsv').onclick=()=>download(reportName(a,'策略細節')+'.csv',reportCsv(a))
 $('reportPdf').onclick=async e=>{const b=e.currentTarget;b.disabled=true;b.textContent='製作中…';try{saveBlob(reportName(a,'軍隊報告書')+'.pdf',await reportPdf(a))}catch{lastError='PDF 沒有做成，請再試一次。';return reportScene()}b.disabled=false;b.textContent='匯出報告書 PDF'}
}
/* 圖的大小跟著版面走，畫面不必捲動。 */
function drawReport(){
 const box=$('reportChart'),a=reportArmy();if(!box||!a)return
 const i=reportTab==='army'?0:JOBS.indexOf(reportTab)+1;box.innerHTML='';const w=Math.max(300,box.clientWidth),h=Math.max(110,box.clientHeight)
 box.innerHTML=reportChart(a,[[a.lines[4],JOB_COLOR.hold,2,1],[a.lines[i],JOB_COLOR[reportTab],2.8]],w,h)
}
addEventListener('resize',()=>{if(scene==='report')drawReport()})
const reportName=(a,t)=>'量化冒險誌_'+t+'_'+a.who.map(w=>w.market).join('_').replace(/[^\w]/g,'_')
function saveBlob(name,blob){const x=document.createElement('a');x.download=name;x.href=URL.createObjectURL(blob);x.click();setTimeout(()=>URL.revokeObjectURL(x.href),4000)}

/* ---------- CSV ---------- */
function reportCsv(a){
 const d=dates(a.end),safe=v=>{v=String(v);if(typeof v==='string'&&/^[=+@\t\r]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'},f=(v,n=2)=>(+v).toFixed(n),zone=s=>[f(s.sharpe),f(s.mdd),f(s.cagr),s.trades]
 const head=['項目','夥伴','地圖','資金比重','K 棒週期','進場規則','出場規則','停損','停損 ATR 倍數','ATR 天數',...[2,3,4,5].map(n=>'第'+LEVEL[n].no+'關 '+LEVEL[n].name),'練功夏普值','練功最大跌幅%','練功 CAGR%','練功進場次數','實戰夏普值','實戰最大跌幅%','實戰 CAGR%','實戰進場次數']
 const rows=[head,...a.who.map(w=>[w.role,w.name,w.market+' '+w.mapName,'三分之一',tfNames[w.tf],...rulesOf(w),stopText(w),w.stop,atrOf(w),...[0,1,2,3].map(k=>levelText(w,k)),...zone(w.train),...zone(w.test)]),['軍隊合併','','','100%','','','','','','','','','','',...zone(a.train),...zone(a.test)],['0050 長期持有','','0050 元大台灣50','','','','','','','','','','','',...zone(a.hold.train).slice(0,3),'',...zone(a.hold.test).slice(0,3),''],[],
 ['相關係數','樣本內練功區','樣本外實戰區'],...pairs.map((p,k)=>[p.join(' 與 '),cf(a.corr[0][k]),cf(a.corr[1][k])]),[],['期間','開始','結束'],['樣本內練功區',d.a,d.trainLast],['樣本外實戰區',d.m,d.testLast],[],['說明','每邊成本 0.3%，只做多，台股以 1000 股為單位。兩區開始時各分三分之一資金，區內不再平衡，重新分配的成本未計入。0050 長期持有是價格報酬，不含配息，也未計買賣成本。歷史績效不代表未來。']]
 return '\ufeff'+rows.map(r=>r.map(safe).join(',')).join('\r\n')
}

/* ---------- PDF：用畫布畫出 A4 頁面，再包成 PDF 檔，不需要連網。 ---------- */
async function reportPdf(a){
 const img=new Image();img.src='badge.webp';await img.decode();await document.fonts?.ready
 const S=2.2,PW=595,PH=842,pages=[],d=dates(a.end),M=42,ink='#33412f',soft='#6a6048',sans='"Microsoft JhengHei","PingFang TC","Noto Sans TC","Noto Sans CJK TC",sans-serif',serif='"Noto Serif TC","Noto Serif CJK TC","PMingLiU","Songti TC",Georgia,serif';let g,y
 const text=(s,x,yy,z=10,o={})=>{g.font=(o.bold?'700 ':'')+z+'px '+(o.serif?serif:sans);g.fillStyle=o.color||ink;g.textAlign=o.align||'left';g.fillText(s,x,yy)}
 const wrap=(s,x,z,w,o={})=>{g.font=z+'px '+sans;let l='';for(const c of s){if(g.measureText(l+c).width>w){text(l,x,y,z,o);y+=z*1.6;l=''}l+=c}if(l){text(l,x,y,z,o);y+=z*1.6}}
 const rule=(yy,c='#d8caab')=>{g.strokeStyle=c;g.lineWidth=.7;g.beginPath();g.moveTo(M,yy);g.lineTo(PW-M,yy);g.stroke()}
 const page=()=>{const c=document.createElement('canvas');c.width=PW*S;c.height=PH*S;g=c.getContext('2d');g.scale(S,S);g.fillStyle='#fffdf6';g.fillRect(0,0,PW,PH);g.strokeStyle='#bda474';g.lineWidth=1.2;g.strokeRect(20,20,PW-40,PH-40);pages.push(c);text('量化冒險誌　軍隊報告書',M,PH-30,8,{color:soft});text('第 '+pages.length+' 頁',PW-M,PH-30,8,{color:soft,align:'right'});y=56}
 const h2=s=>{text(s,M,y,14,{bold:1,serif:1,color:'#1f4f38'});y+=8;rule(y,'#bda474');y+=16}
 const table=(rows,ws,o={})=>{const z=o.size||9;rows.forEach((r,ri)=>{if(!ri||o.shade===ri){g.fillStyle=ri?'#e7eddb':'#1f4f38';g.fillRect(M,y-12,PW-2*M,18)}let x=M;r.forEach((s,i)=>{const right=i>0;text(s,right?x+ws[i]-6:x+6,y,z,{color:ri?ink:'#fffbe8',align:right?'right':'left',bold:!ri||!i});x+=ws[i]});y+=18;if(ri)rule(y-12)});y+=6}
 const plot=(series,h,unit,pct)=>{
 const L=M+42,R=PW-M,T=y,B=y+h-16,all=series.flatMap(s=>s[0]);let lo=pct?0:Math.min(...all),hi=Math.max(...all);const step=(pct?[2,5,10,20,50]:[1e5,2e5,5e5,1e6,2e6,5e6,1e7,2e7]).find(s=>(hi-lo)/s<=6)||1e8;lo=Math.floor(lo/step)*step;hi=Math.ceil(hi/step)*step
 const X=i=>L+(a.days[i]-a.days[0])/(a.days.at(-1)-a.days[0])*(R-L),Y=v=>pct?T+(v-lo)/(hi-lo)*(B-T):T+(hi-v)/(hi-lo)*(B-T)
 g.fillStyle='#e9eed9';g.fillRect(X(a.mid),T,R-X(a.mid),B-T)
 for(let v=lo;v<=hi;v+=step){g.strokeStyle='#e0d5b8';g.lineWidth=.6;g.beginPath();g.moveTo(L,Y(v));g.lineTo(R,Y(v));g.stroke();text(pct?(v?'-':'')+v+'%':v/1e4+' '+unit,L-5,Y(v)+3,7.5,{align:'right',color:soft})}
 let last=0;a.days.forEach((t,i)=>{const yy=new Date(t*864e5).getUTCFullYear();if(i&&yy!==last)text(yy,X(i),B+12,7.5,{align:'center',color:soft});last=yy})
 if(!pct){text('樣本內練功區',X(a.mid)-5,T+11,8,{align:'right',color:soft});text('樣本外實戰區',X(a.mid)+5,T+11,8,{color:soft})}
 for(const [l,c,w,dash] of series){g.strokeStyle=c;g.lineWidth=w;g.lineJoin='round';g.setLineDash(dash?[4,3]:[]);g.beginPath();l.forEach((v,i)=>i?g.lineTo(X(i),Y(v)):g.moveTo(X(i),Y(v)));g.stroke()}
 g.setLineDash([]);y=B+34
 }
 const keys=l=>{let x=M;for(const [t,c,dash] of l){g.strokeStyle=c;g.lineWidth=2;g.setLineDash(dash?[4,3]:[]);g.beginPath();g.moveTo(x,y-3);g.lineTo(x+18,y-3);g.stroke();g.setLineDash([]);text(t,x+23,y,8.5);x+=g.measureText(t).width+42}y+=12}
 const pc=v=>format(v,1)+'%',names=['軍隊',...a.who.map(w=>roles[w.role].job),'0050 持有'],segs=[a,...a.who,a.hold]
 /* 第 1 頁：摘要 */
 page();g.drawImage(img,PW/2-85,48,170,170*img.height/img.width);y=258;text('軍隊報告書',PW/2,y,25,{serif:1,bold:1,align:'center',color:'#1f4f38'});y+=22;text(d.a+' 至 '+d.testLast+'　・　'+a.made+' 獲得徽章',PW/2,y,10,{align:'center',color:soft});y+=34
 h2('軍隊成員');table([['職業','夥伴','地圖','K 棒週期','停損'],...a.who.map(w=>[w.role,w.name,w.market+' '+w.mapName,tfNames[w.tf],stopGear(w)])],[90,80,155,100,86])
 y+=8;for(const [t,z] of [['樣本內練功區　'+d.a+' 至 '+d.trainLast,'train'],['樣本外實戰區　'+d.m+' 至 '+d.testLast,'test']]){h2(t);table([['',...names],['夏普值',...segs.map(s=>format(s[z].sharpe))],['最大跌幅 MDD',...segs.map(s=>pc(s[z].mdd))],['CAGR',...segs.map(s=>pc(s[z].cagr))],['進場次數',...segs.map((s,i)=>i===4?'—':String(s[z].trades))]],[91,84,84,84,84,84]);y+=6}
 y+=2;wrap('軍隊在樣本內練功區的夏普值達到 1.00，樣本外實戰區的夏普值不輸 0050 長期持有，兩區的最大跌幅都低於 0050，三位夥伴兩兩之間的相關係數都不超過 '+a.cap+'。',M,10,PW-2*M)
 /* 第 2 頁：曲線 */
 page();h2('淨值曲線（以 100 萬起算）');keys([['軍隊',JOB_COLOR.army],['0050 長期持有',JOB_COLOR.hold,1]]);plot([[a.lines[4],JOB_COLOR.hold,1.2,1],[a.lines[0],JOB_COLOR.army,2]],148,'萬')
 h2('三位夥伴的淨值曲線（以 100 萬起算）');keys(a.who.map(w=>[w.name,JOB_COLOR[w.role]]));plot([1,2,3].map(k=>[a.lines[k],JOB_COLOR[JOBS[k-1]],1.4]),112,'萬')
 h2('從高點回落的幅度');keys([['軍隊',JOB_COLOR.army],['0050 長期持有',JOB_COLOR.hold,1]]);plot([[a.deep[1],JOB_COLOR.hold,1.2,1],[a.deep[0],JOB_COLOR.army,1.6]],85,'',1)
 h2('各年報酬');table([['年度',...names],...a.years.map((r,i)=>[r[0]+(i===0||i===a.years.length-1?' *':''),...r.slice(1).map(pc)])],[91,84,84,84,84,84],{size:8.5});text('* 該年度只有部分月份。',M,y,8,{color:soft})
 /* 第 3 頁：策略細節 */
 page();a.who.forEach((w,i)=>{h2(roles[w.role].job+'　'+w.name+'　'+w.market+' '+w.mapName);for(const [k,v] of [['K 棒週期',tfNames[w.tf]],['進場',rulesOf(w)[0]],['出場',rulesOf(w)[1]],['停損',stopText(w)],...[2,3,4,5].map((n,j)=>[LEVEL[n].name,levelText(w,j)])]){text(k,M+4,y,9.5,{bold:1,color:'#80591f'});wrap(v,M+92,9.5,PW-2*M-96)}
 text('練功　夏普值 '+format(w.train.sharpe)+'　最大跌幅 '+pc(w.train.mdd)+'　CAGR '+pc(w.train.cagr)+'　／　實戰　夏普值 '+format(w.test.sharpe)+'　最大跌幅 '+pc(w.test.mdd)+'　CAGR '+pc(w.test.cagr),M+4,y+3,8.5,{color:soft});y+=26})
 h2('相關係數');table([['兩兩之間','樣本內練功區','樣本外實戰區'],...pairs.map((p,k)=>[p.join(' 與 '),cf(a.corr[0][k]),cf(a.corr[1][k])])],[211,150,150])
 h2('計算方式與限制');for(const s of ['資金：兩區開始時各分三分之一，區內不再平衡，重新分配的成本未計入。','成本：每邊 0.3%，只做多，台股以 1000 股為單位。','比較：0050 長期持有是價格報酬，不含配息，也未計買賣成本。','限制：名單看過實戰成績才排出來，實戰數字會偏樂觀，歷史績效不代表未來。'])wrap(s,M,8.8,PW-2*M,{color:soft})
 return makePdf(await Promise.all(pages.map(c=>new Promise(r=>c.toBlob(async b=>r({w:c.width,h:c.height,data:new Uint8Array(await b.arrayBuffer())}),'image/jpeg',.92)))),PW,PH)
}
function makePdf(imgs,w,h){
 const enc=new TextEncoder(),parts=[],at=[];let size=0
 const put=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);size+=b.length},obj=(n,s,data)=>{at[n]=size;put(n+' 0 obj\n'+s);if(data){put('\nstream\n');put(data);put('\nendstream')}put('\nendobj\n')}
 put('%PDF-1.4\n');put(new Uint8Array([37,226,227,207,211,10]));obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,'<</Type/Pages/Count '+imgs.length+'/Kids['+imgs.map((_,i)=>3+i*3+' 0 R').join(' ')+']>>')
 imgs.forEach((m,i)=>{const n=3+i*3,c=enc.encode('q '+w+' 0 0 '+h+' 0 0 cm /I Do Q');obj(n,'<</Type/Page/Parent 2 0 R/MediaBox[0 0 '+w+' '+h+']/Contents '+(n+1)+' 0 R/Resources<</XObject<</I '+(n+2)+' 0 R>>>>>>');obj(n+1,'<</Length '+c.length+'>>',c);obj(n+2,'<</Type/XObject/Subtype/Image/Width '+m.w+'/Height '+m.h+'/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length '+m.data.length+'>>',m.data)})
 const x=size;put('xref\n0 '+at.length+'\n0000000000 65535 f \n'+at.slice(1).map(v=>String(v).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<</Size '+at.length+'/Root 1 0 R>>\nstartxref\n'+x+'\n%%EOF');return new Blob(parts,{type:'application/pdf'})
}
