"""第 II 到第 V 關：接續第 I 關通關的夥伴，每關只加一類設定。

phase='train'  只回傳前四年練功成績，挑設定用
phase='combo'  把幾種設定一起用，仍然只回傳練功成績
phase='battle' 設定鎖定後，才計算並回傳後四年實戰成績
phase='scan'   參數掃描，同一張地圖的多位夥伴一次算完練功與實戰

時段、出場、行情、部位的算法沿用 level2～level5_wfo.py，另外補上
星期、ADX 低於門檻、EMA 多頭排列、每日最多交易筆數。部分平倉、遠征損失上限、防禦資產等舊設定仍可計算，供舊存檔使用。
"""
import json,os,re
from pathlib import Path
import numpy as np
import pandas as pd
import wfo_tw as W
import level2_wfo as L2
import level4_wfo as L4
import expedition as X

DAY='一二三四五'

# ── 每關的選項 ──────────────────────────────────────────────
def hm(m):return f'{m//60:02d}:{m%60:02d}'

def session():
    a,b=[int(x[:2])*60+int(x[3:]) for x in (W.SESSION_START,W.SESSION_END)]
    return a,b

def opt(id,label,patch,star=False):return dict(id=id,label=label,patch=patch,star=star)

MINUTES=(15,30,45,60,90,120)
def level2(role,tf):
    """eff 是這個設定對這種出征頻率真正生效的時間。沒有作用時是空字串。"""
    fams=[]
    if tf.isdigit():
        a,b=session();slots=list(range(a,b,int(tf)));S=[];E=[]
        for n in MINUTES:
            S.append({**opt(f's{n}',f'開盤後 {n} 分才進場',dict(start=hm(a+n))),'eff':hm(min(s for s in slots if s>=a+n))})
            last=max(s for s in slots if s<b-n);E.append({**opt(f'e{n}',f'收盤前 {n} 分不進場',dict(end=hm(b-n))),'eff':'' if last==slots[-1] else hm(last)})
        fams+=[dict(id='start',slot='start',name='進場時間',param='開盤後幾分鐘才進場',ordered=True,options=S),
               dict(id='stop',slot='stop',name='停止時間',param='收盤前幾分鐘不進場',ordered=True,options=E)]
    if tf.isdigit() or tf=='D':
        fams.append(dict(id='day',slot='day',name='交易星期',param='星期幾可以交易',ordered=False,options=[{**opt(f'd{i}',f'避開星期{DAY[i]}',dict(skipdays=[i])),'slot':f'day{i}'} for i in range(5)]))
    return fams

def distinct(fam):
    """掃描時略過沒有作用的設定，效果相同的只留一個。"""
    o=fam['options']
    if 'eff' not in o[0]:return fam
    return {**fam,'options':[x for i,x in enumerate(o) if x['eff'] and (i+1==len(o) or o[i+1]['eff']!=x['eff'])]}

def level3(role,tf):
    # 砲兵在 1.5R 就固定停利，更高的 R 永遠碰不到，不列出
    r=[x for x in (.5,1,1.5,2,2.5,3) if role!='Breach' or x<1.5]
    return [dict(id='be',slot='be',name='保本令',param='見好就收',ordered=True,options=[opt(f'b{x:g}',f'保本令 {x:g}R',dict(breakeven_r=x)) for x in r]),
        dict(id='trail',slot='trail',name='移動停利',param='Trailstop',ordered=True,options=[opt(f't{x}',f'移動停利 {x} 倍 ATR',dict(trail_atr=x)) for x in (3,4,5,6,8,10)])]

def level4(role,tf):
    lv=L4.ADX_LEVELS
    return [dict(id='adx',slot='adxhi',name='ADX 高於門檻',param='高於門檻才進場',ordered=True,options=[opt(f'a{x}',f'ADX 高於 {x}',dict(adx_min=x)) for x in lv]),
        dict(id='calm',slot='adxlo',name='ADX 低於門檻',param='低於門檻才進場',ordered=True,options=[opt(f'c{x}',f'ADX 低於 {x}',dict(adx_max=x)) for x in lv]),
        dict(id='above',slot='ema',name='股價大於 EMA',param='股價在均線上方才進場',ordered=True,options=[opt(f'p{x}',f'股價大於 {x} EMA',dict(above=x)) for x in (50,100,200)]),
        dict(id='stack',slot='stack',name='EMA 多頭排列',param='50EMA > 100EMA > 200EMA',ordered=False,options=[opt('stack','EMA 多頭排列',dict(stack=True))])]

