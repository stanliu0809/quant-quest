"""
台股 ETF 走勢前推最佳化（Walk-Forward Optimization, WFO）＋參數掃描
====================================================================

用法：把台股 ETF 的 CSV 放在這個 .py 檔的同一個資料夾，然後執行
    python wfo_tw.py
程式會讓你選要跑哪一步。請一步一步來，每一步跑完把畫面結果貼回來確認：

    步驟 1  檢查資料與走勢前推切分（很快）
    步驟 2  參數掃描：每檔 ETF、每組參數都完整回測一次（最久）
    步驟 3  訓練段挑候選 → 驗證段（樣本外）排序 → 最終確認段判定（✅ / ⚠️ / ❌）
    步驟 4  畫最終策略的資金曲線（需要 matplotlib）

R.E.A.L 規則在程式裡的位置：
    R 穩健性    ：主要回測範圍 2016-12-01 ～ 2026-12-01 切成 50/25/25（設計與優化 / 驗證 / 最終確認）
                  → 設定區「走勢前推切分」、函式 make_split()、step3_select()
    E 執行真實性：K 棒收盤才出訊號，下一根 K 棒開盤才成交，不允許同一根成交
                  → 函式 backtest() 的 ①②③④ 註解
    A 成本      ：每一邊（買或賣）固定扣 0.3%，已包含手續費、交易稅與滑價
                  → 設定區 COST_PER_SIDE
    L 不偷看未來：指標只用當根與之前的資料；突破的高低點不含當根；
                  停損距離用訊號那根的 ATR；選參數只看訓練段與驗證段，
                  最終確認段的數字絕不拿來挑參數
                  → 函式 indicators()、signals()、step3_select()
"""

import glob
import os
import sys
import pickle

import numpy as np
import pandas as pd

# ════════════════════════════════════════════════════════════════
# 設定區（要改參數就改這裡）
# ════════════════════════════════════════════════════════════════

# ── 資金與成本（A）──
CAPITAL = 1_000_000          # 每組參數的起始資金（新台幣）
COST_PER_SIDE = 0.003        # 每一邊成本 0.3%：買進扣 0.3%、賣出再扣 0.3%（手續費＋稅＋滑價都算在裡面）
LOT = 1000                   # 下單單位：1 張 = 1000 股
LONG_ONLY = True             # 只做多（台股 ETF 個人投資）

# ── 交易時段（台股）──
SESSION_START = "09:00"
SESSION_END = "13:30"

# ── 策略主結構（固定不動，不做最佳化）──
ATR_PERIOD = 14
AERO_FAST, AERO_SLOW = 20, 50      # Aero：EMA 20 / 50 交叉
BREACH_LOOKBACK = 20               # Breach：突破前 20 根高點
ORBIT_PERIOD, ORBIT_STD = 20, 2.0  # Orbit：布林通道 20、2 倍標準差

# ── 參數掃描範圍 ──
STRATEGIES = ["Aero", "Breach", "Orbit"]
TIMEFRAMES = ["15", "30", "60", "120", "135", "D", "2D", "3D", "W"]   # 數字 = 分 K；135 分 K = 半日 K
STOPS = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6]                    # ATR(14) 停損倍數
BREACH_REWARDS = [1.5, 2, 3, 4]                                         # Breach 停利 = 停損距離 × 這個倍數

# ── 走勢前推切分（R）：主要回測範圍切成 50% / 25% / 25% ──
BACKTEST_START = "2016-12-01"  # 主要回測範圍起（之前的資料只拿來暖機算指標，不算績效）
BACKTEST_END = "2026-12-01"    # 主要回測範圍迄（不含這一天）
TRAIN_SHARE = 0.50             # 設計與優化（訓練段）
VALID_SHARE = 0.25             # 驗證段
TEST_SHARE = 0.25              # 最終確認段（只看一次，不拿來挑參數）

# ── 選參數的規則（只看訓練段與驗證段）──
MIN_TRADES_TRAIN = 15        # 訓練段至少 15 筆交易
MIN_TRADES_VALID = 5         # 驗證段至少 5 筆交易
CANDIDATE_SHARE = 0.20       # 訓練段穩健夏普值前 20% 的參數，才進驗證段比較
MIN_CANDIDATES = 5           # 但至少保留 5 組
DECAY_PENALTY = 0.5          # 驗證段比訓練段差多少，就從分數扣掉這個倍數
NEIGHBOR_PENALTY = 0.5       # 驗證段：自己比相鄰參數好多少，就從分數扣掉這個倍數（懲罰「孤峰」參數）
SHOW_TOP = 5                 # 每檔每個策略，表格列出驗證分數前 5 名

