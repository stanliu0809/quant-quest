"use strict";
const DAY=86400000,keys=['進場時間','出場時間','方向','進場價','出場價','股數','報酬率','出場原因','樣本'];
function stamp(t){return new Date(t).toISOString().slice(0,19).replace('T',' ')}
function fields(l){return l.includes('"')?l.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(v=>v.trim().replace(/^"|"$/g,'')):l.split(',')}
function parser(us){
 const z=new Intl.DateTimeFormat('sv-SE',{timeZone:us?'America/New_York':'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 let cache=new Map()
 return str=>{
 let s=str.trim(),ms
 if(/^\d{10}$|^\d{13}$/.test(s))ms=+s*(s.length===10?1000:1)
 else if(/[Zz]$|[T ]\d\d?:\d\d.*[+-]\d\d:?\d\d$/.test(s))ms=Date.parse(s)
 else{
 s=s.replace(/^(\d{4})(\d{2})(\d{2})\b/,'$1-$2-$3').replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/,'$3-$1-$2').replace(/\//g,'-').replace('T',' ')
 const a=s.match(/^(\d{4})-(\d\d?)-(\d\d?)(?: +(\d\d?):(\d\d)(?::(\d\d)(?:\.\d+)?)?)?$/)
 if(!a)return Date.parse(s+' UTC')
 return Date.UTC(+a[1],a[2]-1,+a[3],+a[4]||0,+a[5]||0,+a[6]||0)}
 if(!Number.isFinite(ms))return NaN;
 const h=Math.floor(ms/3600000);if(!cache.has(h))cache.set(h,Date.parse(z.format(new Date(h*3600000)).replace(' ','T')+'Z')-h*3600000);
 return ms+cache.get(h)
 }}
function parseCSV(txt,us){
 const lines=txt.trim().split(/\r?\n/),head=fields(lines[0]).map(c=>c.toLowerCase().trim())
 const col=['open','high','low','close'].map(x=>head.indexOf(x)),date=head.indexOf('date'),time=head.indexOf('time'),ti=['datetime','timestamp','time','date'].map(x=>head.indexOf(x)).find(i=>i>=0)
 if(ti===undefined||col.includes(-1))throw Error('CSV 需要時間欄位及 Open、High、Low、Close。請查看冒險指南。')
 let rows=[],read=parser(us),bad=0,last=-Infinity,sorted=true
 for(let i=1;i<lines.length;i++){
 const a=fields(lines[i]);lines[i]='';if(!a[ti]){bad++;continue}
 const t=read(date>=0&&time>=0?a[date]+' '+a[time]:a[ti]),o=+a[col[0]],h=+a[col[1]],l=+a[col[2]],c=+a[col[3]]
 if(!Number.isFinite(t+o+h+l+c)||Math.min(o,h,l,c)<=0){bad++;continue}
 if(t<last)sorted=false;last=t;rows.push({t,o,h,l,c})}
 if(!sorted)rows.sort((a,b)=>a.t-b.t)
 const raw=rows.filter((b,i)=>!i||b.t!==rows[i-1].t)
 if(raw.length<53)throw Error('資料不足，至少需要 53 根有效 K 棒。')
 return {raw,drop:bad+rows.length-raw.length}
}
function group(raw,tf,us){
 let gaps=new Map();for(let i=1;i<raw.length;i++){let g=raw[i].t-raw[i-1].t;gaps.set(g,(gaps.get(g)||0)+1)}
 let n=0,gap;for(let [g,c] of [...gaps].sort((a,b)=>a[0]-b[0])){n+=c;if(n>=(raw.length-1)/2){gap=g/60000;break}}
 const intra=gap<720,minute=Number.isFinite(+tf),start=us?570:540,end=us?960:810
 if(minute&&(!intra||gap>+tf||(+tf/gap)%1!==0))throw Error('原始資料無法精確合成此週期，請換用更細的 K 棒或選較長週期。')
 let prev,days=-1,first,arr=[],b
 for(const r of raw){
 let d=Math.floor(r.t/DAY)*DAY,m=(r.t-d)/60000
 if(intra&&(m<start||m>=end))continue
 if(d!==prev){days++;prev=d;if(days%2===0)first=intra?d:r.t}
 let t=minute?d+(start+Math.floor((m-start)/+tf)*+tf)*60000:tf==='D'?(intra?d:r.t):tf==='2D'?first:d-((new Date(d).getUTCDay()+6)%7)*DAY
 if(!b||b.t!==t){b={...r,t};arr.push(b)}else{b.h=Math.max(b.h,r.h);b.l=Math.min(b.l,r.l);b.c=r.c}}
 if(arr.length<53)throw Error('合併後僅有 '+arr.length+' 根 K 棒。指標需要暖機，請增加歷史資料或縮短週期。')
 return arr
}
function simulate(bars,st,k,us){
 let cash=us?100000:1000000,pos=0,entry,et,stop,target,pending=false,exit=false,fast,slow
 const fee=(p,q,sell)=>us?Math.max(.005*q,1)+.01*q:Math.max(.001425*.6*p*q,20)+(sell?.001*p*q:0)+.0005*p*q
 const eq=[],ex=[],orders=[]
 function sell(p,t,reason){cash+=p*pos-fee(p,pos,true);orders.push([stamp(et),stamp(t),'多',+entry.toFixed(4),+p.toFixed(4),pos,+((p/entry-1)*100).toFixed(2),reason,et]);pos=0}
 let tr=[],atr
 for(let i=0;i<bars.length;i++){
 let {o,h,l,c,t}=bars[i]
 if(pos&&exit)sell(o,t,st==='Aero'?'反向交叉':'回到中線')
 exit=false
 if(!pos&&pending&&i>51&&atr>0){
 let lot=us?1:1000,unit=us?o+.01+.005:o*(1+.001425*.6+.0005)
 let q=Math.floor(cash/unit/lot)*lot
 if(q>0){pos=q;cash-=o*q+fee(o,q,false);entry=o;et=t;stop=o-k*atr;target=st==='Breach'?o+k*atr*1.5:Infinity}}
 pending=false
 if(pos){if(o<=stop)sell(o,t,'停損（開盤跳空）');else if(l<=stop)sell(stop,t,'停損');else if(h>=target)sell(Math.max(target,o),t,'停利')}
 eq.push(cash+pos*c);ex.push(eq[i]>0?pos*c/eq[i]:0)
 const pc=i?bars[i-1].c:c
 tr.push(Math.max(h-l,Math.abs(h-pc),Math.abs(l-pc)));if(tr.length>14)tr.shift()
 atr=tr.reduce((a,b)=>a+b,0)/14
 let pf=fast,ps=slow
 fast=i?fast*(1-2/21)+c*(2/21):c;slow=i?slow*(1-2/51)+c*(2/51):c
 if(i<51)continue
 if(st==='Aero'){if(!pos)pending=pf<=ps&&fast>slow;else exit=pf>=ps&&fast<slow}
 else if(st==='Breach'){if(!pos){let hh=0;for(let j=i-20;j<i;j++)hh=Math.max(hh,bars[j].h);pending=c>hh}}
 else{let m=0,v=0;for(let j=i-19;j<=i;j++)m+=bars[j].c;m/=20
 for(let j=i-19;j<=i;j++)v+=(bars[j].c-m)**2
 if(!pos)pending=c<m-2*Math.sqrt(v/20);else exit=c>=m}
 }
 if(pos){const b=bars.at(-1);sell(b.c,b.t,'資料結束');eq[eq.length-1]=cash}
 return {orders,eq,ex}
}
function stats(bars,eq,ex,orders,lo,hi,bh){
 let top=-Infinity,dd=0,days=[],r=[],x=0,d0,dt,day
 for(let i=lo;i<hi;i++){const v=bh?bars[i].c/bars[lo].o:eq[i],d=Math.floor(bars[i].t/DAY)
 top=Math.max(top,v);dd=Math.max(dd,(top-v)/top);x+=ex[i]
 if(day!==d){day=d;days.push(v);if(i===lo)d0=d;dt=d}else days[days.length-1]=v}
 if(days.length<2||hi-lo<3)throw Error('兩段資料各需至少兩個交易日及三根 K 棒。')
 for(let i=1;i<days.length;i++)r.push(days[i]/days[i-1]-1)
 let yr=(dt-d0)/365.25,mean=r.reduce((a,b)=>a+b,0)/r.length,sd=Math.sqrt(r.reduce((a,b)=>a+(b-mean)**2,0)/(r.length-1))
 return [sd>0?mean/sd*Math.sqrt(r.length/yr):null,((days.at(-1)/(bh?1:days[0]))**(1/yr)-1)*100,dd*100,orders.length,orders.length?100*orders.filter(o=>o[6]>0).length/orders.length:null,100*x/(hi-lo)]
}
function run(text,market,tf,k,st){
 const us=market==='SPY',{raw,drop}=parseCSV(text,us),bars=group(raw,tf,us)
 const {orders,eq,ex}=simulate(bars,st,k,us)
 const mid=(bars[0].t+bars.at(-1).t)/2,split=bars.findIndex(b=>b.t>=mid)
 orders.forEach(o=>o[8]=o[8]<bars[split].t?'樣本內':'樣本外')
 const segments=[[0,split],[split,bars.length]].map(([lo,hi],i)=>{
 const os=orders.filter(o=>o[8]===(i?'樣本外':'樣本內'))
 return {from:stamp(bars[lo].t),to:stamp(bars[hi-1].t),a:stats(bars,eq,ex,os,lo,hi,false),bh:stats(bars,eq,ex,os,lo,hi,true)}})
 return {segments,drop,n:bars.length,split,orders,eq,times:bars.map(b=>stamp(b.t))}
}
if(typeof module!=='undefined')module.exports={run}