RISKS=(1,1.5,2,2.5,3,3.5,4,4.5,5)
def level5(role,tf):
    f=[dict(id='risk',slot='risk',name='單次出征預算',param='Risk per trade',ordered=True,options=[opt(f'k{x:g}',f'單次出征預算 {x:g}%',dict(risk_pct=x)) for x in RISKS])]
    if tf.isdigit():f.append(dict(id='count',slot='count',name='每日出征次數',param='每日最多交易筆數',ordered=True,options=[opt(f'n{x}',f'每日最多 {x} 筆',dict(max_trades=x)) for x in range(1,6)]))      # 日線以上一天最多進場一次
    return f

def defense_code(v):
    if not isinstance(v,str) or not re.fullmatch('[0-9A-Z]{4,8}',v):raise ValueError('防禦資產的代號無效。')
    return v

LEVELS={2:(level2,'time'),3:(level3,'tools'),4:(level4,'regime'),5:(level5,'risk')}

# ── 設定檢查 ──────────────────────────────────────────────
RULES=dict(time=dict(start=str,end=str,skipday=(0,4)),
    tools=dict(breakeven_r=(.1,10),trail_atr=(.5,30),max_days=(1,500),partial_r=(.1,10),partial_frac=(5,95)),
    regime=dict(kind=str,value=(1,2000),adx_min=(1,99),adx_max=(1,99),above=(2,400)),risk=dict(risk_pct=(.1,100),daily_loss=(.1,100),total_loss=(1,100),max_trades=(1,50)))
def clean_cfg(cfg):
    out={}
    for part,rules in RULES.items():
        got=(cfg or {}).get(part) or {};now={}
        if part=='time' and got.get('skipdays'):
            v=sorted({int(x) for x in got['skipdays']})
            if not set(v)<{0,1,2,3,4}:raise ValueError('一週至少要留一天可以交易。')
            now['skipdays']=v
        if part=='regime' and got.get('stack') is True:now['stack']=True
        if part=='risk' and got.get('defense'):now['defense']=defense_code(got['defense'])
        for k,rule in rules.items():
            v=got.get(k)
            if v is None:continue
            if rule is str:
                if k=='kind':ok=v in ('adx','calm','slope','both')
                else:ok=isinstance(v,str) and pd.notna(pd.to_datetime(v,format='%H:%M',errors='coerce'))
                if not ok:raise ValueError('後續關卡的設定無效。')
                now[k]=v
            else:
                v=float(v)
                if not rule[0]<=v<=rule[1]:raise ValueError('後續關卡的設定無效。')
                now[k]=int(v) if v==int(v) else v
        if now:out[part]=now
    g=out.get('regime') or {}
    if ('kind' in g)!=('value' in g):raise ValueError('後續關卡的設定無效。')
    if 'adx_min' in g and 'adx_max' in g and g['adx_min']>=g['adx_max']:raise ValueError('ADX 的兩個門檻沒有重疊，不會有任何進場機會。')
    return out

def merge(cfg,part,patch):
    out={k:dict(v) for k,v in cfg.items()}
    if patch:out[part]={**out.get(part,{}),**patch}
    return out

# ── 回測 ──────────────────────────────────────────────
def regime_mask(d,rule):
    """每根 K 棒收盤時，戰況是否符合。多項條件要同時成立。None 代表歷史資料不夠。"""
    if 'kind' in rule:return old_mask(d,rule)
    ok=np.ones(len(d),bool)
    if 'adx_min' in rule or 'adx_max' in rule:
        a=L4.adx(d)
        if 'adx_min' in rule:ok&=np.nan_to_num(a,nan=0.0)>rule['adx_min']
        if 'adx_max' in rule:ok&=np.nan_to_num(a,nan=np.inf)<rule['adx_max']
    if 'above' in rule:
        x=L4.regime_mask(d,dict(kind='above',value=rule['above']))
        if x is None:return None
        ok&=x
    if rule.get('stack'):
        if len(d)<200+L4.MIN_BARS_AFTER_WARMUP:return None
        e=[d.close.ewm(span=n,adjust=False).mean().values for n in (50,100,200)]
        ok&=(e[0]>e[1])&(e[1]>e[2])&(np.arange(len(d))>=200)
    return ok

