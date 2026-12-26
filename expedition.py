"""One chosen character, one map, eight years split into two four-year periods."""
import io,json,sys
from pathlib import Path
import numpy as np
import pandas as pd
import wfo_tw as W
_ORIGINAL_INTRADAY=W.is_intraday
_ORIGINAL_BASE_MINUTES=W.base_minutes

def taipei_times(s):
    """內建行情的時間都是 2016-11-11T10:50:00+08:00 這種寫法（中間可以是空格），直接取當地時間，比逐筆解析時區快很多。其他寫法回傳 None。"""
    v=s.tolist()
    if not all(len(x)==25 and x[10] in 'T ' and x[19:]=='+08:00' for x in v):return None
    try:return pd.Series(np.array([x[:19] for x in v],dtype='datetime64[s]').astype('datetime64[ns]'),index=s.index)
    except ValueError:return None

def read_market(path,us,progress=lambda x:None):
    """讀行情。時間欄最花時間，分段轉換並回報進度，結果和一次轉換相同。"""
    progress('整備隊伍，攤開地圖');raw=pd.read_csv(path,encoding='utf-8-sig')
    progress('整備隊伍，檢查地圖格式')
    cols={str(k).strip().lower():k for k in raw.columns}
    tcol=next((cols[k] for k in ('datetime','timestamp','time','date') if k in cols),None)
    if tcol is None:raise ValueError('找不到時間欄位，請提供 Datetime、Timestamp、Time 或 Date。')
    s=raw[tcol].astype(str)
    if 'date' in cols and 'time' in cols:s=raw[cols['date']].astype(str)+' '+raw[cols['time']].astype(str)
    numeric=s.str.fullmatch(r'\d{10}|\d{13}').all()
    if numeric:
        t=pd.to_datetime(s.astype('int64'),unit='s' if len(s.iloc[0])==10 else 'ms',utc=True,errors='coerce').dt.tz_convert('America/New_York' if us else 'Asia/Taipei').dt.tz_localize(None)
    else:
        t=None if us else taipei_times(s)
    if not numeric and t is None:
        progress('讀取八年地形　0%');n=len(s);cut=[round(n*i/12) for i in range(13)] if n>20000 else [0,n];parts=[]
        for i,(a,b) in enumerate(zip(cut,cut[1:])):
            parts.append(pd.to_datetime(s.iloc[a:b],format='mixed',errors='coerce'));progress(f'讀取八年地形　{round(100*(i+1)/(len(cut)-1))}%')
        progress('整備隊伍，標記路線');t=pd.concat(parts)
        try:
            if t.dt.tz is not None:t=t.dt.tz_convert('America/New_York' if us else 'Asia/Taipei').dt.tz_localize(None)
        except AttributeError:
            raise ValueError('CSV 時間格式或時區混用，請統一為交易所當地時間。')
    values={}
    for key in ['open','high','low','close']:
        if key not in cols:raise ValueError('缺少 '+key+' 欄位。')
        values[key]=pd.to_numeric(raw[cols[key]],errors='coerce').values
    values['volume']=pd.to_numeric(raw[cols['volume']],errors='coerce').values if 'volume' in cols else np.nan
    d=pd.DataFrame(values,index=pd.DatetimeIndex(t))
    d=d.loc[~d.index.isna()].dropna(subset=['open','high','low','close'])
    d=d[~d.index.duplicated(keep='first')].sort_index()
    d=d[(d[['open','high','low','close']]>0).all(axis=1)&(d.high>=d[['open','close','low']].max(axis=1))&(d.low<=d[['open','close']].min(axis=1))]
    if len(d)<120:raise ValueError('有效資料不足 120 根，請選擇較完整的行情。')
    if 'currency' in cols:
        currencies=raw[cols['currency']].dropna().astype(str).str.upper().unique()
        if len(currencies)!=1:raise ValueError('這份行情包含不同計價幣別，請使用單一商品的資料。')
        d.attrs['currency']=currencies[0]
    return d,len(raw)-len(d)

SERIAL=0   # 每次重新讀行情就加一，讓 campaign 知道暫存是否還能用
TIMEFRAMES=('15','30','60','90','120','135','240','D','2D','3D','W')

