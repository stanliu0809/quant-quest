"""
第六關：C-BOT（自動判斷行情、切換策略的機器人），R.E.A.L 走勢前推版
==================================================================

用法：把這個檔案和 wfo_tw.py、level2_wfo.py、台股 ETF 的 CSV 放在同一個資料夾，先跑完第一關（wfo_tw.py 步驟 3），再執行
    python level6_cbot.py
請一步一步來：
    1 = 檢查行情判斷：每檔 ETF 在三段期間各有多少時間是多頭趨勢、空頭趨勢、盤整
    2 = 跑 C-BOT：用訓練段決定「哪種行情用哪個策略」，驗證段檢查，最終確認段判定
    3 = 畫資金曲線（C-BOT vs 最佳單一策略 vs 長期持有，底下標出行情）

C-BOT 怎麼運作：
  1. 每天收盤後，用「日 K」判斷今天屬於哪一種行情（只用當天與之前的資料）：
       多頭趨勢：收盤價在 EMA 200 上方，且 ADX(14) ≥ 20
       空頭趨勢：收盤價在 EMA 200 下方，且 ADX(14) ≥ 20
       盤整    ：ADX(14) < 20
     EMA 200 需要 200 天資料才算得出來，在那之前一律空手。
  2. 候選策略：這檔 ETF 在第一關選出的 Aero、Breach、Orbit 設定（每個策略各一組，不管判定結果），
     再加上「空手」。第一關沒有任何參數通過的策略，就不能用。
  3. 用訓練段決定「三種行情各用哪一個」（最多 4 × 4 × 4 = 64 種配法，選訓練段夏普值最高的）。
  4. 切換規則：今天收盤判斷出的行情，明天才生效。
     行情屬於某個策略時，那個策略才可以進場；行情變了，那個策略的部位下一根開盤出場。
     同一時間最多只有一個策略持有部位。

R.E.A.L：
    R  「哪種行情用哪個策略」只用訓練段決定；驗證段檢查有沒有退步；最終確認段只用來判定
    E  行情用前一天收盤判斷，訊號仍是 K 棒收盤出、下一根開盤成交
    A  一樣是每邊 0.3%（沿用 wfo_tw.py 的 COST_PER_SIDE）
    L  EMA、ADX 都只用當天與之前的日 K；行情的改變一律隔天才生效
"""

import itertools
import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

import wfo_tw as W
import level2_wfo as L2

# ════════════════════════════════════════════════════════════════
# 設定區
# ════════════════════════════════════════════════════════════════
REGIME_EMA = 200          # 判斷多空的日 K 均線
REGIME_ADX = 20           # ADX 門檻：大於等於 = 有趨勢，小於 = 盤整
ADX_PERIOD = 14
REGIMES = ["多頭趨勢", "空頭趨勢", "盤整"]
CASH = "空手"
# 判定時的「相鄰設定」：行情判斷門檻各動一格，看驗證段是否也撐得住（避免孤峰）
NEIGHBOR_SETTINGS = [(150, 20), (250, 20), (200, 18), (200, 22)]
MIN_TRADES_TRAIN = W.MIN_TRADES_TRAIN
MIN_TRADES_VALID = W.MIN_TRADES_VALID

OUT = W.OUT
pd.set_option("display.unicode.east_asian_width", True)
pd.set_option("display.width", 260)
pd.set_option("display.max_colwidth", 50)


# ════════════════════════════════════════════════════════════════
# 行情判斷（日 K）
# ════════════════════════════════════════════════════════════════
def adx_daily(day, n=ADX_PERIOD):
    h, l, c = day.high, day.low, day.close
    up, dn = h.diff(), -l.diff()
    pdm = pd.Series(np.where((up > dn) & (up > 0), up, 0.0), index=day.index)
    mdm = pd.Series(np.where((dn > up) & (dn > 0), dn, 0.0), index=day.index)
    tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()], axis=1).max(axis=1)
    a = 1 / n
    atr = tr.ewm(alpha=a, adjust=False).mean()
    pdi = 100 * pdm.ewm(alpha=a, adjust=False).mean() / atr
    mdi = 100 * mdm.ewm(alpha=a, adjust=False).mean() / atr
    dx = 100 * (pdi - mdi).abs() / (pdi + mdi).replace(0, np.nan)
    out = dx.ewm(alpha=a, adjust=False).mean()
    out.iloc[:2 * n] = np.nan
    return out