def old_mask(d,rule):
    """舊存檔的戰況設定。"""
    k,v=rule['kind'],rule['value']
    if k=='adx':return L4.regime_mask(d,dict(kind='adx',value=v))
    if k=='calm':
        a=L4.adx(d);return np.nan_to_num(a,nan=np.inf)<v
    slope=L4.regime_mask(d,dict(kind='slope',value=v))
    if k=='slope' or slope is None:return slope
    return slope&L4.regime_mask(d,dict(kind='above',value=v))

def defense_prices(raw,d,tf):
    """防禦資產在每根 K 棒的開盤價與收盤價。那段時間沒有成交時，用前一筆收盤價。上市前是 NaN。"""
    raw=raw.between_time(W.SESSION_START,W.SESSION_END,inclusive='left');t=raw.index.values;o=raw.open.values;c=raw.close.values
    if tf.isdigit():a=d.index.values;b=a+np.timedelta64(int(tf),'m')
    else:      # 日線以上的 K 棒標在最後一個交易日，起點是前一根的隔天
        b=d.index.values+np.timedelta64(1,'D');a=np.r_[d.index.values[:1],b[:-1]]
    i=np.searchsorted(t,a);j=np.searchsorted(t,b)
    last=lambda k:np.where(k>0,c[np.maximum(k-1,0)],np.nan)
    return np.where(i<j,o[np.minimum(i,len(o)-1)],last(i)),last(j)

