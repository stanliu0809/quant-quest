/* 冒險進度：團隊成員、通關紀錄、隱藏地圖解鎖。本機版存成檔案，網頁版存在瀏覽器。 */
'use strict'
const STORE='quant-quest-save',unlockAll=location.hash==='#unlock-all'
/* 解鎖門檻，單位是出征次數，勝敗不拘。改這兩個數字就能調整。 */
const MAPS_AT=3,SCAN_AT=3
/* 團隊有幾名夥伴，就開啟第 II 關之後的關卡。已經練過後續關卡的團隊不會再被鎖住。 */
const LEVELS_AT=3
let levelsWere=true
const levelsOpen=()=>unlockAll||save.members.length>=LEVELS_AT||save.members.some(m=>doneLevels(m).length)
let save={version:1,members:[],clears:[],runs:[],scans:[],coached:false,fork:true,minutes:false,armies:[]},storageOK=true
const mapsOpen=()=>unlockAll||save.runs.length>=MAPS_AT,scanOpen=()=>unlockAll||save.runs.length>=SCAN_AT
/* 分 K 出征頻率：完成一次第 VI 關的軍隊掃描後開啟。已經入隊的分 K 夥伴不受影響。 */
const minutesOpen=()=>unlockAll||save.minutes,isMinute=k=>/^\d+$/.test(k),tfOpen=k=>!isMinute(k)||minutesOpen()
/* 槓桿交易地圖：獲得第一枚軍隊徽章後開放，之前完全不顯示。已經入隊的夥伴不受影響。 */
const LEVER='槓桿交易',leverOpen=()=>unlockAll||save.armies.length>0,mapShown=m=>leverOpen()||builtinMaps.get(m)?.category!==LEVER
const shownRegions=()=>regions.filter(r=>r!==LEVER||leverOpen())
/* ATR 天數。舊存檔沒有這一項，視為 14。 */
const ATRS=[14,21,28,35,42,49,56,63,70],atrOf=o=>ATRS.includes(+o.atr)?+o.atr:14,stopGear=o=>o.stop+' 倍 ATR('+atrOf(o)+')'
/* 布林通道：均線期數與標準差倍數，只有魔法師用得到。舊存檔沒有這兩項，視為 20 期、2 倍。 */
const BB_DAYS=[10,15,20,25,30,35,40,50,60],BB_WIDTHS=[1,1.5,2,2.5,3]
const bbOf=o=>o.role==='Orbit'?[BB_DAYS.includes(+o.ma)?+o.ma:20,BB_WIDTHS.includes(+o.sd)?+o.sd:2]:null
const bbPart=o=>{const b=bbOf(o);return b?{ma:b[0],sd:b[1]}:{}}
const bbKey=o=>{const b=bbOf(o);return b&&b.join()!=='20,2'?'B'+b.join('x'):''}
const gearOf=o=>stopGear(o)+(bbOf(o)?'・布林('+bbOf(o).join(', ')+')':'')
/* 後續關卡的參數掃描：先手動帶一位夥伴完成那一關，不論績效，就會開啟。 */
const levelScanOpen=n=>unlockAll||save.scans.includes(n)
function finishLevel(n){
 const fresh=!levelScanOpen(n);if(fresh)save.scans.push(n)
 persist();if(fresh)setTimeout(()=>{if(scene==='quest'&&quest?.step==='done'&&!document.querySelector('dialog[open]'))showReward('qscan',n)},2400)
}
/* 每次揭曉實戰算一次出征，回傳這次剛解鎖的項目。 */
function recordRun(r){
 const maps=mapsOpen(),scan=scanOpen()
 save.runs.push(r.options.role)
 if(r.passed&&!save.clears.some(c=>c.role===r.options.role&&c.market===r.options.market))save.clears.push({role:r.options.role,market:r.options.market,region:regionOf(r.options.market),mdd:r.segments[1].metrics.MDD})
 persist()
 return !maps&&mapsOpen()?'maps':!scan&&scanOpen()?'scan':''
}
const memberKey=o=>[o.role,o.market,o.stop,o.tf,o.end,...(atrOf(o)===14?[]:['A'+o.atr]),...(bbKey(o)?[bbKey(o)]:[])].join('|')
const findMember=o=>save.members.find(m=>memberKey(m)===memberKey(o))
const level=m=>Math.max(1,Math.min(99,Math.round(nowOf(m).test.sharpe*20)))
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8)
function newMember(r,name){
 const o=r.options,cut=s=>({sharpe:s.metrics.夏普值,mdd:s.metrics.MDD,cagr:s.metrics.CAGR,trades:s.metrics.交易次數,gain:s.returnPct})
 const line=r.segments.flatMap(s=>{const n=40;return Array.from({length:n},(_,i)=>Math.round(s.equity[Math.round(i*(s.equity.length-1)/(n-1))]))})
 return {id:newId(),name,role:o.role,market:o.market,mapName:mapName(o.market),region:regionOf(o.market),stop:o.stop,atr:atrOf(o),...bbPart(o),tf:o.tf,end:o.end,own:!builtinMaps.has(o.market),joined:new Date().toLocaleDateString('sv-SE'),currency:r.currency,train:cut(r.segments[0]),test:cut(r.segments[1]),line}
}
function cleanSave(x){
 if(!x||typeof x!=='object'||!Array.isArray(x.members))throw Error('這不是量化冒險誌的團隊檔。')
 const str=(s,n)=>String(s??'').slice(0,n),good=Number.isFinite
 const seg=s=>s&&['sharpe','mdd','cagr','trades','gain'].every(k=>good(s[k]))?{sharpe:s.sharpe,mdd:s.mdd,cagr:s.cagr,trades:s.trades,gain:s.gain}:null
 const cleanLine=l=>Array.isArray(l)?l.filter(good).slice(0,80):[]
 /* 後續關卡：只留連續完成的關卡，設定值再由引擎檢查一次。 */
 const cleanQuest=q=>{
 const out={};let chain=true
 for(const n of [2,3,4,5]){
 const v=q?.[n];if(!v)break
 const tries=good(v.tries)?Math.max(0,Math.min(999,Math.floor(v.tries))):0,labels=(Array.isArray(v.labels)?v.labels:[]).slice(0,6).map(s=>str(s,60))
 const at=seg(v.after?.train),bt=seg(v.after?.test),patch={}
 for(const [k,z] of Object.entries(v.patch||{}))if(['start','end','skipday','breakeven_r','trail_atr','max_days','partial_r','partial_frac','kind','value','risk_pct','daily_loss','total_loss','adx_min','adx_max','above','max_trades'].includes(k)&&(good(z)||/^(\d\d:\d\d|adx|calm|slope|both)$/.test(z)))patch[k]=z
 if(v.patch?.stack===true)patch.stack=true
 if(/^[0-9A-Z]{4,8}$/.test(v.patch?.defense))patch.defense=v.patch.defense
 const off=[...new Set((Array.isArray(v.patch?.skipdays)?v.patch.skipdays:[]).filter(d=>[0,1,2,3,4].includes(d)))];if(off.length&&off.length<5)patch.skipdays=off
 const kept=!!v.kept&&!!at&&!!bt&&Object.keys(patch).length>0
 if(chain&&v.done)out[n]={tries,done:true,kept,labels,patch:kept?patch:null,after:kept?{train:at,test:bt,line:cleanLine(v.after.line)}:null};else{chain=false;out[n]={tries,done:false}}
 }
 return Object.keys(out).length?{quest:out}:{}
 }
 const members=x.members.slice(0,20000).map(m=>{
 const train=seg(m?.train),test=seg(m?.test)
 if(!train||!test||!roles[m.role]||!tfNames[m.tf]||!(m.stop>=1&&m.stop<=6)||!/^\d{4}-\d{2}-\d{2}$/.test(m.end))return null
 return {id:str(m.id,40),name:str(m.name,10)||'無名',role:m.role,market:str(m.market,24),mapName:str(m.mapName,40),region:str(m.region,20),stop:+m.stop,atr:atrOf(m),...bbPart(m),tf:m.tf,end:m.end,own:!!m.own,joined:str(m.joined,10),currency:str(m.currency,5),train,test,line:cleanLine(m.line),...cleanQuest(m.quest)}
 }).filter(Boolean)
 /* 舊版自動取的名字改成騎兵1、砲兵1……，玩家自己取的名字保留。 */
 const auto=/^(疾風|逐浪|青鋒|追雲|長纓|破曉|震山|赤焰|驚雷|鐵壁|星盤|月潮|靜水|紫煙|歸塵)\d*$/,taken=new Set(members.map(m=>m.name)),last={}
 for(const m of members)if(auto.test(m.name)){let i=last[m.role]||1;while(taken.has(roles[m.role].job+i))i++;m.name=roles[m.role].job+i;taken.add(m.name);last[m.role]=i+1}
 const runs=(Array.isArray(x.runs)?x.runs:[]).filter(r=>roles[r]).slice(-5000)
 return {version:1,members,runs,
 scans:[2,3,4,5].filter(n=>Array.isArray(x.scans)&&x.scans.includes(n)||members.some(m=>m.quest?.[n]?.done)),
 fork:x.fork!==false,minutes:x.minutes===true,armies:cleanArmies(x.armies),
 coached:x.coached===undefined?runs.length>=SCAN_AT:!!x.coached,
 clears:(Array.isArray(x.clears)?x.clears:[]).filter(c=>c&&roles[c.role]&&good(c.mdd)).slice(0,1000).map(c=>({role:c.role,market:str(c.market,24),region:str(c.region,20),mdd:c.mdd}))}
}
function persist(){
 teamBadge();levelBar()
 if(!levelsWere&&levelsOpen())setTimeout(()=>showReward('levels'),350)
 levelsWere=levelsOpen()
 const text=JSON.stringify(save)
 if(native)fetch('save',{method:'POST',headers:{'X-Quest':'local'},body:text}).then(r=>{storageOK=r.ok},()=>{storageOK=false})
 else try{localStorage.setItem(STORE,text);storageOK=true}catch{storageOK=false}
}
async function restore(){
 try{
 const text=native?await(await fetch('save')).text():localStorage.getItem(STORE)
 if(text&&text!=='null')save=cleanSave(JSON.parse(text))
 }catch{storageOK=false}
 levelsWere=levelsOpen();teamBadge();levelBar();if(['map','team','welcome'].includes(scene))render()
}
function mergeSave(x){
 x=cleanSave(x);let added=0
 /* 同一組配置可能有多位夥伴，各自帶著不同設定，要連設定一起比對。 */
 const full=m=>memberKey(m)+JSON.stringify(cfgOf(m)),mine=new Map(save.members.map(m=>[full(m),m]))
 for(const m of x.members){const had=mine.get(full(m));if(had){if(doneLevels(m).length>doneLevels(had).length)had.quest=m.quest;continue}save.members.push({...m,id:m.id+Math.random().toString(36).slice(2,5)});mine.set(full(m),save.members.at(-1));added++}
 for(const c of x.clears)if(!save.clears.some(o=>o.role===c.role&&o.market===c.market))save.clears.push(c)
 if(x.runs.length>save.runs.length)save.runs=x.runs
 if(x.minutes)save.minutes=true
 for(const a of x.armies)if(!save.armies.some(o=>o.id===a.id))save.armies.push(a)
 save.scans=[2,3,4,5].filter(n=>save.scans.includes(n)||x.scans.includes(n))
 persist();return added
}
function teamBadge(){$('scanBtn').hidden=!scanOpen()&&!(scene==='quest'&&levelScanOpen(quest?.n))&&scene!=='qscan';$('teamBtn').innerHTML='我的團隊'+(save.members.length?'<b>'+save.members.length+'</b>':'')}
