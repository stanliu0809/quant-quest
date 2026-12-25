/* 行情 CSV 讀取器：辨認編碼、分隔符號、欄位名稱與日期寫法，整理成引擎使用的統一格式。不碰畫面，可獨立測試。 */
'use strict'
const QuestCSV=(()=>{
const FIELDS=[['datetime','日期時間'],['date','日期'],['time','時間'],['open','開盤價'],['high','最高價'],['low','最低價'],['close','收盤價'],['volume','成交量'],['currency','幣別']]
const ALIAS={
 datetime:['datetime','timestamp','日期時間','日期时间','時間戳記','時間戳','gmttime','utctime','localtime','datetimeutc','datetimegmt','unix','unixtime'],
 date:['date','日期','交易日期','交易日','tradingday','tradedate','年月日'],
 time:['time','時間','时间','交易時間','成交時間'],
 open:['open','開盤價','開盤','开盘价','开盘','openprice','o','開'],
 high:['high','最高價','最高','最高价','highprice','h','max','高'],
 low:['low','最低價','最低','最低价','lowprice','l','min','低'],
 close:['close','收盤價','收盤','收盘价','收盘','收市價','closeprice','closelast','last','c','收'],
 volume:['volume','vol','成交量','成交股數','成交张数','成交張數','tickvol','tickvolume','tradingvolume','v'],
 currency:['currency','幣別','交易幣別','计价币别','計價幣別']}
const LOOSE={open:/open|開盤|开盘/,high:/high|最高/,low:/low|最低/,close:/close|收盤|收盘/}
const MONTH={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12}
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\(.*?\)|\[.*?\]/g,'').replace(/[\s"'<>_./\-:：]/g,'')

function decode(buffer){
 const b=new Uint8Array(buffer)
 if(!b.length)throw Error('這是空白檔案。')
 if(b[0]===0x50&&b[1]===0x4b||b[0]===0xd0&&b[1]===0xcf)throw Error('這是 Excel 或壓縮檔。請在 Excel 選「另存新檔 → CSV UTF-8」，再載入。')
 const read=(n,fatal=true)=>new TextDecoder(n,{fatal}).decode(b)
 if(b[0]===0xff&&b[1]===0xfe||b[1]===0&&b[3]===0)return {text:read('utf-16le',false),encoding:'UTF-16'}
 if(b[0]===0xfe&&b[1]===0xff)return {text:read('utf-16be',false),encoding:'UTF-16'}
 try{return {text:read('utf-8'),encoding:'UTF-8'}}catch{}
 for(const n of ['big5','gb18030']){const text=read(n,false);if(/日期|時間|时间|開盤|开盘|收盤|收盘/.test(text.slice(0,4000)))return {text,encoding:n==='big5'?'Big5':'GB18030'}}
 return {text:read('big5',false),encoding:'Big5'}
}
function cells(line,delim){
 if(!line.includes('"'))return line.split(delim).map(s=>s.trim())
 const out=[];let cur='',q=false
 for(let i=0;i<line.length;i++){
 const c=line[i]
 if(c==='"'){if(q&&line[i+1]==='"'){cur+='"';i++}else q=!q}
 else if(c===delim&&!q){out.push(cur.trim());cur=''}else cur+=c
 }
 out.push(cur.trim());return out
}
function guess(header){
 const names=header.map(norm),map={},used=new Set()
 for(const k of Object.keys(ALIAS)){
 let i=-1
 for(const a of ALIAS[k]){i=names.findIndex((n,j)=>n===a&&!used.has(j));if(i>=0)break}
 if(i>=0){map[k]=i;used.add(i)}
 }
 for(const k of Object.keys(LOOSE))if(map[k]===undefined){const i=names.findIndex((n,j)=>LOOSE[k].test(n)&&!/adj|還原|调整|調整/.test(n)&&!used.has(j));if(i>=0){map[k]=i;used.add(i)}}
 return map
}
const prices=m=>['open','high','low','close'].filter(k=>m[k]!==undefined).length
const looksDate=s=>/^\d{10}$|^\d{13}$/.test(s)||!!splitDate(s,{order:'mdy',roc:true})
function table(text){
 const lines=text.replace(/^\ufeff/,'').split(/\r\n|\n|\r/)
 let best=null
 for(let i=0;i<Math.min(lines.length,40);i++){
 if(!lines[i].trim())continue
 for(const delim of [',','\t',';','|']){
 const header=cells(lines[i],delim);if(header.length<4)continue
 const map=guess(header),score=prices(map)
 if(!best||score>best.score||score===best.score&&score<3&&header.length>best.header.length)best={score,delim,header,map,start:i+1}
 }
 }
 if(!best)throw Error('找不到表格欄位。請確認檔案是以逗號、Tab 或分號分隔的文字檔。')
 const sample=(from)=>{const out=[];for(let i=from;i<lines.length&&out.length<30;i++)if(lines[i].trim())out.push(cells(lines[i],best.delim));return out}
 if(best.score<3){
 const first=lines.findIndex(s=>s.trim()),row=cells(lines[first],best.delim)
 if(looksDate(row[0])&&row.length>=5){
 const timed=/^\d{1,2}:\d{2}|^\d{3,6}$/.test(row[1])&&row.length>=6,o=timed?2:1
 best={...best,start:first,header:row.map((_,i)=>'第 '+(i+1)+' 欄'),map:{date:0,...(timed?{time:1}:{}),open:o,high:o+1,low:o+2,close:o+3,...(row.length>o+4?{volume:o+4}:{})},headerless:true}
 }
 }
 if(best.map.datetime===undefined&&best.map.date===undefined&&best.map.time===undefined){
 const rows=sample(best.start)
 for(let c=0;c<best.header.length;c++)if(rows.length&&rows.filter(r=>looksDate(r[c]||'')).length>=Math.max(1,rows.length*.7)){best.map.datetime=c;break}
 }
 return {lines,delim:best.delim,header:best.header,start:best.start,map:best.map,headerless:!!best.headerless}
}
function missing(map){
 const out=[]
 if(map.datetime===undefined&&map.date===undefined&&map.time===undefined)out.push('日期或時間')
 for(const [k,n] of FIELDS)if(['open','high','low','close'].includes(k)&&map[k]===undefined)out.push(n)
 return out
}
function splitDate(s,{order,roc}){
 let m,y,mo,d,rest
 if(m=s.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[T\s,]+(.*))?$/)){[,y,mo,d,rest]=m}
 else if(m=s.match(/^(\d{3})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[T\s,]+(.*))?$/)){[,y,mo,d,rest]=m;y=+y+1911}
 else if(m=s.match(/^(\d{4})(\d{2})(\d{2})(?:[T\s]*(\d{4}|\d{6})|[T\s]+(.*))?$/)){[,y,mo,d]=m;rest=m[4]||m[5]}
 else if(m=s.match(/^(1\d{2})(\d{2})(\d{2})$/)){[,y,mo,d]=m;y=+y+1911}
 else if(m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?:[T\s,]+(.*))?$/)){
 if(m[3].length===2&&roc){y=+m[1]+1911;mo=m[2];d=m[3]}
 else{y=m[3].length===2?2000+ +m[3]:m[3];[mo,d]=order==='dmy'?[m[2],m[1]]:[m[1],m[2]]}
 rest=m[4]
 }
 else if(m=s.match(/^(?:[a-z]{3,9},?\s+)?([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:[\s,]+(.*))?$/i)){mo=MONTH[m[1].toLowerCase()];d=m[2];y=m[3];rest=m[4]}
 else if(m=s.match(/^(\d{1,2})[-\s]([a-z]{3})[a-z]*[-\s,]+(\d{4})(?:[\s,]+(.*))?$/i)){mo=MONTH[m[2].toLowerCase()];d=m[1];y=m[3];rest=m[4]}
 else return null
 const t=Date.UTC(+y,+mo-1,+d),x=new Date(t)
 return x.getUTCMonth()===+mo-1&&x.getUTCDate()===+d&&+y>1950&&+y<2100?{t,rest:rest||''}:null
}
function clock(s){
 if(!s)return 0
 s=s.trim();let pm=/下午|pm/i.test(s),am=/上午|am/i.test(s),m
 s=s.replace(/上午|下午|[ap]\.?m\.?/ig,'').trim()
 if(m=s.match(/^(\d{1,2})[:時](\d{2})(?:[:分](\d{2}))?(?:\.\d+)?秒?$/));
 else if(/^\d{1,2}$/.test(s)&&+s===0)return 0
 else if(m=s.match(/^(\d{1,2})(\d{2})(\d{2})$/));
 else if(m=s.match(/^(\d{1,2})(\d{2})$/));
 else return NaN
 let h=+m[1];if(pm&&h<12)h+=12;if(am&&h===12)h=0
 return h>24||+m[2]>59?NaN:((h*60+ +m[2])*60+ +(m[3]||0))*1000
}
function convert(tab,map,{us=false}={}){
 const lack=missing(map);if(lack.length)throw Error('還缺少 '+lack.join('、')+' 欄位，請在下方指定。')
 const {lines,delim,header}=tab,warnings=[]
 const zone=new Intl.DateTimeFormat('sv-SE',{timeZone:us?'America/New_York':'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}),cache=new Map()
 const local=ms=>{const h=Math.floor(ms/36e5);if(!cache.has(h))cache.set(h,Date.parse(zone.format(new Date(h*36e5)).replace(' ','T')+'Z')-h*36e5);return ms+cache.get(h)}
 const dcol=map.datetime??map.date??map.time,tcol=map.datetime===undefined&&map.date!==undefined?map.time:undefined
 const utc=/gmt|utc/i.test(header[dcol]||''),roc=/[\u4e00-\u9fff]/.test(header.join(''))&&!tab.headerless
 const decimal=delim===';'
 const num=s=>{s=(s||'').replace(/[$＄\s]/g,'');s=decimal&&/^\d+,\d+$/.test(s)?s.replace(',','.'):s.replace(/,/g,'');return s===''||s==='-'||s==='--'?NaN:+s}
 const table=[];for(let i=tab.start;i<lines.length;i++)if(lines[i].trim())table.push(cells(lines[i],delim))
 let dmy=false,mdy=false,ambiguous=false
 for(const r of table){const m=(r[dcol]||'').match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);if(m){ambiguous=true;if(+m[1]>12)dmy=true;if(+m[2]>12)mdy=true}}
 const order=dmy&&!mdy?'dmy':'mdy'
 if(ambiguous&&!dmy&&!mdy)warnings.push('日期無法分辨「月/日」或「日/月」，先以月/日讀取，請核對下方起迄日期。')
 let badDate=0,badPrice=0,rows=[],aware=false,cur=null
 const readTime=(raw,extra)=>{
 const s=(raw||'').normalize('NFKC').trim()
 if(/^\d{10}$|^\d{13}$/.test(s)){aware=true;return local(+s*(s.length===10?1000:1))}
 const z=s.match(/^(.+\d)\s*(Z|[+-]\d{2}:?\d{2})$/i)
 if(z&&/\d:\d{2}/.test(z[1])){const p=splitDate(z[1].trim(),{order,roc});if(!p)return NaN;const o=/z/i.test(z[2])?0:(z[2][0]==='-'?-1:1)*(+z[2].slice(1,3)*60+ +z[2].slice(-2))*6e4;aware=true;return local(p.t+clock(p.rest)-o)}
 const p=splitDate(s,{order,roc});if(!p)return NaN
 const v=p.t+clock(p.rest||(extra||'').normalize('NFKC'))
 if(utc&&p.rest){aware=true;return local(v)}
 return v
 }
 for(const r of table){
 const t=readTime(r[dcol],tcol===undefined?'':r[tcol])
 if(!Number.isFinite(t)){badDate++;continue}
 const o=num(r[map.open]),h=num(r[map.high]),l=num(r[map.low]),c=num(r[map.close])
 if(!(o>0&&h>0&&l>0&&c>0)||h<Math.max(o,c,l)||l>Math.min(o,c)){badPrice++;continue}
 const v=map.volume===undefined?NaN:num(r[map.volume])
 if(cur===null&&map.currency!==undefined&&/^[A-Z]{3}$/i.test(r[map.currency]||''))cur=r[map.currency].toUpperCase()
 rows.push([t,o,h,l,c,v])
 }
 if(rows.length<120)throw Error('只讀到 '+rows.length+' 筆有效行情，至少需要 120 筆。'+(badDate>rows.length?'多數日期看不懂，請檢查日期欄位。':badPrice>rows.length?'多數價格不合理，請檢查開高低收欄位。':''))
 rows.sort((a,b)=>a[0]-b[0])
 const total=rows.length;rows=rows.filter((r,i)=>!i||r[0]!==rows[i-1][0])
 const gaps=[];for(let i=1;i<rows.length;i++)gaps.push(rows[i][0]-rows[i-1][0]);gaps.sort((a,b)=>a-b)
 const minutes=Math.round(gaps[gaps.length>>1]/6e4),intraday=minutes<720
 const DAY=864e5,days=new Map();for(const r of rows){const d=Math.floor(r[0]/DAY);if(!days.has(d))days.set(d,[r[0]%DAY,r[4]]);else days.get(d)[1]=r[4]}
 const s0=us?34200e3:32400e3,s1=us?57600e3:48600e3
 if(badDate+badPrice)warnings.push('略過 '+(badDate+badPrice).toLocaleString()+' 列（日期無法辨認 '+badDate.toLocaleString()+'，價格缺漏或不合理 '+badPrice.toLocaleString()+'）。')
 if(total>rows.length)warnings.push('移除 '+(total-rows.length).toLocaleString()+' 列重複時間。')
 if(intraday){
 const inside=rows.filter(r=>r[0]%DAY>=s0&&r[0]%DAY<s1).length/rows.length
 if(inside<.6)warnings.push('只有 '+Math.round(inside*100)+'% 的 K 棒落在'+(us?'美股 09:30–16:00':'台股 09:00–13:30')+'，時區或市場可能不對。時段外的 K 棒不會使用。')
 const starts=[...days.values()].filter(x=>x[0]===s0).length,late=[...days.values()].filter(x=>x[0]===s0+minutes*6e4).length
 if(inside>=.6&&starts<days.size*.05&&late>days.size*.6)warnings.push('K 棒可能以「收盤時間」標記。引擎以開盤時間計算，建議改用開盤時間標記的資料。')
 if(minutes>15)warnings.push('原始資料約為 '+minutes+' 分 K，無法使用比它更短的出征頻率。')
 }else warnings.push('這是日 K 或更長的資料，出征頻率只能選每個交易日以上。')
 let prev=null,jump=null;for(const [d,x] of days){if(prev&&(x[1]/prev>1.45||x[1]/prev<.6))jump??=new Date(d*DAY).toISOString().slice(0,10);prev=x[1]}
 if(jump)warnings.push(jump+' 價格突然大幅跳動，可能有分割或減資未還原，會影響回測。')
 const iso=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')
 const currency=cur||(us?'USD':'TWD')
 const csv='Datetime,Open,High,Low,Close,Volume,Currency\n'+rows.map(r=>iso(r[0])+','+r[1]+','+r[2]+','+r[3]+','+r[4]+','+(Number.isFinite(r[5])?r[5]:'')+','+currency).join('\n')+'\n'
 return {csv,warnings,preview:rows.slice(0,3).map(r=>[iso(r[0]),...r.slice(1,5)]),meta:{rows:rows.length,start:iso(rows[0][0]).slice(0,10),end:iso(rows.at(-1)[0]).slice(0,10),days:days.size,minutes,currency,us,aware}}
}
function codeOf(name){
 const base=name.replace(/\.[a-z]+$/i,'').toUpperCase()
 const tw=base.match(/(?:^|[^A-Z0-9])(\d{4,6}[A-Z]?)(?=[^A-Z0-9]|$)/)
 if(tw)return tw[1]
 const w=base.split(/[^A-Z0-9]+/).filter(Boolean).filter(x=>!/^(NASDAQ|NYSE|AMEX|BATS|ARCA|TWSE|TPEX|DLY|CSV|DATA|HISTORICAL|\d+(MIN|M|H|D)?)$/.test(x))
 return (w[0]||base.replace(/[^A-Z0-9]/g,'')||'MYMAP').slice(0,12)
}
return {FIELDS,decode,table,guess,missing,convert,codeOf}
})()
if(typeof module!=='undefined')module.exports=QuestCSV
