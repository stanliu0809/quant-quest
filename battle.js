'use strict'
const regionArt={
 "中國市場": "<path d=\"M6 45V31h10v5h8V26h12v10h8v-5h10v14Z\"/><path d=\"M6 31v-4h3v3h4v-3h3v4M24 26v-4h3v3h6v-3h3v4M44 31v-4h3v3h4v-3h3v4\"/><path d=\"M27 45v-7q3-4 6 0v7\"/>",
 "日本市場": "<path d=\"M8 16q22 5 44 0l1 6H7Z\"/><path d=\"M13 29h34M18 22v23M42 22v23M30 22v7\"/>",
 "台灣市場": "<path d=\"M38 6q6 4 3 13l-5 13-7 15-5-7 1-12 7-14Z\"/><path d=\"M30 28l4-7 3 6\"/>",
 "石油之都": "<path d=\"M30 10L18 46M30 10l12 36M22 34h16M25 24h10M20 40l18-6M23 30l14 4\"/><path d=\"M12 46h36M30 10q-8-2-6-7 5 0 6 7Z\"/>",
 "其他市場": "<path d=\"M8 46V30h20v16ZM32 46V30h20v16ZM20 28V13h20v15Z\"/><path d=\"M8 38h20M32 38h20M20 20h20\"/>",
 "科技城市": "<path d=\"M9 46V24h12v22M24 46V11h13v35M40 46V20h11v26\"/><path d=\"M30 11V5M13 30h4M13 36h4M28 18h5M28 25h5M28 32h5M44 27h3M44 34h3\"/>",
 "美國市場": "<path d=\"M10 46V30h9v16M41 46V28h9v18M23 46V22h14v24M26 22v-6h8v6M30 16V5\"/><path d=\"M27 28v13M33 28v13M6 46h48\"/>",
 "債券銀行": "<path d=\"M7 22L30 8l23 14Z\"/><path d=\"M12 26v15M22 26v15M38 26v15M48 26v15M8 46h44M10 41h40\"/><circle cx=\"30\" cy=\"17\" r=\"2.5\"/>",
 "新興市場": "<path d=\"M30 46V25M30 33q-15 1-16-13 15-1 16 13ZM30 28q0-15 16-16 1 16-16 16Z\"/><path d=\"M14 46h32\"/>",
 "槓桿交易": "<path d=\"M8 34L52 16M30 25l-9 21h18Z\"/><path d=\"M8 34l-2-10h11l2 5ZM47 18l-3-9h9l2 6\"/>",
 "歐洲市場": "<path d=\"M10 46V22h9v7h22v-7h9v24Z\"/><path d=\"M8 22l6.500-12L21 22ZM39 22l6.500-12L52 22M26 46v-7q4-5 8 0v7M30 29V16h8l-3 3 3 3h-8\"/>"
}
const heroAt=(role,mood,form)=>'--hx:'+({Aero:0,Breach:50,Orbit:100}[role]||0)+'%;--hy:'+(form?(mood==='sad'?100:0)+'%;--sheet:url(form-'+form+'.webp)':({ready:0,happy:50,sad:100}[mood]||0)+'%')
/* 每一階出招圖的寬度，和武器前端的位置（以角色高度為 1）。 */
const STRIKE={Aero:[[102.4,.99],[101.1,.98],[102.6,1],[102.6,1]],Breach:[[115.4,.87],[119,.96],[114.9,.97],[122.6,1.05]],Orbit:[[104.2,.87],[106.2,.93],[99.6,.83],[98.3,.85]]}
const Art={
 region(name){return '<svg viewBox="0 0 60 52" aria-hidden="true">'+(regionArt[name]||'<path d="M8 14l14-5 16 5 14-5v32l-14 5-16-5-14 5ZM22 9v32M38 14v32"/>')+'</svg>'},
 /* form 是進化階段。0 是原本的形象，之後每通過一關進化一次。 */
 hero(role,mood='ready',extra='',form=0){return '<span class="hero '+extra+(form?' evolved':'')+'" style="'+heroAt(role,mood,form)+'" role="img" aria-label="'+role+' '+({ready:'準備出征',happy:'開心慶祝',sad:'低頭失落'}[mood]||'')+'"></span>'},
 map(us=false){
 const land=us?'M34 70L57 42L86 45L102 28L133 42L150 36L168 51L194 46L221 59L251 40L275 56L265 72L277 86L253 110L230 109L216 128L199 118L176 135L152 119L126 121L110 105L83 106L68 94L45 97Z':'M173 20Q193 30 187 58L178 81L172 115L158 146L140 164L132 143L135 110L147 69L155 48Z'
 return '<svg class="map-visual" viewBox="0 0 310 180" aria-hidden="true"><defs><pattern id="lines'+(us?'u':'t')+'" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#c9d1b6" stroke-width=".6"/></pattern></defs><rect x="0" y="0" width="310" height="180" fill="url(#lines'+(us?'u':'t')+')"/><ellipse cx="155" cy="160" rx="110" ry="12" fill="#d9d6bc" opacity=".3"/><path d="'+land+'" transform="translate(0 5)" fill="#b3b88a"/><path d="'+land+'" fill="'+(us?'#ccd5a5':'#b8c890')+'" stroke="#81955b" stroke-width="1.5"/><path d="'+(us?'M66 58l8-13 8 13M91 64l8-13 8 13M218 88l8-13 8 13':'M162 61l7-12 7 12M151 101l7-12 7 12M145 128l6-10 6 10')+'" fill="none" stroke="#859965" stroke-width="2"/><path d="'+(us?'M99 81Q157 50 209 92':'M162 63Q145 84 151 114')+'" fill="none" stroke="#f9f3d9" stroke-width="4" stroke-dasharray="5 4"/><g transform="translate('+(us?'185 62':'163 87')+')"><path d="M0 28V0" stroke="#5f6244" stroke-width="2"/><path d="M1 0h24l-5 6 5 6H1Z" fill="#a56e41"/><circle cy="28" r="4" fill="#f8e7a3" stroke="#956b3c"/></g><g fill="none" stroke="#a9986c"><circle cx="280" cy="147" r="16"/><path d="M280 128v38m-19-19h38m-19-12-4 12 4-3 4 3Z"/></g><text x="280" y="125" text-anchor="middle" fill="#998963" font-size="10">N</text></svg>'
 },
/* 最近 n 根 K 棒亮起來，表示 ATR 的計算範圍。 */
 atr(n){
 let s='',v=60;for(let i=0;i<70;i++){const o=v;v=56-26*Math.sin(i/8.5)-9*Math.sin(i*1.35);const on=i>=70-n,x=12+i*6.8,a=Math.min(o,v),h=Math.max(3,Math.abs(v-o)),up=v<o;s+='<g opacity="'+(on?1:.22)+'"><path d="M'+(x+2)+' '+(a-6)+'V'+(a+h+6)+'" stroke="#8a7a52"/><rect x="'+x+'" y="'+a.toFixed(1)+'" width="4" height="'+h.toFixed(1)+'" fill="'+(up?'#b2452f':'#2f6a48')+'"/></g>'}
 const x=12+(70-n)*6.8;return '<svg viewBox="0 0 500 126" role="img" aria-label="最近 '+n+' 根 K 棒"><rect x="'+(x-3)+'" y="2" width="'+(n*6.8+3)+'" height="108" rx="4" fill="#e3e9d0"/>'+s+'<path d="M'+x+' 118H486M'+x+' 113v10M486 113v10" stroke="#80591f" stroke-width="2" fill="none"/></svg>'
 },
 /* 用同一段示意價格，實際算出布林通道。圓點是收盤跌出下軌的位置。 */
 bands(n,k){
 const c=Array.from({length:130},(_,i)=>62-20*Math.sin(i/9)-12*Math.sin(i/3.1)-6*Math.sin(i*1.7)),N=70,at=i=>6+(i-60)*4.17
 const rows=c.map((v,i)=>{if(i<60)return null;const w=c.slice(i-n+1,i+1),m=w.reduce((a,b)=>a+b)/n;return [m,k*Math.sqrt(w.reduce((a,b)=>a+(b-m)**2,0)/n),v]}).slice(60)
 const y=v=>Math.max(2,Math.min(124,v)).toFixed(1),line=f=>rows.map((r,i)=>(i?'L':'M')+at(i+60).toFixed(1)+' '+y(f(r))).join('')
 return '<svg viewBox="0 0 300 126" preserveAspectRatio="none" role="img" aria-label="'+n+' 期均線，上下 '+k+' 倍標準差"><path d="'+line(r=>r[0]-r[1])+rows.map((r,i)=>'L'+at(129-i).toFixed(1)+' '+y(rows[N-1-i][0]+rows[N-1-i][1])).join('')+'Z" fill="#e3e9d0"/><g fill="none" stroke-linejoin="round"><path d="'+line(r=>r[0]-r[1])+line(r=>r[0]+r[1])+'" stroke="#a5672f" stroke-width="2"/><path d="'+line(r=>r[0])+'" stroke="#80591f" stroke-width="2" stroke-dasharray="6 5"/><path d="'+line(r=>r[2])+'" stroke="#2f6a48" stroke-width="3"/></g>'+rows.map((r,i)=>r[2]>r[0]+r[1]?'<circle cx="'+at(i+60).toFixed(1)+'" cy="'+y(r[2])+'" r="5" fill="#fff8e2" stroke="#b2452f" stroke-width="2.5"/>':'').join('')+'</svg>'
 },
 camp(k,role='Aero'){
 const from=158,to=from+k*36,col={Aero:0,Breach:1,Orbit:2}[role]||0,pad={Aero:14,Breach:14,Orbit:22}[role]
 return '<svg viewBox="0 0 500 236" role="img" aria-label="角色離營地 '+k+' 倍 ATR 的距離"><path d="M14 178H486" stroke="#c8b68b" stroke-width="2"/><path d="M14 179H486V192H14Z" fill="#eee7cf"/><path d="M190 178l3-6 3 6m90 0 3-6 3 6m96 0 3-6 3 6" stroke="#b9bd92" fill="none"/><path d="M40 178L92 88L146 178Z" fill="#d9ba7b" stroke="#907049" stroke-width="2"/><path d="M92 88l16 90h38Z" fill="#c29758"/><path d="M72 178l21-48 22 48" fill="#75614a"/><path d="M92 88V62" stroke="#705741" stroke-width="2"/><path d="M93 62h27l-6 6 6 6H93" fill="#7d8c53"/><text x="92" y="48" text-anchor="middle" fill="#5c6641" font-size="16">營地</text><circle cx="'+from+'" cy="178" r="4.500" fill="#48694c"/><g class="camp-hero" style="transform:translateX('+(to-pad)+'px)"><svg x="0" y="58" width="128" height="128" viewBox="'+col*418+' 0 418 418"><image href="heroes-cut.webp" width="1254" height="1254"/></svg></g><path d="M'+from+' 203v14M'+to+' 203v14M'+from+' 210H'+to+'M'+(from+7)+' 206l-7 4 7 4M'+(to-7)+' 206l7 4-7 4" fill="none" stroke="#997b45" stroke-width="2"/><text x="'+(k<3?to+12:(from+to)/2)+'" y="'+(k<3?216:232)+'" text-anchor="'+(k<3?'start':'middle')+'" fill="#6b5835" font-size="17">'+k+' 倍 ATR 距離</text></svg>'
 },
 foe(red){return '<span class="foe '+(red?'f2':'f1')+'"><img src="foe-'+(red?'red':'green')+'.webp" alt=""></span>'},
 /* 三位角色各自的戰鬥畫面，出征與參數掃描的等待畫面共用。尺寸跟著外框縮放。 */
 arena(role,form=0){
 const st=form&&STRIKE[role][form-1]
 const spark=(c,f)=>'<path d="M50 4l9 27 27-14-14 27 26 6-26 8 14 26-27-13-9 27-9-27-27 13 14-26-26-8 26-6-14-27 27 14Z" fill="'+f+'" stroke="'+c+'" stroke-width="3" stroke-linejoin="round"/>'
 const fx={
 Aero:'<svg class="fx rush" viewBox="0 0 120 60"><path d="M4 12h70M22 30h92M0 48h62" stroke="#fffbe6" stroke-width="5" stroke-linecap="round"/></svg><svg class="fx dust" viewBox="0 0 100 40"><g fill="#efe3c2"><circle cx="20" cy="28" r="11"/><circle cx="42" cy="22" r="15"/><circle cx="66" cy="29" r="10"/></g></svg><svg class="fx hit" viewBox="0 0 100 100"><path d="M8 78Q36 22 94 14Q56 42 44 92Q34 74 8 78Z" fill="#fffbe0" stroke="#e0b64f" stroke-width="3"/><path d="M58 60l34 12M50 74l18 22M70 44l28-2" stroke="#e0b64f" stroke-width="5" stroke-linecap="round"/></svg>',
 Breach:'<svg class="fx smoke" viewBox="0 0 100 70"><g fill="#f4efe2"><circle cx="26" cy="42" r="17"/><circle cx="50" cy="30" r="21"/><circle cx="74" cy="42" r="15"/></g></svg><span class="fx ball"><i></i></span><svg class="fx hit" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40" fill="#f0a24a" opacity=".55"/>'+spark('#c9552f','#ffd66b')+'</svg>',
 Orbit:'<svg class="fx ring" viewBox="0 0 200 70"><ellipse cx="100" cy="35" rx="94" ry="29" fill="#c3a6ea" opacity=".45"/><g fill="none" stroke="#7d5aa8" stroke-width="4"><ellipse cx="100" cy="35" rx="94" ry="29"/><ellipse cx="100" cy="35" rx="66" ry="19" stroke-dasharray="9 7"/><path d="M100 8l52 40H48ZM100 62L48 22h104Z" stroke-width="2.500"/></g></svg><span class="fx orb"></span><span class="fx orb o2"></span><span class="fx orb o3"></span><svg class="fx hit" viewBox="0 0 100 100">'+spark('#7d5aa8','#eadcff')+'</svg>'}[role]
 return '<div class="arena arena-'+role+' form'+form+'" '+(st?'style="--sw:'+st[0]+'%;--rc:'+st[1]+'" ':'')+'aria-hidden="true"><svg class="battle-scenery" viewBox="0 0 1000 360" preserveAspectRatio="xMidYMax slice"><path d="M0 240L100 148L200 220L330 133L490 228L640 160L800 222L930 155L1000 204V360H0Z" fill="#9cb99a"/><path d="M0 250Q160 180 340 250Q590 150 800 248Q920 180 1000 240V360H0Z" fill="#9eac76"/><path d="M0 312Q270 250 1000 300V360H0Z" fill="#c6b48a"/><g stroke="#7b8e5a" fill="#7d995d"><path d="M46 259v-62m-19 37 19-46 22 46Z"/><path d="M940 272v-54m-16 28 16-43 18 43Z"/><path d="M560 236v-34m-11 20 11-29 11 29Z"/></g></svg>'+this.foe(false)+this.foe(true)+'<div class="fighter"><i class="shade"></i><div class="bob">'+this.hero(role,'ready','',form)+'<img class="strike" src="strike-'+role+(form?'-'+form:'')+'.webp" alt=""></div></div>'+fx+'<span class="fx coin">◉</span></div>'
 },
 arenas(list,form=0){return '<div class="arena-row n'+list.length+'">'+list.map(k=>'<figure>'+this.arena(k,form)+'<figcaption>'+roles[k].job+'<small>'+intro[k].title+'</small></figcaption></figure>').join('')+'</div>'},
 battle(role,form=0){
 return '<div class="battle-layout"><div class="battle-banner"><span>⚔　'+role+' ・ '+roles[role].job+' 正在出征</span><span>八年遠征・4＋4</span></div><div class="battle-viewport">'+this.arena(role,form)+'<div class="battle-caption">情境動畫・金幣變化非實際損益</div></div><div class="battle-footer"><h2 id="loadingTitle">遠征進行中<span class="loading-dots"></span></h2><p id="loadingMessage">依照你選擇的參數，計算練功與實戰成績。</p><div class="run-progress" id="loadingLine" role="progressbar" aria-label="完成進度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div><i></i></div><b id="loadingPct">0%</b></div><button id="viewResult" class="primary" hidden>查看八年戰績</button><p class="small-note" id="loadingSmall">先讀取資料，再讓角色依規則行動。</p><button id="cancelMission" class="danger">取消本次出征</button></div></div>'
 }
}