ATRS=(5,7,10,14,21,28,35,42,49,56,63,70,77,84)   # ATR 天數，單位是出征頻率的 K 棒。頁面開放 7 到 84，5 和 10 只留給舊夥伴
def atr_of(o):
    v=o.get('atr',14)
    if v not in ATRS:raise ValueError('ATR 天數無效。')
    return int(v)

BB_DAYS=(10,15,20,25,30,35,40,50,60)   # 布林通道的均線期數，單位是出征頻率的 K 棒
BB_WIDTHS=(1,1.5,2,2.5,3)              # 上下軌離均線幾倍標準差
BB=(20,2.0)
def bb_of(o,role=None):
    """只有 Orbit 用得到，其他角色一律回傳原本的 20 期、2 倍。"""
    if (role or o.get('role'))!='Orbit':return BB
    n,k=o.get('ma',BB[0]),o.get('sd',BB[1])
    if n not in BB_DAYS or k not in BB_WIDTHS:raise ValueError('布林通道設定無效。')
    return int(n),float(k)

MIN_TRAIN=1.0    # 樣本內練功區夏普值至少要有的數字
MAX_DECAY=.5     # 練功到實戰，夏普值最多下滑多少
LIMITS=('train','mddTrain','test','mddTest','decay')      # 玩家可以更改的條件，沒有更改的沿用原本的條件
def set_rules(m,options):
    """通關條件的比較基準。bench 是 0050 長期持有在兩區的成績；沒有提供時，改用這張地圖自己的長期持有。"""
    b=options.get('bench')
    if b:hold=lambda x:dict(name='0050 長期持有',sharpe=float(x['sharpe']),mdd=float(x['mdd']),cagr=float(x['cagr']))
    else:b,hold=dict(train=m['bh_train'],test=m['bh_test']),lambda x:dict(name='同期長期持有',sharpe=x['夏普值'],mdd=x['MDD'],cagr=x['CAGR'])
    m['bench_train'],m['bench']=hold(b['train']),hold(b['test'])
    m['limits']={k:float(v) for k,v in (options.get('limits') or {}).items() if k in LIMITS and np.isfinite(float(v))}
    return m

def prepare(path,options,progress):
    """讀行情、檢查期間。單次出征與參數掃描共用。"""
    global SERIAL
    SERIAL+=1
    W.is_intraday=_ORIGINAL_INTRADAY
    W.base_minutes=_ORIGINAL_BASE_MINUTES
    market=str(options.get('market','0050'))
    us=bool(options.get('us',market.upper()=='SPY'))
    end=pd.Timestamp(options.get('end','2026-12-01')).normalize()
    if not pd.Timestamp('2000-01-01')<=end<=pd.Timestamp('2100-01-01'):raise ValueError('遠征日期無效。')
    start=end-pd.DateOffset(years=8)
    middle=start+pd.DateOffset(years=4)
    W.SESSION_START='09:30' if us else '09:00'
    W.SESSION_END='16:00' if us else '13:30'
    W.CAPITAL=100000 if us else 1000000
    W.LOT=1 if us else 1000
    W.COST_PER_SIDE=.003
    raw,dropped=read_market(path,us,progress)
    currency=raw.attrs.get('currency','USD' if us else 'TWD')
    if options.get('sourceMinutes')==5:
        # Built-in files are user-supplied 5-minute observations. Sparse trading
        # must not change the source interval, and no absent bars are filled.
        if not ((raw.index.minute % 5 == 0) & (raw.index.second == 0)).all():
            raise ValueError('內建資料的時間未對齊 5 分鐘，請重新檢查來源。')
        raw.attrs['sourceMinutes']=5
        W.is_intraday=lambda d: bool(d.attrs.get('sourceMinutes')==5 and ((d.index.hour!=0)|(d.index.minute!=0)).any()) or _ORIGINAL_INTRADAY(d)
        W.base_minutes=lambda d: 5 if d.attrs.get('sourceMinutes')==5 and W.is_intraday(d) else _ORIGINAL_BASE_MINUTES(d)
    day=W.daily_bars(raw)
    active=day.loc[(day.index>=start)&(day.index<end)]
    if len(active)<40:raise ValueError('八年期間內沒有足夠交易日。')
    if active.index[0]>start+pd.Timedelta(days=31) or active.index[-1]<end-pd.Timedelta(days=31):
        raise ValueError('這張地圖尚未涵蓋指定八年的起迄。請換較完整的 CSV，或調整遠征日期。')
    bh=W.buy_hold_curve(active)
    return set_rules(dict(raw=raw,day=day,start=start,middle=middle,end=end,dropped=dropped,currency=currency,dates=day.index.values,
        gap=active.index.to_series().diff().max().days,
        bh_train=W.seg_metrics(bh,active.index.values,np.datetime64(start),np.datetime64(middle)),
        bh_test=W.seg_metrics(bh,active.index.values,np.datetime64(middle),np.datetime64(end))),options)