# ── 最終判定門檻（看最終確認段；這時參數已經決定，不會再改）──
ROBUST_MIN_SHARPE = 0.5      # 最終確認段夏普值至少 0.5
ROBUST_MAX_DECAY = 0.50      # 驗證→最終確認，夏普值下滑不超過 0.5
ROBUST_MIN_IS_SHARPE = 0.30  # 訓練段與驗證段的夏普值都至少 0.3（兩段都接近 0 的，最終確認段變好多半是運氣）
ROBUST_MIN_NEIGHBOR = 0.50   # 相鄰參數在驗證段的夏普值中位數，至少是自己的一半（參數高原，不是孤峰）
OVERFIT_MIN_SHARPE = 0.25    # 最終確認段夏普值低於 0.25 → 過度擬合
OVERFIT_DECAY = 1.00         # 驗證→最終確認，夏普值下滑超過 1.0 → 過度擬合

# ── 納入條件（步驟 1 判斷，步驟 2 預設只掃描納入的）──
MIN_COVERAGE = 0.95          # 主要回測範圍內的交易日，至少要有最完整那檔的 95%（資料斷斷續續的不納入）
MIN_DAILY_VALUE = 10_000_000 # 每日成交值（收盤價 × 成交量）中位數至少 1,000 萬元，太冷門的 ETF 實際滑價會遠大於 0.3%

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "output")


# ════════════════════════════════════════════════════════════════
# 讀資料
# ════════════════════════════════════════════════════════════════
def list_csv():
    files = sorted(glob.glob(os.path.join(HERE, "*.csv")))
    return {os.path.splitext(os.path.basename(f))[0]: f for f in files}


def load_csv(path):
    """讀分 K（或日 K）CSV，回傳 open/high/low/close，時間換成台灣當地時間。"""
    df = pd.read_csv(path, encoding="utf-8-sig")
    cols = {c.lower().strip(): c for c in df.columns}
    tcol = next((cols[k] for k in ("datetime", "timestamp", "time", "date") if k in cols), None)
    if tcol is None:
        raise ValueError("找不到時間欄位（需要 Datetime、Time、Timestamp 或 Date）")
    raw = df[tcol].astype(str)
    if "date" in cols and "time" in cols:
        raw = df[cols["date"]].astype(str) + " " + df[cols["time"]].astype(str)
    t = pd.to_datetime(raw, errors="coerce", format="mixed")
    if t.dt.tz is not None:
        t = t.dt.tz_convert("Asia/Taipei").dt.tz_localize(None)
    out = {}
    for k in ("open", "high", "low", "close"):
        if k not in cols:
            raise ValueError(f"找不到 {k} 欄位")
        out[k] = pd.to_numeric(df[cols[k]], errors="coerce").values
    out["volume"] = pd.to_numeric(df[cols["volume"]], errors="coerce").values if "volume" in cols else np.nan
    d = pd.DataFrame(out, index=t).dropna(subset=["open", "high", "low", "close"])
    d = d[~d.index.isna()]
    d = d[~d.index.duplicated()].sort_index()
    d = d[(d.close > 0) & (d.high >= d.low)]
    return d


def is_intraday(d):
    return d.index.to_series().diff().median() < pd.Timedelta(hours=12)


# ════════════════════════════════════════════════════════════════
# 轉換 K 棒週期
# 分 K：從 09:00 開始切，標在這根 K 棒的開始時間（同一天內）
# 日 / 2 日 / 3 日 / 週 K：標在這根 K 棒的「最後一個交易日」，代表那天收盤才知道這根 K 棒
# ════════════════════════════════════════════════════════════════
AGG = {"open": "first", "high": "max", "low": "min", "close": "last"}


def base_minutes(d):
    """原始資料是幾分 K（日 K 回傳 1440）。"""
    return int(round(d.index.to_series().diff().median().total_seconds() / 60)) if is_intraday(d) else 1440


def daily_bars(d):
    if is_intraday(d):
        d = d.between_time(SESSION_START, SESSION_END, inclusive="left")
        return d.groupby(d.index.normalize()).agg({**AGG, "volume": "sum"}).dropna(subset=["close"])
    x = d.copy()
    x.index = x.index.normalize()
    return x


