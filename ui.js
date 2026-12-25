const $=id=>document.getElementById(id)
const icons={
compass:'M12 2a10 10 0 1 0 .01 0 M12 0v4M12 20v4M0 12h4M20 12h4M17 7l-3 7-7 3 3-7zM10 10l4 4',
book:'M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15',
scroll:'M5 17V5a2 2 0 0 1 2-2h13q3 0 2 5h-4M20 3q-2 0-2 3v12q0 3-3 3H5q-3 0-3-4h11q0 4 3 4M9 8h5M9 12h5',
swords:'M3 3l4 1 12 12-3 3L4 7zM14 21l7-7M18 18l4 4M15 10l5-5 1-3-4 1-5 5M9 14l-4 4M3 14l7 7M6 18l-4 4',
shield:'M12 2q4 3 9 3v7q-1 7-9 10-8-3-9-10V5q6 0 9-3zM12 6v12',
user:'M16 7a4 4 0 1 0-8 0 4 4 0 0 0 8 0M4 21q0-7 8-7t8 7z',
bolt:'M14 2 4 14h7l-1 8 10-13h-7z',
heart:'M12 21 3 12C-2 4 7 0 12 7 17 0 26 4 21 12Z',
map:'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15M15 6v15',
upload:'M12 16V3m-6 6 6-6 6 6M3 15v6h18v-6',
spark:'M10 3Q10 12 2 12Q10 12 10 21Q10 12 18 12Q10 12 10 3M19 2v6M16 5h6',
check:'M5 12l5 5L20 7'}
const svg=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" fill="'+(k==='heart'?'#be5845':k==='bolt'?'#efbd58':'none')+'" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[k]+'"/></svg>'
document.querySelectorAll('[data-i]').forEach(i=>i.outerHTML=svg(i.dataset.i))
const roles=[['Aero','騎兵','均線交叉','快線穿越慢線，騎兵越過防線追擊。'],['Breach','砲兵','區間突破','收盤突破前 20 根高點，砲兵發射。'],['Orbit','魔法師','均值回歸','跌破布林下軌，觸發回歸魔法陣。']]
const cards=document.querySelector('.cards'),logs=[],files={},num=(v,s='')=>Number.isFinite(v)?v.toFixed(s?1:2)+s:'—'
roles.forEach(([n,c,d],i)=>{
 $('role').add(new Option(n+' ・ '+c,n));let a=document.createElement('button');a.className='card';a.style.setProperty('--p',[1.35,50.1,98.6][i]+'%')
 a.innerHTML='<span class="art"></span><span class="check">'+svg('check')+'</span><span class="name">'+n+'</span><span class="class"><b>'+c+'</b> ・ '+d+'</span>';a.onclick=()=>{$('role').selectedIndex=i;update()};cards.append(a)
})
for(let tf of ['15','30','60','90','120','240','D','2D','W'])$('tf').add(new Option(({D:'日 K', '2D':'兩日 K',W:'週 K'})[tf]||tf+' 分 K',tf))
for(let i=1;i<=5;i+=.5)$('stop').add(new Option(i+' 倍 ATR',i))
$('tf').value='60';$('stop').value='2'
const code=()=>$('market').value
let nonce=0,job
function update(){
 nonce++;if(job)job.terminate();$('play').disabled=false;$('goText').textContent='進入練功區'
 const i=$('role').selectedIndex;Array.from(cards.children).forEach((c,j)=>c.setAttribute('aria-pressed',i===j));$('hint').textContent=roles[i][3]
 $('result').hidden=true;$('err').textContent=''
 const f=files[code()];$('filename').textContent=f?f.name:'載入 '+code()+' 行情 CSV';$('browse').classList.toggle('ok',!!f)
}
document.querySelectorAll('select').forEach(s=>s.onchange=update)
$('browse').onclick=()=>$('csv').click()
$('csv').onchange=()=>{const f=$('csv').files[0];if(!f)return;$('csv').value=''
 if(f.name.toUpperCase().includes(code()==='SPY'?'0050':'SPY')){$('err').textContent='檔名與目前地圖不符，請先切換冒險地圖。';return}
 files[code()]=f;update()}