def tune(atr,bb):
    """指標與暖身長度都用這組天數。"""
    W.ATR_PERIOD=atr;W.ORBIT_PERIOD,W.ORBIT_STD=bb

def bars_for(m,tf,atr=14,bb=BB):
    tune(atr,bb);kept=m.setdefault('kept',{})      # 同一張地圖的 K 棒只合成一次
    if tf not in kept:kept[tf]=W.resample(m['raw'].loc[m['raw'].index<m['end']],tf)
    bars=kept[tf]
    if bars is None:raise ValueError('這份行情無法合成所選週期，請改用較細的原始分 K。')
    if len(bars)<120:raise ValueError('所選週期不足 120 根 K 棒，請補足歷史資料。')
    d=W.indicators(bars)
    # Warm indicators before the mission, but no pre-mission positions or signals.
    if len(d.loc[d.index>=m['start']])<120:raise ValueError('八年範圍內的 K 棒不足。')
    return d

def signals_for(m,d,role):
    sig=W.signals(role,d)
    sig[d.index<m['start']]=0
    return sig

def judge(m,train,test):
    """第 I 關的通關判定，後續關卡也沿用。網頁的 judgeRules（web/progress.js）是同一套規則，要一起改。"""
    a,b,own,reasons=m['bench_train'],m['bench'],m.get('limits') or {},[]
    def sharpe(zone,key,x,need,name):
        v=own.get(key)
        if v is None:
            if not x>=need:reasons.append(f'{zone}夏普值未達 {name}')
        elif not round(x,2)>=v:reasons.append(f'{zone}夏普值未達 {v:.2f}')
    def mdd(zone,key,x,hold):
        v=own.get(key)
        if v is None:
            if not x<hold['mdd']:reasons.append(f"{zone}最大跌幅沒有低於 {hold['name']}")
        elif not round(x,1)<=v:reasons.append(f'{zone}最大跌幅超過 {v:.1f}%')
    sharpe('樣本內練功區','train',train['夏普值'],MIN_TRAIN,f'{MIN_TRAIN:.2f}');mdd('樣本內練功區','mddTrain',train['MDD'],a)
    train_ok=not reasons
    sharpe('樣本外實戰區','test',test['夏普值'],b['sharpe'],b['name']);mdd('樣本外實戰區','mddTest',test['MDD'],b)
    v=own.get('decay');gap=train['夏普值']-test['夏普值']
    if not (gap<=MAX_DECAY if v is None else round(gap,2)<=v):reasons.append(f'夏普值從練功到實戰下滑超過 {MAX_DECAY if v is None else v:.2f}')
    return train_ok,reasons

def trade_profits(d,cash,pos,entries):
    """每筆交易的損益（已扣成本），依進場順序。最後還沒出場的，用最後一根收盤價計算。
    同時只有一筆持倉，所以一筆的損益＝下一次進場前的現金－這一次進場前的現金。"""
    if not len(entries):return np.array([])
    i=np.searchsorted(d.index.values,entries);k=np.maximum(i-1,0)
    before=np.where(i>0,cash[k]+pos[k]*d.open.values[i]*(1-W.COST_PER_SIDE),float(W.CAPITAL))
    return np.diff(np.r_[before,cash[-1]+pos[-1]*d.close.values[-1]])