def daily_regime(day, ema_len=REGIME_EMA, adx_th=REGIME_ADX):
    """每一天收盤後的行情（字串），資料不夠的日子是 None。"""
    c = day.close
    ema = c.ewm(span=ema_len, adjust=False).mean()
    adx = adx_daily(day)
    ready = (np.arange(len(day)) >= ema_len) & adx.notna().values
    reg = np.where(adx.values < adx_th, "盤整", np.where(c.values > ema.values, "多頭趨勢", "空頭趨勢"))
    reg = np.where(ready, reg, None)
    return pd.Series(reg, index=day.index)


def regime_for_bars(bars, reg_day, tf):
    """每根 K 棒「開盤時」已知的行情：分 K 用前一個交易日收盤的判斷；日 K 以上用上一根 K 棒那天收盤的判斷。"""
    days = reg_day.index.values
    if tf.isdigit():
        ref = bars.index.normalize().values - np.timedelta64(1, "D")      # 前一天（含之前最近的交易日）
    else:
        ref = np.concatenate([[np.datetime64("1900-01-01")], bars.index.values[:-1]])   # 上一根 K 棒那天
    k = np.searchsorted(days, ref, side="right") - 1
    out = np.full(len(bars), None, dtype=object)
    ok = k >= 0
    out[ok] = reg_day.values[k[ok]]
    return out