def battle(d,sig,role,stop_mult,reward,cfg,tf,middle,guard=None):
    """和 level5_wfo.backtest_v5 相同的成交順序，另加部分平倉比例、遠征損失上限、每日最多交易筆數與防禦資產。
    一筆交易是一次進場加上它的出場。當天進場達到上限後，之後的進場訊號都略過，持倉照原規則出場。

    guard=(開盤價, 收盤價, 起算時間)：沒有持倉時，用現金買進防禦資產；要出征時，
    在同一個開盤先賣出再進場。盤中被停損的那一根不買，下一根開盤才換。
    """
    time,tools,risk=[cfg.get(k) or {} for k in ('time','tools','risk')]
    o,h,l,c=[d[k].values.tolist() for k in ('open','high','low','close')]
    atr,mid=d.atr.values.tolist(),d.mid.values.tolist()
    sig=np.asarray(sig).tolist();times=d.index.values
    days=d.index.normalize().values.astype('datetime64[D]').astype(int).tolist()
    n=len(d);cost=W.COST_PER_SIDE;LOT=W.LOT
    warm=max(W.AERO_SLOW,W.BREACH_LOOKBACK+1,W.ORBIT_PERIOD,W.ATR_PERIOD)+1
    allow=np.ones(n,bool)
    if tf.isdigit():
        m=L2.entry_mask(d,time.get('start'),time.get('end'))
        if m is not None:allow&=m
    if time.get('skipday') is not None:allow&=d.index.dayofweek!=time['skipday']      # 舊存檔
    if time.get('skipdays'):allow&=~d.index.dayofweek.isin(time['skipdays'])
    allow=allow.tolist()
    be_r,trail,part_r=tools.get('breakeven_r'),tools.get('trail_atr'),tools.get('partial_r')
    frac=tools.get('partial_frac',50)/100
    a,b=session()
    per_day=-(-(b-a)//int(tf)) if tf.isdigit() else {'D':1,'2D':1/2,'3D':1/3,'W':1/5}[tf]
    max_bars=max(1,int(round(tools['max_days']*per_day))) if tools.get('max_days') else None
    risk_pct,daily_loss,total_loss=risk.get('risk_pct'),risk.get('daily_loss'),risk.get('total_loss')
    most=risk.get('max_trades') or 10**9;today=0
    split=int(np.searchsorted(times,np.datetime64(middle)))      # 練功與實戰各算一趟遠征
    cash=float(W.CAPITAL);pos=0;entry=stop=target=dist=peak=0.0;part_px=np.inf;held=0;pending=0;exit_next=False
    cash_end=np.empty(n);pos_end=np.empty(n);entries=[]
    dq=0;dq_end=np.zeros(n)
    if guard:go,gc=guard[0].tolist(),guard[1].tolist();g0=int(np.searchsorted(times,guard[2]))
    day_eq=zone_eq=cash;stopped_day=None;halted=False;halts=[];prev=cash
    for i in range(n):
        mid_exit=False
        if i==0 or days[i]!=days[i-1]:day_eq=prev;today=0
        if i==split:zone_eq=prev;halted=False
        if pos>0 and exit_next:
            cash+=pos*o[i]*(1-cost);pos=0;mid_exit=role=='Orbit'
        exit_next=False
        if pos==0 and pending==1 and not mid_exit and i>warm and allow[i] and not halted and stopped_day!=days[i] and today<most:
            x=atr[i-1]
            if x==x and x>0:
                price=o[i];gap=stop_mult*x
                fund=cash+dq*go[i]*(1-cost) if dq else cash
                qty=int(fund/(price*(1+cost))//LOT*LOT)
                if risk_pct:qty=min(qty,int(fund*risk_pct/100/gap//LOT*LOT))
                if qty>0:
                    cash=fund;dq=0
                    cash-=qty*price*(1+cost);pos=qty;entry=peak=price;dist=gap;stop=price-dist
                    target=price+dist*reward if role=='Breach' else np.inf
                    part_px=price+dist*part_r if part_r else np.inf
                    held=0;today+=1;entries.append(times[i])
        pending=0
        if guard and pos==0 and dq==0 and i>=g0 and go[i]==go[i]:
            dq=int(cash/(go[i]*(1+cost))//LOT*LOT);cash-=dq*go[i]*(1+cost)
        if pos>0:
            if o[i]<=stop:cash+=pos*o[i]*(1-cost);pos=0
            elif l[i]<=stop:cash+=pos*stop*(1-cost);pos=0
            elif h[i]>=target:cash+=pos*max(target,o[i])*(1-cost);pos=0
            elif h[i]>=part_px:
                q=int(pos*frac//LOT*LOT)
                if q>0:cash+=q*max(part_px,o[i])*(1-cost);pos-=q
                part_px=np.inf
        if pos>0:
            held+=1;peak=max(peak,h[i])
            if be_r and peak>=entry+be_r*dist:stop=max(stop,entry)
            if trail and atr[i]==atr[i]:stop=max(stop,peak-trail*atr[i])
            if max_bars and held>=max_bars:exit_next=True
        prev=cash+pos*c[i]+(dq*gc[i] if dq else 0)
        if daily_loss and day_eq>0 and prev<=day_eq*(1-daily_loss/100):
            stopped_day=days[i];exit_next=exit_next or pos>0
        if total_loss and not halted and prev<=zone_eq*(1-total_loss/100):
            halted=True;halts.append(times[i]);exit_next=exit_next or pos>0
        cash_end[i]=cash;pos_end[i]=pos;dq_end[i]=dq
        if i>=warm:
            s=sig[i]
            if pos==0:pending=1 if s==1 else 0
            elif role=='Aero' and s==-1:exit_next=True
            elif role=='Orbit' and c[i]>=mid[i]:exit_next=True
    return cash_end,pos_end,np.array(entries,dtype='datetime64[ns]'),halts,dq_end

class Camp:
    def __init__(self,options,m,bars,vault=None):
        self.vault=vault if vault is not None else {}
        self.role=options.get('role');self.tf=str(options.get('tf'));self.stop=float(options.get('stop',0));self.atr=X.atr_of(options);self.bb=X.bb_of(options)
        if self.role not in W.STRATEGIES or self.tf not in X.TIMEFRAMES or not 1<=self.stop<=6:raise ValueError('夥伴的基本裝備無效。')
        self.m=m
        k=(self.tf,self.atr,self.bb)
        if k not in bars:bars[k]=X.bars_for(m,self.tf,self.atr,self.bb)
        self.d=bars[k]
        self.sig=X.signals_for(self.m,self.d,self.role);self.masks={}
        t=self.m['dates'];a,b,c=[np.datetime64(self.m[k]) for k in ('start','middle','end')]
        self.idx=[np.where((t>=p)&(t<q))[0] for p,q in ((a,b),(b,c))]
    def run(self,cfg):
        sig=self.sig;rule=cfg.get('regime')
        if rule:
            key=json.dumps(rule,sort_keys=True)
            if key not in self.masks:self.masks[key]=regime_mask(self.d,rule)
            if self.masks[key] is None:return None
            sig=np.where((sig==1)&~self.masks[key],0,sig)
        code=(cfg.get('risk') or {}).get('defense');guard=None
        if code:
            raw,day=self.vault_of(code);key=(code,self.tf)
            if key not in self.vault:self.vault[key]=defense_prices(raw,self.d,self.tf)
            guard=(*self.vault[key],np.datetime64(self.m['start']))
        X.tune(self.atr,self.bb)
        cash,pos,ent,halts,dq=battle(self.d,sig,self.role,self.stop,1.5 if self.role=='Breach' else np.nan,cfg,self.tf,self.m['middle'],guard)
        eq=W.daily_equity(self.d,cash,pos,self.m['day'])
        if code:      # 每日收盤時手上的防禦資產，用它當天的收盤價計算
            b=self.d.index.normalize().values if self.tf.isdigit() else self.d.index.values;k=np.searchsorted(b,self.m['day'].index.values,side='right')-1;ok=k>=0
            eq[ok]+=np.nan_to_num(dq[k[ok]]*day.reindex(self.m['day'].index,method='ffill').values[ok])
        return eq,ent,halts
    def vault_of(self,code):
        if code not in self.vault:
            path=self.vault.get('path')
            if not path or not Path(path).is_file():raise ValueError('還沒有載入防禦資產 '+code+' 的行情。')
            raw,_=X.read_market(path,False);raw.attrs['sourceMinutes']=5
            if raw.index[0]>self.m['start']+pd.Timedelta(days=31) or raw.index[-1]<self.m['end']-pd.Timedelta(days=31):raise ValueError('防禦資產 '+code+' 的行情沒有涵蓋這八年，請換一檔。')
            self.vault[code]=(raw,W.daily_bars(raw).close)
        return self.vault[code]
    def zone(self,res,i):
        eq,ent,halts=res;m=self.m;a,b=[(m['start'],m['middle']),(m['middle'],m['end'])][i]
        a,b=np.datetime64(a),np.datetime64(b);x=W.seg_metrics(eq,m['dates'],a,b,ent);e=eq[self.idx[i]]
        halt=[str(pd.Timestamp(t).date()) for t in halts if a<=t<b]
        return dict(sharpe=x['夏普值'],mdd=x['MDD'],cagr=x['CAGR'],trades=x['交易次數'],gain=(e[-1]/e[0]-1)*100,halt=halt[0] if halt else None)

# ── 練功證據 ──────────────────────────────────────────────
def evidence(level,x,base,adj,ordered):
    """沿用 level2_wfo.adopt_ok 的訓練段條件。第 V 關另外接受『夏普大致不變、最大損失明顯變小』。"""
    gain=x['sharpe']-base['sharpe']
    if level==5 and gain>=-.05 and x['mdd']<=base['mdd']*.8:return True,'最大損失至少少兩成，夏普大致不變'
    need=L2.ADOPT_SHARPE_GAIN if ordered else L2.ADOPT_UNORDERED_GAIN
    if not gain>=need:return False,f'夏普提高不到 {need:.2f}'
    if not x['cagr']>=base['cagr']-L2.ADOPT_MAX_CAGR_DROP:return False,'年化收穫下降太多'
    if not x['mdd']<=base['mdd']+L2.ADOPT_MAX_MDD_RISE:return False,'最大損失變大'
    if ordered:
        s=[a['sharpe'] for a in adj]
        if not s or min(s)<base['sharpe'] or max(s)<base['sharpe']+L2.NEIGHBOR_MIN_GAIN:return False,'附近的設定沒有一起改善'
    return True,'夏普提高，附近的設定也改善' if ordered else '夏普明顯提高'

def neighbours(fam,k,got):
    n=len(fam['options']);c=fam.get('cols')
    if c:ids=[k-1 if k%c else -1,k+1 if (k+1)%c else -1,k-c,k+c]
    else:
        ids=[k-1,k+1];o=fam['options']
        if 'eff' in o[k]:      # 效果相同的鄰居不算，往外找真正不同的設定
            ids=[next((j for j in rng if o[j]['eff'] and o[j]['eff']!=o[k]['eff']),-1) for rng in (range(k-1,-1,-1),range(k+1,n))]
    return [got[j] for j in ids if 0<=j<n and got[j]]

_KEPT={}
def ground(path,options,progress):
    """同一張地圖連續計算時，沿用已讀好的行情。防禦資產放在同一個資料夾的 defense.csv。"""
    key=json.dumps([options.get(k) for k in ('market','end','us','sourceMinutes')]+[os.path.getsize(path)])
    if _KEPT.get('key')!=key or _KEPT.get('serial')!=X.SERIAL:
        _KEPT.clear();m=X.prepare(path,options,progress);_KEPT.update(key=key,serial=X.SERIAL,m=m,bars={},vault={})
    X.set_rules(_KEPT['m'],options);_KEPT['vault']['path']=str(Path(path).with_name('defense.csv'))
    return _KEPT
def camp_for(path,options,progress):
    g=ground(path,options,progress);who=(options.get('role'),str(options.get('tf')),float(options.get('stop',0)),X.atr_of(options),X.bb_of(options))
    if g.get('who')!=who:g.update(camp=Camp(options,g['m'],g['bars'],g['vault']),who=who)
    return g['camp']

def verdict(level,fam,k,got,same,base_train):
    if got[k] is None:return False,'歷史資料不夠算這條均線'
    if same:return False,'和原本完全相同，沒有作用'
    return evidence(level,got[k],base_train,neighbours(fam,k,got),fam['ordered'])

def scan(path,options,progress):
    """每位夥伴逐一試過勾選的工具。keep 表示練功有證據、實戰沒變差、仍符合第 I 關判定。"""
    level=int(options['level']);make,part=LEVELS[level];want=options.get('families');people=options.get('members') or []
    if not people or len(people)>60:raise ValueError('請選擇要掃描的夥伴。')
    g=ground(path,options,progress);m=g['m'];out=[]
    ab=[(m['start'],m['middle']),(m['middle'],m['end'])]
    for n,who in enumerate(people):
        progress(f'第 {n+1} / {len(people)} 位夥伴')
        try:
            camp=Camp(who,m,g['bars'],g['vault']);cfg=clean_cfg(who.get('cfg'));cfg.pop(part,None);base=camp.run(cfg)
            if base is None:raise ValueError('資料不夠計算這位夥伴的行情濾網。')
            b=[camp.zone(base,0),camp.zone(base,1)];rows=[]
            for f in map(distinct,make(camp.role,camp.tf)):
                if want and f['id'] not in want or not f['options']:continue
                res=[camp.run(merge(cfg,part,x['patch'])) for x in f['options']];got=[camp.zone(r,0) if r else None for r in res]
                for k,x in enumerate(f['options']):
                    r=res[k]
                    if r is None:continue
                    same=np.array_equal(r[0][camp.idx[0]],base[0][camp.idx[0]]);ok,why=verdict(level,f,k,got,same,b[0]);t=camp.zone(r,1)
                    reasons=X.judge(m,*[W.seg_metrics(r[0],m['dates'],np.datetime64(p),np.datetime64(q),r[1]) for p,q in ab])[1]
                    better=round(t['sharpe'],2)>=round(b[1]['sharpe'],2) or level==5 and t['mdd']<=b[1]['mdd']*.8 and t['sharpe']>=b[1]['sharpe']-.05
                    line=[round(float(v)) for i in camp.idx for v in r[0][i][np.linspace(0,len(i)-1,40).round().astype(int)]]
                    rows.append(dict(id=x['id'],fam=f['name'],label=x['label'],patch=x['patch'],train=got[k],test=t,ok=ok,why=why,better=bool(better),reasons=reasons,keep=bool(ok and better and not reasons),line=line))
            out.append(dict(id=who.get('id'),before=dict(train=b[0],test=b[1]),rows=rows))
        except ValueError as err:out.append(dict(id=who.get('id'),error=str(err)))
    return json.dumps(X.clean(dict(version=1,level=level,phase='scan',members=out)),ensure_ascii=False,allow_nan=False)

def army(path,options,progress):
    """第 VI 關：同一張地圖上，每位夥伴帶著全部設定走完八年，回傳每日收盤淨值。"""
    people=options.get('members') or []
    if not people or len(people)>200:raise ValueError('請選擇要編隊的夥伴。')
    g=ground(path,options,progress);m=g['m'];keep=np.concatenate(Camp(people[0],m,g['bars'],g['vault']).idx);out=[]
    for n,who in enumerate(people):
        if n%10==0:progress(f'第 {n+1} / {len(people)} 位夥伴')
        try:
            res=Camp(who,m,g['bars'],g['vault']).run(clean_cfg(who.get('cfg')))
            if res is None:raise ValueError('資料不夠計算這位夥伴的行情濾網。')
            out.append(dict(id=who.get('id'),eq=[round(float(v)) for v in res[0][keep]]))
        except ValueError as err:out.append(dict(id=who.get('id'),error=str(err)))
    return json.dumps(dict(version=1,phase='army',days=m['dates'][keep].astype('datetime64[D]').astype(int).tolist(),members=out),ensure_ascii=False)

def run(path,options,progress=lambda x:None):
    if options.get('phase')=='army':return army(path,options,progress)
    level=int(options.get('level',0))
    if level not in LEVELS:raise ValueError('沒有這一關。')
    if options.get('phase')=='scan':return scan(path,options,progress)
    make,part=LEVELS[level];phase=options.get('phase')
    cfg=clean_cfg(options.get('cfg'));camp=camp_for(path,options,progress)
    fams=make(camp.role,camp.tf)
    if part=='regime':cfg.pop('regime',None)
    else:cfg.pop(part,None)
    if phase=='battle':progress('用原本的配置再走一次')
    base=camp.run(cfg)
    if base is None:raise ValueError('資料不夠計算這位夥伴的行情濾網。')
    base_train=camp.zone(base,0)
    out=dict(version=1,level=level,phase=phase,currency=camp.m['currency'],lot=W.LOT)
    if phase=='train':
        total=sum(len(f['options']) for f in fams);done=0
        for f in fams:
            got=[]
            for x in f['options']:
                progress(f'練功中　{f["name"]}　{done} / {total}');done+=1
                r=camp.run(merge(cfg,part,x['patch']))
                got.append(camp.zone(r,0) if r else None)
                x['same']=bool(r and np.array_equal(r[0][camp.idx[0]],base[0][camp.idx[0]]))
            for k,x in enumerate(f['options']):
                x['train']=got[k]
                x['ok'],x['why']=verdict(level,f,k,got,x['same'],base_train)
        out.update(base=base_train,families=fams)
    else:
        known={x['id']:(f,x) for f in fams for x in f['options']}
        picks=options.get('picks') or [];patch={};slots=set()
        for p in picks:
            if p not in known:raise ValueError('選擇的設定無效。')
            slot=known[p][1].get('slot') or known[p][0]['slot'];now=known[p][1]['patch']
            if slot in slots:raise ValueError('選擇的設定無效。')
            slots.add(slot)
            for k,v in now.items():patch[k]=patch.get(k,[])+v if k=='skipdays' else v
        if len(patch.get('skipdays',[]))>4:raise ValueError('一週至少要留一天可以交易。')
        if not patch and phase!='battle':raise ValueError('還沒有選擇設定。')
        if phase=='battle' and patch:progress('帶上設定出征')
        new=clean_cfg(merge(cfg,part,patch));r=camp.run(new) if patch else base      # 不添加設定，也照樣走完實戰
        if r is None:raise ValueError('歷史資料不夠算這條均線。')
        x=camp.zone(r,0)
        if phase=='combo':
            ok,why=evidence(level,x,base_train,[],False);out.update(train=x,ok=ok,why=why)
        elif phase=='battle':
            progress('設定已鎖定，前進實戰區')
            m=camp.m
            def side(res):
                raw=[W.seg_metrics(res[0],m['dates'],np.datetime64(a),np.datetime64(b),res[1]) for a,b in ((m['start'],m['middle']),(m['middle'],m['end']))]
                pick=lambda i,n:[round(float(v)) for v in res[0][camp.idx[i]][np.linspace(0,len(camp.idx[i])-1,n).round().astype(int)]]
                return dict(train=camp.zone(res,0),test=camp.zone(res,1),reasons=X.judge(m,*raw)[1],curves=[pick(0,240),pick(1,240)],gold=[[float(res[0][i][0]),float(res[0][i][-1])] for i in camp.idx],line=pick(0,40)+pick(1,40))
            out.update(before=side(base),after=side(r),cfg=new,buyHoldTrain=dict(m['bench_train']),buyHold=dict(m['bench']))
        else:raise ValueError('沒有這個步驟。')
    return json.dumps(X.clean(out),ensure_ascii=False,allow_nan=False)