NO_LOSS=9999.0      # 有獲利、完全沒有虧損的交易時，獲利因子算不出來，用這個數字代表
def profit_factor(profits,entries,a,b):
    """獲利因子＝賺錢交易的總獲利 ÷ 賠錢交易的總虧損。交易算在進場的那一區。"""
    x=profits[(entries>=a)&(entries<b)] if len(profits) else profits
    win,loss=x[x>0].sum(),-x[x<0].sum()
    return None if not len(x) else float(win/loss) if loss>0 else NO_LOSS if win>0 else 0.0

def fight(m,d,sig,role,stop):
    """一組設定的回測與判定。"""
    cash,pos,entries=W.backtest(d,sig,role,stop,1.5 if role=='Breach' else np.nan)
    equity=W.daily_equity(d,cash,pos,m['day'])
    start,middle,end=[np.datetime64(m[k]) for k in ('start','middle','end')]
    train=W.seg_metrics(equity,m['dates'],start,middle,entries)
    test=W.seg_metrics(equity,m['dates'],middle,end,entries)
    profits=trade_profits(d,cash,pos,entries)
    train['獲利因子'],test['獲利因子']=profit_factor(profits,entries,start,middle),profit_factor(profits,entries,middle,end)
    train_ok,reasons=judge(m,train,test)
    return equity,train,test,train_ok,reasons

def clean(x):
    # Unknown or non-finite values remain unavailable, never become a valid score.
    if isinstance(x,dict):return {k:clean(v) for k,v in x.items()}
    if isinstance(x,list):return [clean(v) for v in x]
    if isinstance(x,(np.floating,float)):return float(x) if np.isfinite(x) else None
    if isinstance(x,np.integer):return int(x)
    return x

def scan(path,options,progress=lambda x:None):
    """參數掃描：同一張地圖，逐一回測角色 × 出征頻率 × 警戒距離。"""
    roles=[r for r in W.STRATEGIES if r in options.get('roles',[])]
    stops=sorted({float(x) for x in options.get('stops',[])})
    tfs=[t for t in TIMEFRAMES if t in options.get('tfs',TIMEFRAMES)]
    atrs=sorted({atr_of(dict(atr=x)) for x in options.get('atrs',[14])})
    bbs=sorted({bb_of(dict(ma=n,sd=k),'Orbit') for n in options.get('mas',[BB[0]]) for k in options.get('sds',[BB[1]])})
    if not roles or not tfs or not stops or not atrs or not bbs or len(stops)>11 or not all(1<=x<=6 for x in stops):raise ValueError('掃描設定無效。')
    m=prepare(path,options,progress)
    segs=[np.where((m['dates']>=np.datetime64(a))&(m['dates']<np.datetime64(b)))[0] for a,b in ((m['start'],m['middle']),(m['middle'],m['end']))]
    plan=[(role,bb) for role in roles for bb in (bbs if role=='Orbit' else [BB])]
    total=len(tfs)*len(atrs)*len(plan)*len(stops);done=0;rows=[];skipped=[]
    for tf,atr in ((t,a) for t in tfs for a in atrs):
        ready={}
        for role,bb in plan:
            progress(f'{done} / {total} 組')
            done+=len(stops)
            if tf in skipped:continue
            try:
                if bb not in ready:ready[bb]=bars_for(m,tf,atr,bb)
            except ValueError:
                skipped.append(tf);continue
            d=ready[bb];tune(atr,bb);sig=signals_for(m,d,role)
            for stop in stops:
                equity,train,test,_,reasons=fight(m,d,sig,role,stop)
                row=dict(role=role,tf=tf,stop=stop,atr=atr,**(dict(ma=bb[0],sd=bb[1]) if role=='Orbit' else {}),passed=not reasons,reasons=reasons)
                for name,x,idx in (('train',train,segs[0]),('test',test,segs[1])):
                    e=equity[idx]
                    row[name]=dict(sharpe=x['夏普值'],mdd=x['MDD'],cagr=x['CAGR'],trades=x['交易次數'],pf=x['獲利因子'],gain=(e[-1]/e[0]-1)*100)
                if not reasons:row['line']=[round(float(v)) for idx in segs for v in equity[idx][np.linspace(0,len(idx)-1,40).round().astype(int)]]
                rows.append(row)
    progress('整理掃描結果')
    return json.dumps(clean(dict(options=options,rows=rows,skipped=skipped,currency=m['currency'],hold=dict(train=dict(sharpe=m['bench_train']['sharpe'],mdd=m['bench_train']['mdd']),test=dict(sharpe=m['bench']['sharpe'],mdd=m['bench']['mdd'])),buyHold=dict(sharpe=m['bh_test']['夏普值'],mdd=m['bh_test']['MDD']))),ensure_ascii=False,allow_nan=False)