def resample(d, tf):
    if tf in ("D", "2D", "3D", "W"):
        day = daily_bars(d)
        if tf == "D":
            return day
        if tf in ("2D", "3D"):
            n = int(tf[0])
            key = np.arange(len(day)) // n
            g = day.groupby(key)
            out = g.agg(AGG)
            out.index = g.apply(lambda x: x.index[-1])          # 標在最後一個交易日
            return out.dropna()
        week = day.index.to_period("W-FRI")
        g = day.groupby(week)
        out = g.agg(AGG)
        out.index = g.apply(lambda x: x.index[-1])              # 標在這週最後一個交易日
        return out.dropna()

    if not is_intraday(d):
        return None                                              # 日 K 資料無法轉分 K
    minutes = int(tf)
    if minutes % base_minutes(d) != 0:
        return None                                              # 例如 10 分 K 資料無法正確切出 15 分 K，直接略過
    d = d.between_time(SESSION_START, SESSION_END, inclusive="left")
    h0, m0 = map(int, SESSION_START.split(":"))
    start = d.index.normalize() + pd.Timedelta(hours=h0, minutes=m0)
    since = ((d.index - start).total_seconds() // 60).astype(int)
    bucket = start + pd.to_timedelta((since // minutes) * minutes, unit="m")
    return d.groupby(bucket).agg(AGG).dropna()


# ════════════════════════════════════════════════════════════════
# 指標與訊號（L：只用當根與之前的資料）
# ════════════════════════════════════════════════════════════════
def indicators(d):
    c, h, l = d.close, d.high, d.low
    tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()], axis=1).max(axis=1)
    d = d.copy()
    d["atr"] = tr.rolling(ATR_PERIOD).mean()
    d["ema_f"] = c.ewm(span=AERO_FAST, adjust=False).mean()
    d["ema_s"] = c.ewm(span=AERO_SLOW, adjust=False).mean()
    d["hh"] = h.shift(1).rolling(BREACH_LOOKBACK).max()     # 前 20 根最高價（不含當根）
    d["ll"] = l.shift(1).rolling(BREACH_LOOKBACK).min()     # 前 20 根最低價（不含當根）
    m = c.rolling(ORBIT_PERIOD).mean()
    sd = c.rolling(ORBIT_PERIOD).std(ddof=0)
    d["mid"], d["up"], d["dn"] = m, m + ORBIT_STD * sd, m - ORBIT_STD * sd
    return d


def signals(strategy, d):
    """每根 K 棒收盤後的訊號：+1 做多、-1 出場（或做空）、0 沒有訊號。"""
    if strategy == "Aero":
        f, s = d.ema_f.values, d.ema_s.values
        pf, ps = np.roll(f, 1), np.roll(s, 1)
        up = (pf <= ps) & (f > s)
        dn = (pf >= ps) & (f < s)
        up[0] = dn[0] = False
        return np.where(up, 1, np.where(dn, -1, 0))
    if strategy == "Breach":
        c = d.close.values
        return np.where(c > d.hh.values, 1, np.where(c < d.ll.values, -1, 0))
    if strategy == "Orbit":
        c = d.close.values
        return np.where(c < d.dn.values, 1, np.where(c > d.up.values, -1, 0))
    raise ValueError(strategy)


# ════════════════════════════════════════════════════════════════
# 回測（E：收盤出訊號 → 下一根開盤成交）
# ════════════════════════════════════════════════════════════════
def backtest(d, sig, strategy, stop_mult, reward):
    """
    回傳：
      cash_end, pos_end：每根 K 棒收盤後的現金與持股數
      entries：每筆交易的進場時間（用來算各區段的交易次數）
    """
    o, h, l, c = d.open.values, d.high.values, d.low.values, d.close.values
    atr, mid = d.atr.values, d.mid.values
    times = d.index.values
    n = len(d)
    warm = max(AERO_SLOW, BREACH_LOOKBACK + 1, ORBIT_PERIOD, ATR_PERIOD) + 1

    cash = float(CAPITAL)
    pos = 0
    stop = target = 0.0
    pending = 0
    exit_next = False
    cash_end = np.empty(n)
    pos_end = np.empty(n)
    entries = []

    for i in range(n):
        just_exited_mid = False

        # ① 開盤：上一根收盤決定要出場的（Aero 反向交叉、Orbit 回到中線、Breach 跌破前低）
        if pos > 0 and exit_next:
            cash += pos * o[i] * (1 - COST_PER_SIDE)
            pos = 0
            just_exited_mid = strategy == "Orbit"
        exit_next = False

        # ② 開盤：上一根收盤的進場訊號，用這根的開盤價成交
        if pos == 0 and pending == 1 and not just_exited_mid and i > warm:
            a = atr[i - 1]                                   # 訊號那一根的 ATR
            if a == a and a > 0:                             # a == a 代表不是 NaN
                price = o[i]
                qty = int(cash / (price * (1 + COST_PER_SIDE)) // LOT * LOT)
                if qty > 0:
                    cash -= qty * price * (1 + COST_PER_SIDE)
                    pos = qty
                    dist = stop_mult * a
                    stop = price - dist
                    target = price + dist * reward if strategy == "Breach" else np.inf
                    entries.append(times[i])
        pending = 0

        # ③ 盤中：先檢查停損（保守），再檢查停利
        if pos > 0:
            if o[i] <= stop:                                 # 開盤就跳空跌破停損：用開盤價出場
                cash += pos * o[i] * (1 - COST_PER_SIDE); pos = 0
            elif l[i] <= stop:
                cash += pos * stop * (1 - COST_PER_SIDE); pos = 0
            elif h[i] >= target:
                cash += pos * max(target, o[i]) * (1 - COST_PER_SIDE); pos = 0

        # ④ 收盤：記錄現金與部位，算出下一根要做的事
        cash_end[i] = cash
        pos_end[i] = pos
        if i >= warm:
            s = sig[i]
            if pos == 0:
                pending = 1 if s == 1 else 0
            elif strategy == "Aero" and s == -1:
                exit_next = True
            elif strategy == "Orbit" and c[i] >= mid[i]:
                exit_next = True

    return cash_end, pos_end, np.array(entries, dtype="datetime64[ns]")


def daily_equity(bars, cash_end, pos_end, day):
    """把每根 K 棒的狀態換成每日收盤淨值：當天收盤時的現金 + 持股 × 當天收盤價。"""
    if bars.index[0].hour or bars.index[0].minute:          # 分 K：時間在當天之內
        bar_day = bars.index.normalize().values
    else:
        bar_day = bars.index.values
    k = np.searchsorted(bar_day, day.index.values, side="right") - 1
    ok = k >= 0
    eq = np.full(len(day), float(CAPITAL))
    eq[ok] = cash_end[k[ok]] + pos_end[k[ok]] * day.close.values[ok]
    return eq


# ════════════════════════════════════════════════════════════════
# 績效
# ════════════════════════════════════════════════════════════════
def seg_metrics(eq, dates, start, end, entries=None):
    """eq：每日淨值陣列；回傳 [start, end) 這段的夏普值、CAGR、MDD、交易次數。"""
    m = (dates >= start) & (dates < end)
    e = eq[m]
    if len(e) < 20:
        return dict(夏普值=np.nan, CAGR=np.nan, MDD=np.nan, 交易次數=0)
    r = e[1:] / e[:-1] - 1
    sd = r.std()
    sharpe = r.mean() / sd * np.sqrt(252) if sd > 0 else 0.0
    years = (dates[m][-1] - dates[m][0]) / np.timedelta64(1, "D") / 365.25
    cagr = (e[-1] / e[0]) ** (1 / years) - 1 if years > 0 and e[0] > 0 else np.nan
    mdd = np.max(1 - e / np.maximum.accumulate(e))
    n = 0
    if entries is not None and len(entries):
        n = int(((entries >= start) & (entries < end)).sum())
    return dict(夏普值=sharpe, CAGR=cagr * 100, MDD=mdd * 100, 交易次數=n)


def seg_returns(curve, dates, start, end):
    """[start, end) 這段每天的報酬（含第一天相對前一天的報酬），用來把各窗口接起來。"""
    i0 = np.searchsorted(dates, np.datetime64(start))
    i1 = np.searchsorted(dates, np.datetime64(end))
    e = curve[max(i0 - 1, 0):i1]
    r = e[1:] / e[:-1] - 1
    return r, dates[i1 - len(r):i1]


def buy_hold_curve(day):
    """長期持有：第一天開盤買進（扣 0.3%），之後不動。"""
    return day.close.values / day.open.values[0] * (1 - COST_PER_SIDE) * CAPITAL


# ════════════════════════════════════════════════════════════════
# 走勢前推切分（R）
# ════════════════════════════════════════════════════════════════
def make_split():
    """把主要回測範圍依 50/25/25 切成三段（依月份切）。回傳各段起訖日。"""
    s = pd.Timestamp(BACKTEST_START)
    e = pd.Timestamp(BACKTEST_END)
    months = (e.year - s.year) * 12 + (e.month - s.month)
    tr_end = s + pd.DateOffset(months=int(round(months * TRAIN_SHARE)))
    va_end = tr_end + pd.DateOffset(months=int(round(months * VALID_SHARE)))
    return dict(訓練起=s, 驗證起=tr_end, 確認起=va_end, 確認迄=e)


def split_text(sp):
    d = lambda x: (x - pd.Timedelta(days=1)).date()
    return (f"訓練 {sp['訓練起'].date()} ～ {d(sp['驗證起'])}｜驗證 {sp['驗證起'].date()} ～ {d(sp['確認起'])}"
            f"｜最終確認 {sp['確認起'].date()} ～ {d(sp['確認迄'])}")


def all_params():
    out = []
    for st in STRATEGIES:
        for tf in TIMEFRAMES:
            for sp in STOPS:
                for rw in (BREACH_REWARDS if st == "Breach" else [np.nan]):
                    out.append((st, tf, sp, rw))
    return out


def tf_name(tf):
    return {"D": "日 K", "2D": "2 日 K", "3D": "3 日 K", "W": "週 K"}.get(tf, f"{tf} 分 K")


def param_name(p):
    st, tf, sp, rw = p
    s = f"{st} {tf_name(tf)}，停損 {sp:g} 倍"
    if st == "Breach":
        s += f"，停利 {rw:g}R"
    return s


# ════════════════════════════════════════════════════════════════
# 步驟 1：檢查資料與切分
# ════════════════════════════════════════════════════════════════
def step1_check():
    files = list_csv()
    if not files:
        sys.exit(f"❌ 在 {HERE} 找不到任何 CSV。")
    sp = make_split()
    print(f"找到 {len(files)} 個 CSV。成本：每邊 {COST_PER_SIDE:.1%}（來回 {2 * COST_PER_SIDE:.1%}），只做多={LONG_ONLY}")
    print(f"主要回測範圍：{BACKTEST_START} ～ {BACKTEST_END}，切成 50% / 25% / 25%：")
    print(f"  {split_text(sp)}\n")
    rows = []
    s0, e0 = sp["訓練起"], sp["確認迄"]
    for sym, path in files.items():
        try:
            d = load_csv(path)
        except Exception as e:
            print(f"  ❌ {sym}: 讀取失敗：{e}")
            continue
        day = daily_bars(d)
        inr = day[(day.index >= s0) & (day.index < e0)]
        value = (inr.close * inr.volume).median() if inr.volume.notna().any() else np.nan
        bm = base_minutes(d)
        bad_tf = [tf for tf in TIMEFRAMES if tf.isdigit() and (bm == 1440 or int(tf) % bm != 0)]
        rows.append(dict(代號=sym, 資料類型="日 K" if bm == 1440 else f"{bm} 分 K",
                         起=day.index[0].date(), 迄=day.index[-1].date(), 主要範圍交易日=len(inr),
                         每日成交值中位數_百萬=round(value / 1e6, 1) if value == value else np.nan,
                         無法使用的分K="、".join(bad_tf)))
    t = pd.DataFrame(rows)
    full = t.主要範圍交易日.max()
    t["涵蓋率%"] = (t.主要範圍交易日 / full * 100).round(1)
    why = []
    for r in t.itertuples():
        w = []
        if r.起 > (s0 + pd.Timedelta(days=31)).date() or r.迄 < (e0 - pd.Timedelta(days=31)).date():
            w.append("沒有涵蓋主要回測範圍")
        if r._8 < MIN_COVERAGE * 100:
            w.append(f"資料不完整（涵蓋率 < {MIN_COVERAGE:.0%}）")
        if r.每日成交值中位數_百萬 == r.每日成交值中位數_百萬 and r.每日成交值中位數_百萬 * 1e6 < MIN_DAILY_VALUE:
            w.append(f"成交太冷門（每日成交值 < {MIN_DAILY_VALUE / 1e6:,.0f} 百萬）")
        why.append("、".join(w))
    t["不納入的原因"] = why
    t["納入"] = np.where(t.不納入的原因 == "", "是", "否")
    t = t[["代號", "資料類型", "起", "迄", "主要範圍交易日", "涵蓋率%", "每日成交值中位數_百萬", "無法使用的分K", "納入", "不納入的原因"]]
    with pd.option_context("display.unicode.east_asian_width", True, "display.width", 250, "display.max_rows", 500):
        print(t.to_string(index=False))
    os.makedirs(OUT, exist_ok=True)
    t.to_csv(os.path.join(OUT, "step1_資料檢查.csv"), index=False, encoding="utf-8-sig")
    keep = t[t.納入 == "是"].代號.tolist()
    print(f"\n納入 {len(keep)} 檔：{', '.join(keep)}")
    print(f"\n參數組數：每檔 {len(all_params())} 組（Aero、Orbit 各 {len(TIMEFRAMES) * len(STOPS)} 組，"
          f"Breach {len(TIMEFRAMES) * len(STOPS) * len(BREACH_REWARDS)} 組）")
    print("✅ 步驟 1 完成。請把上面的結果貼回來確認，再進行步驟 2。")


# ════════════════════════════════════════════════════════════════
# 步驟 2：參數掃描（每組參數完整回測一次，存下每日淨值）
# ════════════════════════════════════════════════════════════════
def scan_one(sym, path):
    d = load_csv(path)
    day = daily_bars(d)
    params = all_params()
    eqs = np.full((len(params), len(day)), np.nan)
    entries = {}
    bars_cache = {}
    for j, p in enumerate(params):
        st, tf, sp, rw = p
        if tf not in bars_cache:
            b = resample(d, tf)
            bars_cache[tf] = None if b is None or len(b) < 120 else indicators(b)
        bars = bars_cache[tf]
        if bars is None:
            continue
        key = (st, tf)
        if key not in bars_cache:
            bars_cache[key] = signals(st, bars)
        cash_end, pos_end, ent = backtest(bars, bars_cache[key], st, sp, rw)
        eqs[j] = daily_equity(bars, cash_end, pos_end, day)
        entries[j] = ent
    return dict(sym=sym, day=day, params=params, eq=eqs, entries=entries)


def step2_scan():
    import time
    files = list_csv()
    os.makedirs(OUT, exist_ok=True)
    chk = os.path.join(OUT, "step1_資料檢查.csv")
    if not os.path.exists(chk):
        sys.exit("❌ 請先跑步驟 1。")
    t = pd.read_csv(chk, encoding="utf-8-sig", dtype={"代號": str})
    if "納入" not in t:
        sys.exit("❌ output/step1_資料檢查.csv 是舊版產生的，請用這一版重跑步驟 1。")
    keep = [s for s in t[t.納入 == "是"].代號 if s in files]
    pick = input(f"要掃描哪些代號？直接按 Enter = 步驟 1 納入的 {len(keep)} 檔；或輸入代號，用逗號分開：").strip()
    syms = keep if not pick else [s.strip() for s in pick.split(",") if s.strip() in files]
    if not syms:
        sys.exit("❌ 沒有符合的代號。")
    for k, sym in enumerate(syms, 1):
        t0 = time.time()
        try:
            res = scan_one(sym, files[sym])
        except Exception as e:
            print(f"  ❌ {sym} 失敗：{e}")
            continue
        with open(os.path.join(OUT, f"scan_{sym}.pkl"), "wb") as f:
            pickle.dump(res, f)
        done = int(np.isfinite(res["eq"][:, -1]).sum())
        print(f"  [{k}/{len(syms)}] {sym}：完成 {done} 組參數，用時 {time.time() - t0:.0f} 秒")
    print("✅ 步驟 2 完成。結果存在 output/scan_*.pkl。請把上面的結果貼回來確認，再進行步驟 3。")


# ════════════════════════════════════════════════════════════════
# 步驟 3：走勢前推選參數與最終判定
# ════════════════════════════════════════════════════════════════
def neighbors(p, pset):
    """相鄰參數：週期、停損、停利各差一格（同一個策略）。"""
    st, tf, sp, rw = p
    out = []
    ti, si = TIMEFRAMES.index(tf), STOPS.index(sp)
    for dt in (-1, 1):
        if 0 <= ti + dt < len(TIMEFRAMES):
            out.append((st, TIMEFRAMES[ti + dt], sp, rw))
        if 0 <= si + dt < len(STOPS):
            out.append((st, tf, STOPS[si + dt], rw))
        if st == "Breach":
            ri = BREACH_REWARDS.index(rw)
            if 0 <= ri + dt < len(BREACH_REWARDS):
                out.append((st, tf, sp, BREACH_REWARDS[ri + dt]))
    return [q for q in out if q in pset]


def key_of(p):
    st, tf, sp, rw = p
    return (st, tf, float(sp), None if rw != rw else float(rw))


def step3_select():
    files = sorted(glob.glob(os.path.join(OUT, "scan_*.pkl")))
    if not files:
        sys.exit("❌ 找不到 output/scan_*.pkl，請先跑步驟 2。")
    sp = make_split()
    segs = (("訓練", sp["訓練起"], sp["驗證起"]), ("驗證", sp["驗證起"], sp["確認起"]), ("確認", sp["確認起"], sp["確認迄"]))
    final_rows, cand_rows, all_rows = [], [], []
    curves = {}
    chk = os.path.join(OUT, "step1_資料檢查.csv")
    keep = None
    if os.path.exists(chk):
        t1 = pd.read_csv(chk, encoding="utf-8-sig", dtype={"代號": str})
        if "納入" in t1:
            keep = set(t1[t1.納入 == "是"].代號)

    for path in files:
        with open(path, "rb") as f:
            res = pickle.load(f)
        sym, day, params, eqs, entries = res["sym"], res["day"], res["params"], res["eq"], res["entries"]
        dates = day.index.values
        if keep is not None and sym not in keep:
            print(f"  {sym}：步驟 1 判定不納入，略過")
            continue
        if day.index[0] > sp["訓練起"] + pd.Timedelta(days=31) or day.index[-1] < sp["確認迄"] - pd.Timedelta(days=31):
            print(f"  {sym}：資料沒有涵蓋主要回測範圍，略過")
            continue
        keys = [key_of(p) for p in params]
        bh = buy_hold_curve(day)
        bh_m = {g: seg_metrics(bh, dates, np.datetime64(a), np.datetime64(b)) for g, a, b in segs}

        # 每組參數在三段的績效
        perf = {}
        for j in range(len(params)):
            if not np.isfinite(eqs[j, -1]):
                continue
            for g, a, b in segs:
                perf[(keys[j], g)] = seg_metrics(eqs[j], dates, np.datetime64(a), np.datetime64(b), entries.get(j))

        for st in STRATEGIES:
            idx = [j for j, p in enumerate(params) if p[0] == st and np.isfinite(eqs[j, -1])]
            if not idx:
                continue
            pset = set(keys[j] for j in idx)

            # (1) 訓練段：交易次數夠、夏普值 > 0 → 穩健夏普值（自己與相鄰參數取較低者）
            tr = {keys[j]: perf[(keys[j], "訓練")]["夏普值"] for j in idx
                  if perf[(keys[j], "訓練")]["交易次數"] >= MIN_TRADES_TRAIN and perf[(keys[j], "訓練")]["夏普值"] > 0}
            robust = {}
            for k, s in tr.items():
                nb = [perf[(q, "訓練")]["夏普值"] for q in neighbors(k, pset)]
                nb = [x for x in nb if x == x]
                robust[k] = min(s, np.median(nb)) if nb else s * 0.5
            ranked = sorted(robust, key=robust.get, reverse=True)
            cands = ranked[:max(MIN_CANDIDATES, int(len(ranked) * CANDIDATE_SHARE))]

            # (2) 驗證段（樣本外）：分數 = 驗證夏普值 − 退化懲罰 − 孤峰懲罰
            scored = []
            for k in cands:
                v = perf[(k, "驗證")]
                if v["交易次數"] < MIN_TRADES_VALID or not v["夏普值"] > 0:
                    continue
                t_s = perf[(k, "訓練")]["夏普值"]
                nb = [perf[(q, "驗證")]["夏普值"] for q in neighbors(k, pset)]
                nb = [x for x in nb if x == x]
                nb_med = np.median(nb) if nb else 0.0
                score = (v["夏普值"] - DECAY_PENALTY * max(0.0, t_s - v["夏普值"])
                         - NEIGHBOR_PENALTY * max(0.0, v["夏普值"] - nb_med))
                scored.append((score, k, nb_med))
            scored.sort(key=lambda x: x[0], reverse=True)

            # (3) 最終確認段：參數已經決定，只記錄結果並判定
            for rank, (score, k, nb_med) in enumerate(scored[:SHOW_TOP], 1):
                j = keys.index(k)
                a, v, t = perf[(k, "訓練")], perf[(k, "驗證")], perf[(k, "確認")]
                dec_tv = v["夏普值"] - t["夏普值"]
                dec_tt = a["夏普值"] - t["夏普值"]
                nb_ratio = nb_med / v["夏普值"] if v["夏普值"] > 0 else np.nan
                fails = []
                if not t["夏普值"] >= ROBUST_MIN_SHARPE: fails.append("最終確認夏普值不足")
                if not dec_tv <= ROBUST_MAX_DECAY: fails.append("驗證→確認退化大")
                if not nb_ratio >= ROBUST_MIN_NEIGHBOR: fails.append("相鄰參數表現差（孤峰）")
                if not t["MDD"] <= bh_m["確認"]["MDD"]: fails.append("回撤大於長期持有")
                if not (a["夏普值"] >= ROBUST_MIN_IS_SHARPE and v["夏普值"] >= ROBUST_MIN_IS_SHARPE):
                    fails.append(f"訓練或驗證夏普值低於 {ROBUST_MIN_IS_SHARPE}")
                if not t["夏普值"] >= OVERFIT_MIN_SHARPE or dec_tv > OVERFIT_DECAY:
                    verdict = "❌ 過度擬合"
                elif not fails:
                    verdict = "✅ 穩健"
                else:
                    verdict = "⚠️ 脆弱"
                row = dict(代號=sym, 策略=st, 驗證排名=rank, 參數=param_name(params[j]), 驗證分數=score,
                           訓練夏普值=a["夏普值"], 訓練CAGR=a["CAGR"], 訓練MDD=a["MDD"], 訓練交易=a["交易次數"],
                           驗證夏普值=v["夏普值"], 驗證CAGR=v["CAGR"], 驗證MDD=v["MDD"], 驗證交易=v["交易次數"],
                           確認夏普值=t["夏普值"], 確認CAGR=t["CAGR"], 確認MDD=t["MDD"], 確認交易=t["交易次數"],
                           訓練到驗證退化=a["夏普值"] - v["夏普值"], 驗證到確認退化=dec_tv, 訓練到確認退化=dec_tt,
                           相鄰參數驗證夏普值中位數=nb_med,
                           長期持有確認夏普值=bh_m["確認"]["夏普值"], 長期持有確認CAGR=bh_m["確認"]["CAGR"],
                           長期持有確認MDD=bh_m["確認"]["MDD"], 判定=verdict, 未通過的項目="、".join(fails),
                           確認段夏普值勝過長期持有="是" if t["夏普值"] > bh_m["確認"]["夏普值"] else "否")
                cand_rows.append(row)
                if rank == 1:
                    final_rows.append(row)
                    curves[(sym, st)] = dict(eq=eqs[j], bh=bh, dates=dates, name=param_name(params[j]))
            if not scored:
                final_rows.append(dict(代號=sym, 策略=st, 驗證排名=np.nan, 參數="（沒有參數通過訓練段與驗證段）",
                                       長期持有確認夏普值=bh_m["確認"]["夏普值"], 長期持有確認CAGR=bh_m["確認"]["CAGR"],
                                       長期持有確認MDD=bh_m["確認"]["MDD"], 判定="❌ 過度擬合", 未通過的項目="沒有參數通過"))

            # 全部參數三段績效（給你自己查，不用來挑參數）
            for j in idx:
                r = dict(代號=sym, 策略=st, 參數=param_name(params[j]))
                for g, _, _ in segs:
                    m = perf[(keys[j], g)]
                    r.update({f"{g}夏普值": m["夏普值"], f"{g}CAGR": m["CAGR"], f"{g}MDD": m["MDD"], f"{g}交易": m["交易次數"]})
                all_rows.append(r)

    F = pd.DataFrame(final_rows)
    C = pd.DataFrame(cand_rows)
    A = pd.DataFrame(all_rows)
    if F.empty:
        sys.exit("❌ 沒有任何結果。")
    order = {"✅ 穩健": 0, "⚠️ 脆弱": 1, "❌ 過度擬合": 2}
    F = F.assign(_o=F.判定.map(order), _s=-F.get("驗證分數", pd.Series(0, index=F.index)).fillna(-99)) \
         .sort_values(["_o", "_s"]).drop(columns=["_o", "_s"])
    os.makedirs(OUT, exist_ok=True)
    F.to_csv(os.path.join(OUT, "step3_最終策略.csv"), index=False, encoding="utf-8-sig")
    C.to_csv(os.path.join(OUT, "step3_候選前5名.csv"), index=False, encoding="utf-8-sig")
    A.to_csv(os.path.join(OUT, "step3_全部參數三段績效.csv"), index=False, encoding="utf-8-sig")
    with open(os.path.join(OUT, "step3_curves.pkl"), "wb") as f:
        pickle.dump(dict(split=sp, curves=curves), f)

    pd.set_option("display.unicode.east_asian_width", True)
    pd.set_option("display.width", 250)
    pd.set_option("display.max_colwidth", 40)
    print(f"\n{split_text(sp)}")
    print("判定統計：", F.判定.value_counts().to_dict())
    cols = ["代號", "策略", "判定", "參數", "訓練夏普值", "驗證夏普值", "確認夏普值", "確認CAGR", "確認MDD",
            "長期持有確認夏普值", "長期持有確認MDD", "確認段夏普值勝過長期持有", "未通過的項目"]
    print("\n每檔每個策略的最終選擇（驗證分數第 1 名）：")
    print(F[[c for c in cols if c in F]].round(2).to_string(index=False))
    print("\n名詞：退化 = 前一段夏普值 − 後一段夏普值（正數 = 變差）；孤峰 = 自己好、相鄰參數差。")
    print("完整表格：output/step3_最終策略.csv、step3_候選前5名.csv、step3_全部參數三段績效.csv")
    print("✅ 步驟 3 完成。請把上面的結果貼回來確認，再進行步驟 4。")


# ════════════════════════════════════════════════════════════════
# 步驟 4：資金曲線
# ════════════════════════════════════════════════════════════════
def step4_plot():
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker
    except ImportError:
        sys.exit("❌ 需要 matplotlib，請先執行：pip install matplotlib")
    plt.rcParams["font.sans-serif"] = ["Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Heiti TC", "Arial Unicode MS", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fp = os.path.join(OUT, "step3_最終策略.csv")
    cp = os.path.join(OUT, "step3_curves.pkl")
    if not (os.path.exists(fp) and os.path.exists(cp)):
        sys.exit("❌ 請先跑步驟 3。")
    F = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    with open(cp, "rb") as f:
        data = pickle.load(f)
    sp, curves = data["split"], data["curves"]
    F = F[F.驗證排名 == 1]
    pick = F[F.判定.str.contains("穩健")]
    if pick.empty:
        print("沒有 ✅ 穩健的策略，改畫 ⚠️ 脆弱的策略（最多 10 個）。")
        pick = F[F.判定.str.contains("脆弱")].head(10)
    if pick.empty:
        print("沒有 ✅ 或 ⚠️ 的策略，改畫 ❌ 的前 5 個，方便你看問題出在哪。")
        pick = F.head(5)
    os.makedirs(os.path.join(OUT, "charts"), exist_ok=True)
    s0, e0 = np.datetime64(sp["訓練起"]), np.datetime64(sp["確認迄"])
    for _, row in pick.iterrows():
        c = curves.get((str(row.代號), row.策略))
        if c is None:
            continue
        m = (c["dates"] >= s0) & (c["dates"] < e0)
        days = pd.to_datetime(c["dates"][m])
        eq = c["eq"][m] / c["eq"][m][0] * CAPITAL
        be = c["bh"][m] / c["bh"][m][0] * CAPITAL
        fig, ax = plt.subplots(figsize=(11, 5))
        ax.plot(days, eq / 1e4, label=c["name"], lw=1.6)
        ax.plot(days, be / 1e4, label="長期持有", lw=1.2, color="gray")
        ax.axvspan(sp["驗證起"], sp["確認起"], color="gold", alpha=0.10, label="驗證段")
        ax.axvspan(sp["確認起"], sp["確認迄"], color="green", alpha=0.08, label="最終確認段")
        ax.set_yscale("log")
        fmt = matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.set_minor_formatter(fmt)
        ax.set_title(f"{row.代號} {row.策略}　判定：{row.判定.split()[-1]}　最終確認段 夏普值 {row.確認夏普值:.2f}｜CAGR {row.確認CAGR:.1f}%｜MDD {row.確認MDD:.1f}%")
        ax.set_ylabel("淨值（萬元，對數刻度）")
        ax.legend(loc="upper left")
        ax.grid(alpha=0.3)
        fn = os.path.join(OUT, "charts", f"{row.代號}_{row.策略}.png")
        fig.tight_layout()
        fig.savefig(fn, dpi=120)
        plt.close(fig)
        print(f"  已存：{fn}")
    print("白底是訓練段，黃底是驗證段，綠底是最終確認段。參數只用白底與黃底的資料決定。")
    print("✅ 步驟 4 完成。")


# ════════════════════════════════════════════════════════════════
def main():
    print("台股 ETF 走勢前推最佳化（R.E.A.L）")
    print("  1 = 檢查資料與切分\n  2 = 參數掃描（最久）\n  3 = 走勢前推選參數與最終判定\n  4 = 畫資金曲線")
    s = sys.argv[1] if len(sys.argv) > 1 else input("請輸入步驟（1/2/3/4）：").strip()
    {"1": step1_check, "2": step2_scan, "3": step3_select, "4": step4_plot}.get(s, lambda: print("請輸入 1、2、3 或 4"))()


if __name__ == "__main__":
    main()