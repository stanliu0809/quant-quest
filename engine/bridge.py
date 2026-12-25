"""Adapters for local Python and the browser's Python worker."""
import contextlib,io,json,os,sys,pickle,traceback,builtins
from pathlib import Path
import pandas as pd
import numpy as np
import wfo_tw as W
import level2_wfo as B
import level3_wfo as C
import level4_wfo as D
import level5_wfo as E
import level6_cbot as F

def setup(folder,period):
    global out
    root=Path(folder).resolve()
    out=root/'output'
    out.mkdir(exist_ok=True)
    W.HERE=str(root)
    for m in [W,B,C,D,E,F]:m.OUT=str(out)
    W.BACKTEST_START,W.BACKTEST_END='2016-12-01','2026-12-01'
    if period=='common':
        ranges=[]
        for f in W.list_csv().values():
            d=W.daily_bars(W.load_csv(f))
            if len(d)<2:raise ValueError('資料不足，請檢查日期、欄位與交易時段。')
            ranges.append((d.index[0],d.index[-1]))
        a=max(x[0] for x in ranges).replace(day=1)
        b=min(x[1] for x in ranges).replace(day=1)+pd.DateOffset(months=1)
        if b<a+pd.DateOffset(months=12):raise ValueError('自訂共同期間需至少 12 個月。請改用較長的資料。')
        W.BACKTEST_START,W.BACKTEST_END=str(a.date()),str(b.date())
    def load(path):
        df=pd.read_csv(path,nrows=2)
        cols={k.lower().strip():k for k in df.columns}
        k=next((cols[t] for t in ['datetime','timestamp','time','date'] if t in cols),None)
        if k and len(df) and not ('date' in cols and 'time' in cols) and str(df[k].iloc[0]).isdigit() and len(str(df[k].iloc[0])) in (10,13):
            df=pd.read_csv(path)
            df[k]=pd.to_datetime(df[k],unit='s' if len(str(df[k].iloc[0]))==10 else 'ms',utc=True,errors='coerce').dt.tz_convert('Asia/Taipei').dt.tz_localize(None)
            return original(io.StringIO(df.to_csv(index=False)))
        return original(path)
    W.load_csv=load

original=W.load_csv
def table(path):
    if not path.exists() or path.stat().st_size<6:return []
    return json.loads(pd.read_csv(path,dtype={'代號':str}).to_json(orient='records',force_ascii=False))

def execute(folder,n,period,progress=print):
    setup(folder,period)
    sp=W.make_split()
    log=io.StringIO()
    tag='step1' if n==0 else 'step3' if n==1 else 'level'+str(n)+'_'
    name=['step1_資料檢查','step3_最終策略'][n] if n<2 else tag+'結果'
    with contextlib.redirect_stdout(log):
        try:
            if n==0:
                progress('檢查行情格式與資料涵蓋率')
                for sym,p in W.list_csv().items():
                    try:
                        if len(W.daily_bars(W.load_csv(p)))<2:raise ValueError('有效交易日不足')
                    except Exception as e:raise ValueError(f'{sym} 檔案無法讀取，請檢查日期、時區與 OHLC 欄位。{e}')
                W.step1_check()
            elif n==1:
                keep=[x['代號'] for x in table(out/'step1_資料檢查.csv') if x['納入']=='是']
                if not keep:raise ValueError('這批沒有符合條件的 ETF。請查看資料檢查。')
                for i,sym in enumerate(keep,1):
                    progress(f'掃描 {sym}  ·  {i} / {len(keep)} 檔')
                    res=W.scan_one(sym,W.list_csv()[sym])
                    with (out/f'scan_{sym}.pkl').open('wb') as f:pickle.dump(res,f)
                    del res
                progress('比較訓練與驗證段，判定最終策略')
                W.step3_select()
            elif n==6:
                progress('偵查日 K 行情')
                if not F.load_candidates():raise ValueError('第一關沒有可用候選策略。')
                F.step1()
                progress('比較各種行情的職業配法')
                try:F.step2()
                except AttributeError as e:
                    if '通過第六關' not in str(e) or not table(out/'level6_結果.csv'):raise
                    print('所有配法的交易次數都不足。')
            else:
                progress('測試第'+str(n)+'關選項與相鄰設定')
                [None,None,B.level2_run,C.level3_run,D.level4_run,E.level5_run][n]()
        except SystemExit as e:raise ValueError(str(e))
        finally:
            (out/f'log{n}.txt').write_text(log.getvalue(),encoding='utf8')
    rows=table(out/(name+'.csv'))
    if not rows:raise ValueError('本關沒有可用的回測結果。')
    curves={}
    cp=out/('step3_curves.pkl' if n==1 else f'level{n}_curves.pkl')
    if n and cp.exists():
        with cp.open('rb') as f:data=pickle.load(f)['curves']
        for k,v in data.items():
            idx=np.where((v['dates']>=np.datetime64(sp['訓練起']))&(v['dates']<np.datetime64(sp['確認迄'])))[0]
            if not idx.size:continue
            idx=np.unique(np.r_[idx[::max(1,len(idx)//750)],idx[-1]])
            cols=['eq','bh'] if n==1 else ['L2','L1','bh'] if n==2 else ['cbot','single','bh'] if n==6 else ['now','prev','bh']
            curves[k if n==6 else '/'.join(k)]=dict(dates=[str(d)[:10] for d in v['dates'][idx]],lines=[[round(float(x),2) if np.isfinite(x) else None for x in np.asarray(v[c])[idx]] for c in cols])
    files={f.name:f.read_text(encoding='utf-8-sig') for f in sorted(out.glob(tag+'*.csv'))}
    for f in out.glob('scan_*.pkl'):f.unlink()
    if n and cp.exists():cp.unlink()
    return json.dumps(dict(n=n,rows=rows,curves=curves,downloads=files,split=[str(x.date()) for x in sp.values()],regime=table(out/'level6_step1_行情比例.csv') if n==6 else []),ensure_ascii=False,allow_nan=False)

if __name__=='__main__':
    folder,n,period=sys.argv[1:]
    def notify(msg):print(msg,flush=True)
    try:
        result=execute(folder,int(n),period,notify)
        p=Path(folder)/(n+'.json')
        tmp=p.with_suffix('.tmp')
        tmp.write_text(result,encoding='utf8')
        tmp.replace(p)
    except Exception as e:
        traceback.print_exc()
        print('錯誤｜'+str(e),flush=True)
        sys.exit(1)