def run(path,options,progress=lambda x:None):
    if isinstance(options,str):options=json.loads(options)
    if options.get('mode')=='scan':return scan(path,options,progress)
    if options.get('mode')=='campaign':
        import campaign
        return campaign.run(path,options,progress)
    role=options.get('role')
    tf=str(options.get('tf'))
    stop=float(options.get('stop',0))
    if role not in W.STRATEGIES or tf not in TIMEFRAMES or not 1<=stop<=6:raise ValueError('角色、週期或警戒圈設定無效。')
    m=prepare(path,options,progress)
    m0=m;start,middle,end,dates=m['start'],m['middle'],m['end'],m['dates']
    dropped,gap,currency=m['dropped'],m['gap'],m['currency']
    progress('角色依既定規則出征')
    d=bars_for(m,tf,atr_of(options),bb_of(options))
    equity,train,test,train_ok,reasons=fight(m,d,signals_for(m,d,role),role,stop)
    passed=not reasons
    progress('結算戰績')
    segments=[]
    for label,a,b,m,baseline in [('樣本內練功區',start,middle,train,m['bh_train']),('樣本外實戰區',middle,end,test,m['bh_test'])]:
        indices=np.where((dates>=np.datetime64(a))&(dates<np.datetime64(b)))[0]
        e=equity[indices]
        draw=(1-e/np.maximum.accumulate(e))*100
        ret=(e[-1]/e[0]-1)*100
        selected=np.unique(np.r_[np.arange(0,len(e),max(1,len(e)//520)),len(e)-1])
        segments.append(dict(name=label,start=str(a.date()),end=str((b-pd.Timedelta(days=1)).date()),metrics=m,buyHold=baseline,returnPct=ret,peak=float(np.max(e)),low=float(np.min(e)),startGold=float(e[0]),endGold=float(e[-1]),dates=[str(pd.Timestamp(dates[indices[i]]).date()) for i in selected],equity=e[selected].tolist(),drawdown=draw[selected].tolist()))
    all_indices=np.where((dates>=np.datetime64(start))&(dates<np.datetime64(end)))[0]
    summary=pd.DataFrame([dict(區域=s['name'],開始=s['start'],結束=s['end'],夏普值=s['metrics']['夏普值'],最大跌幅=s['metrics']['MDD'],CAGR=s['metrics']['CAGR'],總報酬率=s['returnPct'],進場次數=s['metrics']['交易次數'],獲利因子=s['metrics']['獲利因子']) for s in segments]).to_csv(index=False)
    curve=pd.DataFrame(dict(日期=dates[all_indices],帳戶淨值=equity[all_indices])).to_csv(index=False)
    out=dict(version=2,options=options,period=[str(x.date()) for x in (start,middle,end)],segments=segments,passed=passed,trainPassed=train_ok,reasons=reasons,emotion='happy' if passed else 'sad',dropped=dropped,maxDataGapDays=gap,currency=currency,capital=W.CAPITAL,cost=.003,thresholds=dict(train=MIN_TRAIN,test=m0['bench']['sharpe'],decay=MAX_DECAY),exports=dict(summary=summary,curve=curve))
    return json.dumps(clean(out),ensure_ascii=False,allow_nan=False)

if __name__=='__main__':
    folder=Path(sys.argv[1]);opts=json.loads((folder/'mission-options.json').read_text(encoding='utf8'))
    try:
        text=run(folder/'map.csv',opts,lambda s:print(s,flush=True))
        tmp=folder/'mission.tmp';tmp.write_text(text,encoding='utf8');tmp.replace(folder/'mission.json')
    except Exception as e:
        print('錯誤｜'+str(e),flush=True)
        sys.exit(1)