# ════════════════════════════════════════════════════════════════
# 回測：和第一關相同，多兩個條件 —— 行情對才可以進場、行情變了就出場
# ════════════════════════════════════════════════════════════════
def backtest_regime(d, sig, strategy, stop_mult, reward, active):
    """active[i] = True 代表第 i 根 K 棒「開盤時」這個策略是被選中的。"""
    o, h, l, c = d.open.values, d.high.values, d.low.values, d.close.values
    atr, mid = d.atr.values, d.mid.values
    times = d.index.values
    n = len(d)
    warm = max(W.AERO_SLOW, W.BREACH_LOOKBACK + 1, W.ORBIT_PERIOD, W.ATR_PERIOD) + 1
    cost = W.COST_PER_SIDE
    cash = float(W.CAPITAL)
    pos = 0
    stop = target = 0.0
    pending = 0
    exit_next = False
    cash_end = np.empty(n)
    pos_end = np.empty(n)
    entries = []
    for i in range(n):
        just_exited_mid = False
        if pos > 0 and exit_next:
            cash += pos * o[i] * (1 - cost)
            pos = 0
            just_exited_mid = strategy == "Orbit"
        exit_next = False
        if pos == 0 and pending == 1 and not just_exited_mid and i > warm and active[i]:
            a = atr[i - 1]
            if a == a and a > 0:
                price = o[i]
                qty = int(cash / (price * (1 + cost)) // W.LOT * W.LOT)
                if qty > 0:
                    cash -= qty * price * (1 + cost)
                    pos = qty
                    dist = stop_mult * a
                    stop = price - dist
                    target = price + dist * reward if strategy == "Breach" else np.inf
                    entries.append(times[i])
        pending = 0
        if pos > 0:
            if o[i] <= stop:
                cash += pos * o[i] * (1 - cost); pos = 0
            elif l[i] <= stop:
                cash += pos * stop * (1 - cost); pos = 0
            elif h[i] >= target:
                cash += pos * max(target, o[i]) * (1 - cost); pos = 0
        cash_end[i] = cash
        pos_end[i] = pos
        if pos > 0 and i + 1 < n and not active[i + 1]:
            exit_next = True                                   # 行情換了：下一根開盤出場
        if i >= warm:
            s = sig[i]
            if pos == 0:
                pending = 1 if s == 1 else 0
            elif strategy == "Aero" and s == -1:
                exit_next = True
            elif strategy == "Orbit" and c[i] >= mid[i]:
                exit_next = True
    return cash_end, pos_end, np.array(entries, dtype="datetime64[ns]")


# ════════════════════════════════════════════════════════════════
# 每檔 ETF 的資料與候選策略
# ════════════════════════════════════════════════════════════════
def load_candidates():
    fp = os.path.join(OUT, "step3_最終策略.csv")
    if not os.path.exists(fp):
        sys.exit("❌ 找不到 output/step3_最終策略.csv，請先跑完第一關（wfo_tw.py 步驟 3）。")
    F = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    chk = os.path.join(OUT, "step1_資料檢查.csv")
    if os.path.exists(chk):
        t1 = pd.read_csv(chk, encoding="utf-8-sig", dtype={"代號": str})
        if "納入" in t1:
            F = F[F.代號.isin(t1[t1.納入 == "是"].代號)]
    F = F[~F.參數.str.startswith("（")]
    cands = {}
    for _, r in F.iterrows():
        cands.setdefault(r.代號, {})[r.策略] = L2.parse_param(r.參數)
    return cands


class ETF:
    def __init__(self, sym, path, cands):
        self.sym = sym
        self.d = W.load_csv(path)
        self.day = W.daily_bars(self.d)
        self.dates = self.day.index.values
        self.cands = cands                         # {策略: (策略, 週期, 停損, 停利)}
        self.bars_cache = {}
        self.reg_cache = {}
        self.run_cache = {}

    def bars(self, tf):
        if tf not in self.bars_cache:
            b = W.resample(self.d, tf)
            self.bars_cache[tf] = None if b is None or len(b) < 120 else W.indicators(b)
        return self.bars_cache[tf]

    def regime(self, ema_len=REGIME_EMA, adx_th=REGIME_ADX):
        key = (ema_len, adx_th)
        if key not in self.reg_cache:
            self.reg_cache[key] = daily_regime(self.day, ema_len, adx_th)
        return self.reg_cache[key]

    def component(self, st, regimes, ema_len=REGIME_EMA, adx_th=REGIME_ADX):
        """策略 st 只在 regimes（一組行情）裡啟用時的每日淨值與進場時間。"""
        key = (st, regimes if regimes == "ALL" else tuple(sorted(regimes)), ema_len, adx_th)
        if key in self.run_cache:
            return self.run_cache[key]
        _, tf, stop, reward = self.cands[st]
        b = self.bars(tf)
        if b is None:
            self.run_cache[key] = None
            return None
        if regimes == "ALL":
            active = np.ones(len(b), dtype=bool)               # 全時間啟用 = 第一關的原始策略
        else:
            reg = regime_for_bars(b, self.regime(ema_len, adx_th), tf)
            active = np.isin(reg.astype(str), list(regimes))   # 還沒算出行情的日子不在任何行情裡 → 空手
        sig = W.signals(st, b)
        cash, pos, ent = backtest_regime(b, sig, st, stop, reward, active)
        eq = W.daily_equity(b, cash, pos, self.day)
        self.run_cache[key] = (eq, ent)
        return self.run_cache[key]

    def combine(self, mapping, ema_len=REGIME_EMA, adx_th=REGIME_ADX):
        """mapping = {行情: 策略或空手}。同一個策略負責好幾種行情時，合成一次回測。回傳每日淨值與進場時間。"""
        by_strat = {}
        for rg, st in mapping.items():
            if st != CASH:
                by_strat.setdefault(st, []).append(rg)
        r_total = np.zeros(len(self.day))
        ents = []
        for st, rgs in by_strat.items():
            res = self.component(st, rgs, ema_len, adx_th)
            if res is None:
                return None
            eq, ent = res
            r = np.zeros(len(eq))
            r[1:] = eq[1:] / eq[:-1] - 1
            r_total += r
            ents.append(ent)
        eq = W.CAPITAL * np.cumprod(1 + r_total)
        ent = np.sort(np.concatenate(ents)) if ents else np.array([], dtype="datetime64[ns]")
        return eq, ent

    def single(self, st):
        """策略 st 全時間啟用（= 第一關的原始策略）。"""
        return self.component(st, "ALL")


def seg_list():
    sp = W.make_split()
    return sp, (("訓練", sp["訓練起"], sp["驗證起"]), ("驗證", sp["驗證起"], sp["確認起"]), ("確認", sp["確認起"], sp["確認迄"]))


def metrics(E, res, segs):
    eq, ent = res
    return {g: W.seg_metrics(eq, E.dates, np.datetime64(a), np.datetime64(b), ent) for g, a, b in segs}


# ════════════════════════════════════════════════════════════════
# 步驟 1：行情判斷檢查
# ════════════════════════════════════════════════════════════════
def step1():
    cands = load_candidates()
    files = W.list_csv()
    sp, segs = seg_list()
    rows = []
    for sym in sorted(cands):
        if sym not in files:
            continue
        day = W.daily_bars(W.load_csv(files[sym]))
        reg = daily_regime(day)
        row = dict(代號=sym, 可用策略="、".join(cands[sym]))
        for g, a, b in segs:
            x = reg[(reg.index >= a) & (reg.index < b)]
            n = len(x)
            for rg in REGIMES:
                row[f"{g}{rg}%"] = (x == rg).sum() / n * 100 if n else np.nan
            row[f"{g}未判斷%"] = x.isna().sum() / n * 100 if n else np.nan
        rows.append(row)
    T = pd.DataFrame(rows)
    T.to_csv(os.path.join(OUT, "level6_step1_行情比例.csv"), index=False, encoding="utf-8-sig")
    print(f"第六關 步驟 1：行情判斷（日 K：EMA {REGIME_EMA} 判斷多空，ADX({ADX_PERIOD}) {REGIME_ADX} 判斷有沒有趨勢）")
    print(W.split_text(sp))
    print("未判斷 = 資料還不夠算 EMA 200 的日子（一律空手）\n")
    cols = ["代號", "可用策略"] + [f"{g}{rg}%" for g, _, _ in segs for rg in REGIMES + ["未判斷"]]
    print(T[cols].round(0).to_string(index=False))
    avg = T[[c for c in T.columns if c.endswith("%")]].mean()
    print(f"\n{len(T)} 檔平均：")
    for g, _, _ in segs:
        print(f"  {g}段：" + "、".join(f"{rg} {avg[f'{g}{rg}%']:.0f}%" for rg in REGIMES + ["未判斷"]))
    print("✅ 步驟 1 完成。請把上面的結果貼回來確認，再進行步驟 2。")


# ════════════════════════════════════════════════════════════════
# 步驟 2：C-BOT
# ════════════════════════════════════════════════════════════════
def step2():
    cands = load_candidates()
    files = W.list_csv()
    sp, segs = seg_list()
    rows, maps, curves = [], [], {}
    print(f"第六關 步驟 2：C-BOT　{W.split_text(sp)}\n")
    for sym in sorted(cands):
        if sym not in files:
            continue
        E = ETF(sym, files[sym], cands[sym])
        opts = list(cands[sym]) + [CASH]
        bh_curve = W.buy_hold_curve(E.day)
        bh = W.seg_metrics(bh_curve, E.dates, np.datetime64(sp["確認起"]), np.datetime64(sp["確認迄"]))

        # 最佳單一策略：設計期（訓練＋驗證）夏普值最高的第一關策略
        singles = {}
        for st in cands[sym]:
            res = E.single(st)
            if res is not None:
                m = metrics(E, res, segs)
                dsg = W.seg_metrics(res[0], E.dates, np.datetime64(sp["訓練起"]), np.datetime64(sp["確認起"]))
                singles[st] = (dsg["夏普值"], m, res)
        if not singles:
            continue
        best_st = max(singles, key=lambda s: singles[s][0])
        best_m, best_res = singles[best_st][1], singles[best_st][2]

        # 所有「行情 → 策略」配法，只用訓練段挑
        scored = []
        for combo in itertools.product(opts, repeat=len(REGIMES)):
            mapping = dict(zip(REGIMES, combo))
            if all(v == CASH for v in combo):
                continue
            res = E.combine(mapping)
            if res is None:
                continue
            m = metrics(E, res, segs)
            if m["訓練"]["交易次數"] < MIN_TRADES_TRAIN:
                continue
            scored.append((m["訓練"]["夏普值"], mapping, m, res))
            maps.append(dict(代號=sym, **{rg: mapping[rg] for rg in REGIMES},
                             訓練夏普值=m["訓練"]["夏普值"], 訓練交易=m["訓練"]["交易次數"],
                             驗證夏普值=m["驗證"]["夏普值"], 驗證交易=m["驗證"]["交易次數"]))
        if not scored:
            rows.append(dict(代號=sym, 配法="（沒有配法交易次數足夠）", 判定="❌ 過度擬合", 未通過的項目="沒有可用配法"))
            print(f"  {sym}：沒有配法交易次數足夠")
            continue
        scored.sort(key=lambda x: x[0], reverse=True)
        _, mapping, m, res = scored[0]

        # 判定：和前幾關相同規則；孤峰檢查改成「行情門檻各動一格」
        nb = []
        for ema_len, adx_th in NEIGHBOR_SETTINGS:
            r2 = E.combine(mapping, ema_len, adx_th)
            if r2 is not None:
                nb.append(metrics(E, r2, segs)["驗證"]["夏普值"])
        nb = [x for x in nb if x == x]
        v_s = m["驗證"]["夏普值"]
        nb_ratio = np.median(nb) / v_s if nb and v_s > 0 else np.nan
        verdict, fails = L2.judge(m, bh, nb_ratio)
        if m["驗證"]["交易次數"] < MIN_TRADES_VALID:
            fails.append("驗證段交易太少")
            if verdict == "✅ 穩健":
                verdict = "⚠️ 脆弱"
        all_single = all(mapping[rg] == mapping[REGIMES[0]] for rg in REGIMES[1:])
        text = "、".join(f"{rg}→{mapping[rg]}" for rg in REGIMES)
        a, v, t = m["訓練"], m["驗證"], m["確認"]
        bt = best_m["確認"]
        rows.append(dict(代號=sym, 配法=text,
                         有切換="否（三種行情都用同一個）" if all_single else "是",
                         訓練夏普值=a["夏普值"], 訓練CAGR=a["CAGR"], 訓練MDD=a["MDD"], 訓練交易=a["交易次數"],
                         驗證夏普值=v["夏普值"], 驗證CAGR=v["CAGR"], 驗證MDD=v["MDD"], 驗證交易=v["交易次數"],
                         確認夏普值=t["夏普值"], 確認CAGR=t["CAGR"], 確認MDD=t["MDD"], 確認交易=t["交易次數"],
                         最佳單一策略=W.param_name(cands[sym][best_st]),
                         單一策略確認夏普值=bt["夏普值"], 單一策略確認CAGR=bt["CAGR"], 單一策略確認MDD=bt["MDD"],
                         長期持有確認夏普值=bh["夏普值"], 長期持有確認CAGR=bh["CAGR"], 長期持有確認MDD=bh["MDD"],
                         判定=verdict, 未通過的項目="、".join(fails),
                         通過第六關="是" if verdict == "✅ 穩健" else "否",
                         勝過最佳單一策略="是" if t["夏普值"] > bt["夏普值"] else "否",
                         勝過長期持有="是" if t["夏普值"] > bh["夏普值"] else "否",
                         設定JSON=json.dumps(dict(配法=mapping, 候選={k: list(map(str, v)) for k, v in cands[sym].items()},
                                                 EMA=REGIME_EMA, ADX=REGIME_ADX), ensure_ascii=False)))
        curves[sym] = dict(cbot=res[0], single=best_res[0], bh=bh_curve, dates=E.dates, reg=E.regime().values,
                           name=text, single_name=W.param_name(cands[sym][best_st]))
        print(f"  {sym}：{text} → {verdict}")

    D = pd.DataFrame(rows)
    M = pd.DataFrame(maps)
    os.makedirs(OUT, exist_ok=True)
    D.to_csv(os.path.join(OUT, "level6_結果.csv"), index=False, encoding="utf-8-sig")
    M.to_csv(os.path.join(OUT, "level6_所有配法.csv"), index=False, encoding="utf-8-sig")
    D[D.通過第六關 == "是"].to_csv(os.path.join(OUT, "level6_通過名單.csv"), index=False, encoding="utf-8-sig")
    with open(os.path.join(OUT, "level6_curves.pkl"), "wb") as f:
        pickle.dump(dict(split=sp, curves=curves), f)

    ok = D.dropna(subset=["確認夏普值"]) if "確認夏普值" in D else D.iloc[0:0]
    order = {"✅ 穩健": 0, "⚠️ 脆弱": 1, "❌ 過度擬合": 2}
    ok = ok.assign(_o=ok.判定.map(order)).sort_values(["_o", "確認夏普值"], ascending=[True, False]).drop(columns="_o")
    print("\n第六關結果（配法只用訓練段決定；最終確認段只用來判定）：")
    cols = ["代號", "配法", "訓練夏普值", "驗證夏普值", "確認夏普值", "確認CAGR", "確認MDD",
            "單一策略確認夏普值", "長期持有確認夏普值", "判定", "勝過最佳單一策略", "未通過的項目"]
    print(ok[cols].round(2).to_string(index=False))
    print(f"\n判定統計：{D.判定.value_counts().to_dict()}")
    sw = ok[ok.有切換 == "是"]
    ns = ok[ok.有切換 != "是"]
    print(f"\n訓練段挑出來的配法，有 {len(sw)} 檔真的會切換策略，{len(ns)} 檔三種行情都用同一個（= 沒有切換，只是同一個策略）。")
    print("真的有切換的那幾檔：")
    print(f"  ✅ 穩健：{(sw.判定 == '✅ 穩健').sum()} 檔；"
          f"最終確認段夏普值勝過最佳單一策略：{(sw.勝過最佳單一策略 == '是').sum()} 檔；"
          f"勝過長期持有：{(sw.勝過長期持有 == '是').sum()} 檔")
    print("（「最佳單一策略」= 這檔 ETF 第一關三個策略中，設計期夏普值最高的那一個，不是事後挑的）")
    print("完整表格：output/level6_結果.csv、level6_所有配法.csv、level6_通過名單.csv")
    print("✅ 步驟 2 完成。請把上面的結果貼回來確認，再畫資金曲線（選 3）。")


# ════════════════════════════════════════════════════════════════
# 步驟 3：資金曲線
# ════════════════════════════════════════════════════════════════
def step3():
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker
    except ImportError:
        sys.exit("❌ 需要 matplotlib，請先執行：pip install matplotlib")
    plt.rcParams["font.sans-serif"] = ["Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Heiti TC", "Arial Unicode MS", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fp = os.path.join(OUT, "level6_結果.csv")
    cp = os.path.join(OUT, "level6_curves.pkl")
    if not (os.path.exists(fp) and os.path.exists(cp)):
        sys.exit("❌ 請先跑步驟 2。")
    D = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str}).dropna(subset=["確認夏普值"])
    with open(cp, "rb") as f:
        data = pickle.load(f)
    sp, curves = data["split"], data["curves"]
    pick = D[D.判定 != "❌ 過度擬合"]
    if pick.empty:
        print("沒有 ✅ 或 ⚠️ 的 C-BOT，改畫確認段夏普值最高的 5 檔。")
        pick = D.sort_values("確認夏普值", ascending=False).head(5)
    os.makedirs(os.path.join(OUT, "charts_level6"), exist_ok=True)
    colors = {"多頭趨勢": "#2ca02c", "空頭趨勢": "#d62728", "盤整": "#bbbbbb"}
    s0, e0 = np.datetime64(sp["訓練起"]), np.datetime64(sp["確認迄"])
    for _, row in pick.iterrows():
        c = curves[row.代號]
        m = (c["dates"] >= s0) & (c["dates"] < e0)
        days = pd.to_datetime(c["dates"][m])
        norm = lambda x: x[m] / x[m][0] * W.CAPITAL / 1e4
        fig, (ax, axr) = plt.subplots(2, 1, figsize=(11, 6), sharex=True, gridspec_kw=dict(height_ratios=[6, 0.6]))
        ax.plot(days, norm(c["single"]), label=f"最佳單一策略：{c['single_name']}", lw=1.2, color="tab:blue", alpha=0.6)
        ax.plot(days, norm(c["cbot"]), label=f"C-BOT：{c['name']}", lw=1.6, color="tab:red")
        ax.plot(days, norm(c["bh"]), label="長期持有", lw=1.1, color="gray")
        ax.axvspan(sp["驗證起"], sp["確認起"], color="gold", alpha=0.10, label="驗證段")
        ax.axvspan(sp["確認起"], sp["確認迄"], color="green", alpha=0.08, label="最終確認段")
        ax.set_yscale("log")
        fmt = matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.set_minor_formatter(fmt)
        ax.set_title(f"{row.代號} C-BOT　判定：{row.判定.split()[-1]}　最終確認段 夏普值 {row.確認夏普值:.2f}｜CAGR {row.確認CAGR:.1f}%｜MDD {row.確認MDD:.1f}%")
        ax.set_ylabel("淨值（萬元，對數刻度）")
        ax.legend(loc="upper left", fontsize=8)
        ax.grid(alpha=0.3)
        reg = c["reg"][m]
        for rg, col in colors.items():
            axr.fill_between(days, 0, 1, where=(reg == rg), color=col, step="post", linewidth=0)
        axr.set_yticks([])
        axr.set_ylabel("行情", rotation=0, labelpad=18)
        axr.set_xlabel("下方色條：綠 = 多頭趨勢、紅 = 空頭趨勢、灰 = 盤整、白 = 資料不夠還沒判斷（空手）", fontsize=8)
        fn = os.path.join(OUT, "charts_level6", f"{row.代號}_CBOT.png")
        fig.tight_layout()
        fig.savefig(fn, dpi=120)
        plt.close(fig)
        print(f"  已存：{fn}")
    print("✅ 步驟 3 完成。")


def main():
    print("第六關：C-BOT（R.E.A.L 走勢前推版）")
    print("  1 = 檢查行情判斷\n  2 = 跑 C-BOT\n  3 = 畫資金曲線")
    s = sys.argv[1] if len(sys.argv) > 1 else input("請輸入步驟（1/2/3）：").strip()
    {"1": step1, "2": step2, "3": step3}.get(s, lambda: print("請輸入 1、2 或 3"))()


if __name__ == "__main__":
    main()