update()
$('guideBtn').onclick=()=>$('guide').showModal()
$('historyBtn').onclick=()=>{$('past').replaceChildren();if(!logs.length)$('past').textContent='尚無戰績。先選擇職業並載入行情 CSV。';for(const r of logs){const p=document.createElement('p');p.textContent=r.title+' ｜ '+r.file+' ｜ 練功區夏普 '+r.first+' ｜ 實戰區夏普 '+r.last;$('past').append(p)}$('history').showModal()}
for(let d of document.querySelectorAll('dialog'))d.querySelector('button').onclick=()=>d.close()
function download(name,rows){
 const u=URL.createObjectURL(new Blob(['\ufeff',rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})),el=document.createElement('a');el.href=u;el.download=name+'.csv';el.click();setTimeout(()=>URL.revokeObjectURL(u),3000)
}
function report(r,title,tag,file){
 const log={title,file,first:num(r.segments[0].a[0]),last:'未揭曉'};logs.unshift(log);logs.length=Math.min(logs.length,20)
 $('desc').textContent=title+' ｜ '+r.n.toLocaleString()+' 根 K 棒 ｜ '+file
 $('note').textContent='已排除 '+r.drop+' 筆重複或無效資料。交易依進場時間分段，跨段持倉延續。'
 function part(i){
 let {a,bh,from,to}=r.segments[i],vals=r.eq.slice(i?r.split:0,i?r.n:r.split),mx=-Infinity,mn=Infinity
 for(let v of vals){mx=Math.max(v,mx);mn=Math.min(v,mn)}
 const pts=[],stride=Math.max(1,Math.floor(vals.length/650))
 for(let j=0;j<vals.length;j+=stride)pts.push((j*450/(vals.length-1)).toFixed(2)+','+(86-(vals[j]-mn)/(mx-mn||1)*80).toFixed(2))
 pts.push('450,'+(86-(vals.at(-1)-mn)/(mx-mn||1)*80))
 const dest=i?'battle':'train'
 $(dest).innerHTML='<h3>'+(i?'實戰區 ・ 樣本外':'練功區 ・ 樣本內')+'</h3><small>'+from.slice(0,16)+' ～ '+to.slice(0,16)+'</small><table><tr><th>角色素質</th><th>策略</th><th>長期持有</th></tr>'+['S　夏普值','C　年化報酬','M　最大回撤'].map((text,j)=>'<tr><td>'+text+'</td><td><strong>'+num(a[j],j?'%':'')+'</strong></td><td>'+num(bh[j],j?'%':'')+'</td></tr>').join('')+'</table>交易 '+a[3]+' 筆　勝率 '+num(a[4],'%')+'　曝險 '+num(a[5],'%')+'<svg class="chart" viewBox="-2 0 454 95" aria-label="策略淨值走勢"><polygon fill="#cfe3ce" points="0,93 '+pts.join(' ')+' 450,93"/><polyline points="'+pts.join(' ')+'" stroke="#20644d" stroke-width="2" fill="none"/></svg><small>策略淨值　'+Math.round(vals[0]).toLocaleString()+' 至 '+Math.round(vals.at(-1)).toLocaleString()+' '+(code()==='SPY'?'USD':'TWD')+'</small>'
 }
 part(0);$('battle').innerHTML='<div class="lock">'+svg('shield')+'<h3>實戰區 ・ 樣本外</h3>確定這組設定後，再查看後半段成績。<button class="minor" id="reveal">揭曉實戰戰績</button></div>'
 document.querySelector('.exports').hidden=true
 $('reveal').onclick=()=>{part(1);log.last=num(r.segments[1].a[0]);document.querySelector('.exports').hidden=false}
 $('detail').onclick=()=>download(tag+'_交易明細',[keys,...r.orders])
 $('curve').onclick=()=>download(tag+'_淨值',[['時間','帳戶淨值'],...r.eq.map((v,i)=>[r.times[i],v])])
 $('result').hidden=false;$('result').scrollIntoView({behavior:'smooth'})
}
$('play').onclick=async()=>{
 let market=code(),file=files[market]
 if(!file){$('err').textContent='請先選取 '+market+' 的歷史行情 CSV。';$('csv').click();return}
 const token=++nonce,args=[market,$('tf').value,+$('stop').value,$('role').value]
 const title=[market,args[3],$('tf').selectedOptions[0].text,args[2]+' 倍 ATR'].join(' ・ '),tag=market+'_'+args[3]+'_'+args[1]+'_stop'+args[2]
 $('play').disabled=true;$('goText').textContent='回測中…';$('err').textContent='';$('result').hidden=true
 try{
 const txt=await file.text();if(token!==nonce)return
 const r=await new Promise((ok,fail)=>{
 let source=[stamp,fields,parser,parseCSV,group,simulate,stats,run].map(f=>f.toString()).join('\n')
 let url=URL.createObjectURL(new Blob(['const DAY=86400000;\n',source,'\nonmessage=e=>{try{postMessage(run(...e.data))}catch(x){postMessage({error:x.message})}}'],{type:'text/javascript'}))
 try{job=new Worker(url);job.onmessage=e=>{job.terminate();e.data.error?fail(Error(e.data.error)):ok(e.data)};job.onerror=e=>{e.preventDefault();try{ok(run(txt,...args))}catch(x){fail(x)}};job.postMessage([txt,...args])}catch{ok(run(txt,...args))}finally{URL.revokeObjectURL(url)}
 })
 if(token===nonce)report(r,title,tag,file.name)
 }catch(e){if(token===nonce)$('err').textContent=e.message}finally{if(token===nonce){$('play').disabled=false;$('goText').textContent='進入練功區'}}
}
