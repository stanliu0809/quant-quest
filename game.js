'use strict'
const $=id=>document.getElementById(id), native=!!document.documentElement.dataset.native
const names=['','三大策略','交易時間','出場管理','市場環境判斷','多商品風控','C-BOT 全境指揮官']
const notes=['','三位角色一起出征。先檢查行情，再自動比較每個職業的週期與裝備。','只調整進場時間，出場照舊。日 K 以上沿用第一關的設定。','嘗試保本、移動停損、部分平倉、持有上限、週末前平倉或取消固定停利，最多選一種。','用 ADX、價格與均線的相對位置或均線方向偵查地形，最多選一種濾網。','先決定每次出動多少兵力，再測試單日虧損、出擊次數或連敗暫停。','像變色龍隨環境變色。用日 K 判斷多頭、空頭和盤整，隔天才切換職業，也可以空手。']
const goals=['','','依週期比較可進場的時段。新設定必須在訓練段帶來改善，驗證段也要守住表現。','測試不同的撤退方式。1R 代表進場時的停損距離，只有砲兵可以取消原定的停利。','只限制新進場。已有部位依舊照原本的方式撤退。','每筆風險測試 1%、2%、3%、5%，再比較風控護欄。兩步都可以保留原設定。','這條支線直接取用第一關選出的參數，不套用第二至五關裝備。EMA 200 和 ADX 20 判斷行情，訓練段決定搭配。']
const roles=['Aero','Breach','Orbit'], labels=['騎兵','砲兵','魔法師'], desc=['均線交叉','區間突破','均值回歸']
const escapeText=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const val=(x,s='')=>typeof x==='number'?x.toFixed(2)+s:'—'
let level=1,data={},files=[],busy=false,readOnly=false,worker,rejectJob,timer,epoch=0
const passed=r=>r.判定==='✅ 穩健'
const ready=i=>i===1||!!data[i===6?1:i-1]?.rows.some(r=>i===6?r.參數&&!r.參數.startsWith('（'):passed(r))
const shown=r=>(!$('sym').value||r.代號===$('sym').value)&&(level===6||!$('who').value||r.策略===$('who').value)
const next=()=>level<5&&ready(level+1)?level+1:level!==6&&ready(6)&&!data[6]?6:null
function select(i){level=i;render();window.scrollTo({top:0,behavior:'smooth'})}
function loadMaps(list){
 $('sym').replaceChildren(new Option('全部 ETF',''))
 for(const v of list)$('sym').add(new Option(v,v))
}
function render(){
 $('trail').replaceChildren()
 for(let i=1;i<=6;i++){
 const b=document.createElement('button'),ok=data[i]?.rows.filter(passed).length
 b.className=i===level?'active':ready(i)?'':'locked'
 b.innerHTML='<small>'+(i===6?'支線':'第 '+i+' 關')+' · '+(data[i]?(ok?'穩健 '+ok:'已評定'):ready(i)?'可挑戰':'未解鎖')+'</small>'+names[i]
 b.onclick=()=>select(i);b.disabled=busy;$('trail').append(b)
 }
 $('heading').textContent=(level===6?'✦ 第六關 ・ ':'⚔ 第'+level+'關 ・ ')+names[level]
 $('brief').textContent=notes[level]
 $('cards').replaceChildren()
 roles.forEach((r,i)=>{
 let b=document.createElement('button')
 b.className='card'+($('who').value===r&&level!==6?' chosen':'')
 b.innerHTML='<i style="--p:'+ [1.35,50.1,98.6][i]+'%"></i><b>'+r+'</b>'+labels[i]+'<span> · '+desc[i]+'</span>'
 b.disabled=level===6;b.onclick=()=>{$('who').value=$('who').value===r?'':r;render()};$('cards').append(b)
 })
 $('hint').textContent=level===6?'✦　依行情切換，或讓全隊休息':$('who').value?'✦　查看 '+$('who').value+' 戰績，掃描仍包含全隊':'✦　點擊角色卡可篩選戰報'
 $('mission').hidden=level===1;$('mission').textContent=goals[level]
 $('who').disabled=level===6
 const rows=data[0]?.rows,kept=rows?.filter(r=>r.納入==='是').length
 $('dates').textContent=rows?data[0].split.join('  /  '):$('period').value==='fixed'?'2016/12/01 至 2026/11/30':'以共同起迄月切分，至少 12 個月'
 $('period').disabled=$('pick').disabled=busy||!!rows||readOnly
 $('pick').textContent=rows?'已納入 '+kept+' / '+rows.length+' 檔 ETF':files.length?'已選 '+files.length+' 檔 ・ 點此重選':'＋　選取台股 ETF 行情 CSV'
 $('source').textContent=readOnly?'戰報閱讀模式，重新出征可開始新測試。':(files.length?files.slice(0,3).map(f=>f.name).join('、')+'　':'')+(native?'本機 Python ・ 行情留在電腦':'網頁版首次運算需連網載入 Python。建議先試一檔。')
 $('reset').hidden=busy||(!rows&&!files.length);$('open').hidden=busy;$('save').hidden=!rows||busy;$('stop').hidden=!busy
 $('go').disabled=busy||!ready(level)||(!data[level]&&(readOnly||!!rows&&!kept))
 $('go').textContent=busy?'遠征中…':data[level]?'查看戰報':!ready(level)?'尚未解鎖':readOnly?'尚無此關戰報':!rows?'檢查地圖':!kept?'沒有可用地圖':level===1?'⚔　開始參數掃描':'⚔　挑戰第'+level+'關'
 $('msg').className=busy?'busy':''
 if(!busy)$('msg').textContent=ready(level)?'':level===6?'需要第一關至少一組通過訓練與驗證的參數。':'需要第 '+(level-1)+' 關至少一組穩健策略。'
 results()
}
function table(headers,rows){
 const tr=(r,t)=>'<tr>'+r.map(v=>'<'+t+'>'+escapeText(v)+'</'+t+'>').join('')+'</tr>'
 return '<div class="table"><table>'+tr(headers,'th')+rows.map(r=>tr(r,'td')).join('')+'</table></div>'
}
function chart(c,split){
 if(!c||c.dates.length<2)return ''
 const colors=['#186c54','#c96727','#677381'],yvals=c.lines.flat().filter(Number.isFinite)
 const lo=Math.min(...yvals),hi=Math.max(...yvals),x=i=>85+i*792/(c.dates.length-1)
 let s='<svg class="chart" viewBox="0 0 900 232" role="img" aria-label="每日淨值比較圖">'
 for(let i=0;i<3;i++){
 const y=30+85*i
 s+='<path d="M85 '+y+'H880" stroke="#d5d0c1"/><text font-size="13" x="77" y="'+(y+5)+'" text-anchor="end">'+Math.round(hi-(hi-lo)*i/2).toLocaleString()+'</text>'
 }
 for(let i=0;i<3;i++){
 const j=c.dates.findIndex(d=>d>=split[i]);if(j<0)continue
 s+='<path stroke="#a89a7f" d="M'+x(j)+' 22V204" stroke-dasharray="5 4"/><text x="'+(x(j)+4)+'" y="17" font-size="14">'+['訓練','驗證','確認'][i]+'</text><text x="'+x(j)+'" y="222" font-size="13">'+escapeText(split[i])+'</text>'
 }
 const legend=c.lines.length===2?['本關','長期持有']:['本關',level===6?'最佳單一策略':'上一關','長期持有']
 c.lines.forEach((line,i)=>{s+='<polyline fill="none" stroke-width="2" stroke="'+colors[i]+'" points="'+line.map((v,j)=>x(j).toFixed(1)+','+(200-(v-lo)*170/(hi-lo||1)).toFixed(1)).join(' ')+'"/>'})
 return s+'</svg>'+legend.map((t,i)=>'<b style="color:'+colors[i]+'">━ '+t+'</b>').join('　')+'　<small>新台幣，曲線取樣顯示</small>'
}
function download(name,text){
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'application/octet-stream'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function results(){
 const box=$('result'),d=data[level]||(level===1?data[0]:null)
 box.hidden=!d;if(!d)return
 let html='',cn='〇一二三四五六'[level],rows=d.rows.filter(shown)
 const check=data[0].rows
 if(level===1)html+='<details '+(!d.n?'open':'')+'><summary>地圖檢查 ・ '+check.length+' 檔</summary>'+table(['代號','週期','開始','結束','交易日','涵蓋率','日成交值中位數（百萬）','納入','原因'],check.map(r=>[r.代號,r.資料類型,r.起,r.迄,r.主要範圍交易日,val(r['涵蓋率%'],'%'),r.每日成交值中位數_百萬??'未提供',r.納入,r.不納入的原因]))+'</details>'
 if(d.n){
 html+='<div class="between"><h2>戰績報告</h2><b>穩健 '+rows.filter(passed).length+' / '+rows.length+' 組</b></div>'
 if(!rows.length)html+='<p>目前篩選條件沒有參戰紀錄。請選擇全隊或其他地圖。</p>'
 rows.forEach((r,i)=>{
 let cfg=r.參數||r['第'+cn+'關設定']||r.配法,reason=r.未通過的項目||'符合本關穩健條件'
 html+='<article><details '+(i===0?'open':'')+'><summary>'+escapeText(r.代號+'　'+(r.策略||'C-BOT')+'　'+r.判定)+'　｜　確認夏普 '+val(r.確認夏普值)+'</summary><p><b>'+escapeText(cfg)+'</b></p><p>'+escapeText(r['第'+cn+'關處理']||'')+'</p><p>'+escapeText(reason)+'</p>'
 if(level===6){
 const rg=d.regime.find(x=>x.代號===r.代號)
 if(rg)html+=table(['行情占比','多頭趨勢','空頭趨勢','盤整','未判斷'],['訓練','驗證','確認'].map(k=>[k,...['多頭趨勢','空頭趨勢','盤整','未判斷'].map(j=>val(rg[k+j+'%'],'%'))]))
 html+='<p>有切換　'+escapeText(r.有切換)+'　｜　勝過最佳單一策略　'+escapeText(r.勝過最佳單一策略)+'　｜　勝過長期持有　'+escapeText(r.勝過長期持有)+'</p><p>最佳單一策略　'+escapeText(r.最佳單一策略)+'</p>'
 }
 if(r.訓練交易!=null){
 const stages=['訓練','驗證','確認',...(level>1?[level===6?'單一策略確認':'第'+'〇一二三四五'[level-1]+'關確認']:[]),'長期持有確認']
 html+=table(['回測區間','夏普值','年化報酬','最大回撤','進場次數'],stages.map(k=>[k,val(r[k+'夏普值']),val(r[k+'CAGR'],'%'),val(r[k+'MDD'],'%'),r[k+'交易']]))
 html+=chart(d.curves[level===6?r.代號:r.代號+'/'+r.策略],d.split)
 }
 html+='</details></article>'
 })
 }
 const dest=d.n&&next()
 box.innerHTML=html+'<h3>下載本關完整 CSV</h3><div class="downloads"></div><p><small>區間起點與截止日（不含）　'+d.split.map(escapeText).join('　/　')+'</small></p>'+(dest?'<button class="primary" id="next">前往'+names[dest]+'</button>':'')
 if(dest)$('next').onclick=()=>select(dest)
 Object.entries({...level===1?data[0].downloads:{},...d.downloads}).forEach(([k,v])=>{let b=document.createElement('button');b.textContent=k;if(!/^(step[13]|level[2-6])_[\w\u3400-\u9fff]+[.]csv$/.test(k))return;b.onclick=()=>download(k,'\ufeff'+v);box.querySelector('.downloads').append(b)})
}
async function req(path,body){
 const r=await fetch(path,body===undefined?{}:{method:'POST',headers:{'X-Quest':'local'},body})
 if(!r.ok)throw Error('本機服務未回應，請確認 play.py 正在執行。')
 return await r.json()
}
async function run(n,key){
 const period=$('period').value
 if(native){
 if(!n){await req('new','');for(const f of files){if(key!==epoch)return;await req('file/'+encodeURIComponent(f.name),f.file)}}
 if(key!==epoch)return
 await req('run/'+n+'/'+period,'')
 while(key===epoch){
 await new Promise(r=>setTimeout(r,650));if(key!==epoch)return
 let v=await req('status');$('msg').textContent=v.msg
 if(v.code===0)return req(n+'.json')
 if(v.code!==null)throw Error(v.msg||'運算已停止')
 }
 }else return new Promise((resolve,reject)=>{
 rejectJob=reject
 worker??=new Worker('worker.js')
 worker.onmessage=({data:d})=>{
 if(d.error){if(!n){worker.terminate();worker=null}reject(Error(d.error))}else if(d.result)resolve(d.result);else $('msg').textContent=d
 }
 worker.onerror=e=>{e.preventDefault();worker.terminate();worker=null;reject(Error('無法啟動 Python，請使用本機版。'))}
 worker.postMessage({n,period,files:n?[]:files})
 })
}
$('go').onclick=async()=>{
 if(data[level])return $('result').scrollIntoView({behavior:'smooth'})
 if(!files.length)return $('csv').click()
 const key=++epoch,n=data[0]?level:0
 busy=true;render();$('msg').textContent='準備行情資料…'
 try{
 let d=await run(n,key)
 if(key!==epoch)return
 data[n]=d;busy=false;render()
 if(n||!d.rows.some(r=>r.納入==='是'))$('result').scrollIntoView({behavior:'smooth'})
 else $('msg').textContent='地圖已檢查，現在可以開始掃描。'
 }catch(e){if(key===epoch){busy=false;render();$('msg').textContent=e.message}}
}
$('csv').onchange=()=>{
 const fs=Array.from($('csv').files);$('csv').value='';if(!fs.length)return
 if(fs.some(f=>!f.size||!(/\.csv$/i.test(f.name))))return $('msg').textContent='請選擇非空白的 CSV。'
 const chosen=fs.map(file=>({file,name:file.name.slice(0,-4).replace(/[^a-zA-Z0-9_\u3400-\u9fff .()-]/g,'_').replace(/^[. -]/,'_').slice(0,90)+'.csv'}))
 if(new Set(chosen.map(f=>f.name.toLowerCase())).size!==fs.length)return $('msg').textContent='檔名重複，請使用不同的 ETF 代號。'
 files=chosen;loadMaps(files.map(f=>f.name.slice(0,-4)));render()
}
$('pick').onclick=()=>$('csv').click()
$('help').onclick=()=>$('guide').showModal()
for(const k of ['sym','who','period'])$(k).onchange=render
$('save').onclick=()=>download('量化冒險誌_戰報.json',JSON.stringify({version:1,period:$('period').value,data}))
$('open').onclick=()=>$('reportFile').click()
$('reportFile').onchange=async()=>{
 const f=$('reportFile').files[0];$('reportFile').value='';if(!f)return
 try{
 const r=JSON.parse(await f.text())
 if(!r.data||Object.keys(r.data).some(k=>!(/^[0-6]$/.test(k))||r.data[k].n!==Number(k))||r.version!==1||!r.data?.[0]?.rows?.length||Object.values(r.data).some(d=>!Array.isArray(d.rows)||!Array.isArray(d.split)||!d.downloads))throw Error()
 if(data[0]&&!confirm('讀取戰報將取代畫面上的進度，確定繼續？'))return
 data=r.data;files=[];readOnly=true;level=Math.max(...Object.keys(data).map(Number),1);$('period').value=r.period;$('who').value='';loadMaps(data[0].rows.map(r=>r.代號));render()
 }catch{$('msg').textContent='請選取本遊戲匯出的戰報 JSON。'}
}
$('reset').onclick=()=>{if(confirm('重新出征會清除本頁進度，請先匯出戰報。確定繼續？'))location.reload()}
$('stop').onclick=async()=>{
 epoch++
 if(native){try{await req('stop','')}catch{}}else{worker?.terminate();worker=null;rejectJob?.(Error('中止'));if(data[0])readOnly=true}
 busy=false;render();$('msg').textContent=readOnly?'已停止。現有戰報可以匯出，請重新出征以再次運算。':'已停止。'
}
render()
