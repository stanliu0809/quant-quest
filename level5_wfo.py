"""
第五關：部位大小 ＋ 風控護欄（R.E.A.L 走勢前推版）
================================================

用法：把這個檔案和 wfo_tw.py、level2_wfo.py、level3_wfo.py、level4_wfo.py、台股 ETF 的 CSV 放在同一個資料夾，
先跑完第四關，再執行
    python level5_wfo.py
程式會讓你選：
    1 = 跑第五關
    2 = 畫資金曲線（第四關版本 vs 第五關版本 vs 長期持有）

誰可以進第五關：第四關「通過」的策略（讀 output/level4_通過名單.csv）。

第五關分兩步，每一步各自決定要不要採用（各最多一個）：
  5-1 部位大小：每筆「最多虧損」固定佔資金 1% / 2% / 3% / 5%
        股數 = 資金 × 風險% ÷ 停損距離，再無條件捨去到整張；最多不超過全額（不借錢）
        停損距離大（波動大）就買少一點，停損距離小就買多一點
  5-2 風控護欄（在 5-1 的結果上再試）：
        單日虧損上限：當天淨值比前一天收盤少 1.5% / 2% / 3% / 4%，下一根開盤出場，當天不再進場
        每天最多 1 筆：同一天只能進場一次
        連虧暫停    ：連續虧 2 / 3 / 4 筆後，接下來 5 根 K 棒不進場

R.E.A.L：
    R  要不要採用，只看訓練段與驗證段；最終確認段只用來判定
    E  護欄都在 K 棒收盤時判斷，下一根開盤才執行
    A  一樣是每邊 0.3%（沿用 wfo_tw.py 的 COST_PER_SIDE）
    L  只用已經發生的淨值與交易結果
"""

import json
import os
import pickle
import sys

import numpy as np
import pandas as pd

import wfo_tw as W
import level2_wfo as L2
import level3_wfo as L3
import level4_wfo as L4

# ════════════════════════════════════════════════════════════════
# 設定區
# ════════════════════════════════════════════════════════════════
RISK_PCTS = [1, 2, 3, 5]                 # 5-1：每筆風險佔資金 %
DAILY_LOSS = [1.5, 2, 3, 4]              # 5-2：單日虧損上限 %
STREAK_LOSSES = [2, 3, 4]                # 5-2：連虧幾筆暫停
STREAK_PAUSE_BARS = 5                    # 暫停幾根 K 棒

OUT = W.OUT


def sizing_families():
    return {"部位大小": [(f"每筆風險 {p}% 資金", dict(risk_pct=p)) for p in RISK_PCTS]}


def guard_families(tf):
    F = {
        "單日虧損上限": [(f"單日虧損 {x:g}% 停止當天交易", dict(daily_loss=x)) for x in DAILY_LOSS],
        "連虧暫停": [(f"連虧 {n} 筆暫停 {STREAK_PAUSE_BARS} 根", dict(streak=n)) for n in STREAK_LOSSES],
    }
    if tf.isdigit():
        F["每天最多 1 筆"] = [("每天最多 1 筆", dict(max_per_day=1))]
    return F


# ════════════════════════════════════════════════════════════════
# 回測：第三關的回測（含出場工具），再加上部位大小與風控護欄
# ════════════════════════════════════════════════════════════════
def backtest_v5(d, sig, strategy, stop_mult, reward, ok=None, tools=None, tf="60", risk=None):
    tools = tools or {}
    risk = risk or {}
    o, h, l, c = d.open.values, d.high.values, d.low.values, d.close.values
    atr, mid = d.atr.values, d.mid.values
    times = d.index.values
    days = d.index.normalize().values
    n = len(d)
    warm = max(W.AERO_SLOW, W.BREACH_LOOKBACK + 1, W.ORBIT_PERIOD, W.ATR_PERIOD) + 1
    cost = W.COST_PER_SIDE

    # 第三關的出場工具
    be_r = tools.get("breakeven_r")
    trail = tools.get("trail_atr")
    part_r = tools.get("partial_r")
    max_bars = max(1, int(round(tools["max_days"] * L3.BARS_PER_DAY[tf]))) if tools.get("max_days") else None
    no_target = tools.get("no_target", False)
    fri_last = np.zeros(n, dtype=bool)
    if tools.get("weekend_exit") and tf.isdigit():
        last_of_day = np.append(days[1:] != days[:-1], True)
        fri_last = last_of_day & (d.index.day_of_week == 4)
    allow = np.ones(n, dtype=bool) if ok is None else ok.copy()
    allow &= ~fri_last

    # 第五關
    risk_pct = risk.get("risk_pct")
    daily_loss = risk.get("daily_loss")
    max_per_day = risk.get("max_per_day")
    streak_n = risk.get("streak")

    cash = float(W.CAPITAL)
    pos = 0
    entry = stop = target = dist = 0.0
    part_px = np.inf
    peak = 0.0
    held = 0
    pending = 0
    exit_next = False
    cash_end = np.empty(n)
    pos_end = np.empty(n)
    entries = []

    trade_cost = 0.0          # 這筆交易買進花的錢（含成本），用來算這筆賺或賠
    trade_back = 0.0          # 這筆交易賣出拿回的錢（含部分平倉）
    losses_in_row = 0
    pause_until = -1
    day_start_eq = float(W.CAPITAL)
    stopped_day = None
    entries_today = 0

    def sell(qty, px):
        nonlocal cash, pos, trade_back, losses_in_row, pause_until
        got = qty * px * (1 - cost)
        cash += got
        pos -= qty
        trade_back += got
        if pos == 0:                                   # 這筆交易全部出場：記錄輸贏
            if trade_back < trade_cost:
                losses_in_row += 1
                if streak_n and losses_in_row >= streak_n:
                    pause_until = i + STREAK_PAUSE_BARS
                    losses_in_row = 0
            else:
                losses_in_row = 0

    for i in range(n):
        just_exited_mid = False
        if i == 0 or days[i] != days[i - 1]:           # 新的一天
            day_start_eq = cash_end[i - 1] + pos_end[i - 1] * c[i - 1] if i > 0 else float(W.CAPITAL)
            entries_today = 0

        # ① 開盤：上一根收盤決定要出場的
        if pos > 0 and exit_next:
            sell(pos, o[i])
            just_exited_mid = strategy == "Orbit"
        exit_next = False

        # ② 開盤：進場
        can_enter = (pos == 0 and pending == 1 and not just_exited_mid and i > warm and allow[i]
                     and i > pause_until and stopped_day != days[i]
                     and not (max_per_day and entries_today >= max_per_day))
        if can_enter:
            a = atr[i - 1]
            if a == a and a > 0:
                price = o[i]
                qty_full = int(cash / (price * (1 + cost)) // W.LOT * W.LOT)
                dist_ = stop_mult * a
                if risk_pct:
                    qty_risk = int(cash * risk_pct / 100 / dist_ // W.LOT * W.LOT)
                    qty = min(qty_full, qty_risk)
                else:
                    qty = qty_full
                if qty > 0:
                    spend = qty * price * (1 + cost)
                    cash -= spend
                    pos = qty
                    trade_cost, trade_back = spend, 0.0
                    entry = price
                    dist = dist_
                    stop = price - dist
                    target = price + dist * reward if (strategy == "Breach" and not no_target) else np.inf
                    part_px = price + dist * part_r if part_r else np.inf
                    peak = price
                    held = 0
                    entries.append(times[i])
                    entries_today += 1
        pending = 0

        # ③ 盤中：停損（先）→ 停利 → 部分平倉
        if pos > 0:
            if o[i] <= stop:
                sell(pos, o[i])
            elif l[i] <= stop:
                sell(pos, stop)
            elif h[i] >= target:
                sell(pos, max(target, o[i]))
            elif h[i] >= part_px:
                half = int(pos / 2 // W.LOT * W.LOT)
                if half > 0:
                    sell(half, max(part_px, o[i]))
                part_px = np.inf

        # ④ 收盤：出場工具、單日虧損檢查（下一根才執行）
        if pos > 0:
            held += 1
            peak = max(peak, h[i])
            if be_r and peak >= entry + be_r * dist:
                stop = max(stop, entry)
            if trail and atr[i] == atr[i]:
                stop = max(stop, peak - trail * atr[i])
            if max_bars and held >= max_bars:
                exit_next = True
            if i + 1 < n and fri_last[i + 1]:
                exit_next = True
        if daily_loss and day_start_eq > 0:
            eq_now = cash + pos * c[i]
            if eq_now <= day_start_eq * (1 - daily_loss / 100):
                stopped_day = days[i]                  # 今天不再進場
                if pos > 0:
                    exit_next = True                   # 下一根開盤出場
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


class Runner5(L4.Runner4):
    def run5(self, cfg, risk=None, params=None):
        st, tf, stop, reward = params or (cfg["策略"], cfg["週期"], cfg["停損"], cfg["停利"])
        b = self.bars(tf)
        if b is None:
            return None
        sig = W.signals(st, b).copy()
        rule = cfg.get("行情參數")
        if rule:
            key = (tf, rule["kind"], rule["value"])
            if key not in self.cache:
                self.cache[key] = L4.regime_mask(b, rule)
            mask = self.cache[key]
            if mask is None:
                return None
            sig[(sig == 1) & ~mask] = 0
        ok = L2.entry_mask(b, cfg.get("進場開始"), cfg.get("進場結束")) if tf.isdigit() else None
        cash, pos, ent = backtest_v5(b, sig, st, stop, reward, ok, cfg.get("出場參數") or {}, tf, risk)
        return W.daily_equity(b, cash, pos, self.day), ent


def cfg_text5(cfg):
    s = L4.cfg_text4(cfg)
    for k in ("部位大小", "風控護欄"):
        if cfg.get(k):
            s += f"，{cfg[k]}"
    return s


def try_family_set(R, cfg, base_risk, base_m, families, segs, sym, st, prev_text, step, opt_rows):
    """在 base_risk 之上，逐一試 families 裡的選項；回傳（採用的名稱、新 risk、績效、結果）。"""
    cands = []
    for fam, opts in families.items():
        fam_m = []
        for label, kw in opts:
            risk = dict(base_risk, **kw)
            res = R.run5(cfg, risk)
            fam_m.append((label, risk, R.metrics(res, segs), res))
        ordered = len(fam_m) > 1
        for i, (label, risk, m, res) in enumerate(fam_m):
            adj = [fam_m[j][2] for j in (i - 1, i + 1) if 0 <= j < len(fam_m)]
            ok, why = L2.adopt_ok(m, base_m, adj, ordered)
            opt_rows.append(dict(代號=sym, 策略=st, 步驟=step, 基準設定=prev_text, 類別=fam, 選項=label,
                                 訓練夏普值=m["訓練"]["夏普值"], 訓練CAGR=m["訓練"]["CAGR"], 訓練MDD=m["訓練"]["MDD"],
                                 訓練交易=m["訓練"]["交易次數"],
                                 驗證夏普值=m["驗證"]["夏普值"], 驗證CAGR=m["驗證"]["CAGR"], 驗證MDD=m["驗證"]["MDD"],
                                 驗證交易=m["驗證"]["交易次數"],
                                 基準訓練夏普值=base_m["訓練"]["夏普值"], 基準驗證夏普值=base_m["驗證"]["夏普值"],
                                 符合採用條件="是" if ok else "否", 原因=why))
            if ok:
                cands.append((m["驗證"]["夏普值"], label, risk, m, res))
    if not cands:
        return None, base_risk, None, None
    cands.sort(key=lambda x: x[0], reverse=True)
    _, label, risk, m, res = cands[0]
    return label, risk, m, res


# ════════════════════════════════════════════════════════════════
# 第五關
# ════════════════════════════════════════════════════════════════
def level5_run():
    fp = os.path.join(OUT, "level4_通過名單.csv")
    if not os.path.exists(fp):
        sys.exit("❌ 找不到 output/level4_通過名單.csv，請先跑完第四關（level4_wfo.py 選 1）。")
    P = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    if P.empty:
        sys.exit("第四關沒有通過的策略，第五關沒有可以測的對象。")
    files = W.list_csv()
    sp = W.make_split()
    segs = (("訓練", sp["訓練起"], sp["驗證起"]), ("驗證", sp["驗證起"], sp["確認起"]), ("確認", sp["確認起"], sp["確認迄"]))
    print(f"第五關：部位大小 ＋ 風控護欄　{W.split_text(sp)}")
    print(f"第四關通過、可以進第五關的有 {len(P)} 組\n")

    runners, rows, opt_rows, curves = {}, [], [], {}
    for _, r in P.iterrows():
        sym = r.代號
        if sym not in files:
            print(f"  ❌ {sym}：資料夾裡找不到 CSV，略過")
            continue
        if sym not in runners:
            runners[sym] = Runner5(sym, files[sym])
        R = runners[sym]
        cfg = L3.cfg_from_row(r)
        st, tf = cfg["策略"], cfg["週期"]
        bh = W.seg_metrics(W.buy_hold_curve(R.day), R.dates, np.datetime64(sp["確認起"]), np.datetime64(sp["確認迄"]))

        base_res = R.run5(cfg)
        base_m = R.metrics(base_res, segs)

        # 5-1 部位大小
        size_label, risk, m1, res1 = try_family_set(R, cfg, {}, base_m, sizing_families(), segs, sym, st,
                                                    r.第四關設定, "5-1 部位大小", opt_rows)
        cur_m, cur_res = (m1, res1) if size_label else (base_m, base_res)
        # 5-2 風控護欄（在 5-1 的結果上）
        guard_label, risk, m2, res2 = try_family_set(R, cfg, risk, cur_m, guard_families(tf), segs, sym, st,
                                                     r.第四關設定 + (f"，{size_label}" if size_label else ""),
                                                     "5-2 風控護欄", opt_rows)
        if guard_label:
            cur_m, cur_res = m2, res2

        notes = []
        notes.append(f"部位大小：採用「{size_label}」" if size_label else "部位大小：沿用全額進場")
        notes.append(f"護欄：採用「{guard_label}」" if guard_label else "護欄：沒有採用")
        note = "；".join(notes)

        # 判定（和前幾關相同規則）；孤峰檢查：相鄰參數加上同樣的所有設定
        nb_v = []
        for q in L2.neighbors_of(st, tf, cfg["停損"], cfg["停利"]):
            res = R.run5(cfg, risk, q)
            if res is not None:
                nb_v.append(R.metrics(res, segs)["驗證"]["夏普值"])
        nb_v = [x for x in nb_v if x == x]
        v_s = cur_m["驗證"]["夏普值"]
        nb_ratio = np.median(nb_v) / v_s if nb_v and v_s > 0 else np.nan
        verdict, fails = L2.judge(cur_m, bh, nb_ratio)

        new_cfg = dict(cfg, 停利=None if cfg["停利"] != cfg["停利"] else cfg["停利"],
                       部位大小=size_label, 風控護欄=guard_label, 風控參數=risk)
        a, v, t = cur_m["訓練"], cur_m["驗證"], cur_m["確認"]
        rows.append(dict(代號=sym, 策略=st, 第四關設定=r.第四關設定, 第五關處理=note, 第五關設定=cfg_text5(new_cfg),
                         訓練夏普值=a["夏普值"], 訓練CAGR=a["CAGR"], 訓練MDD=a["MDD"], 訓練交易=a["交易次數"],
                         驗證夏普值=v["夏普值"], 驗證CAGR=v["CAGR"], 驗證MDD=v["MDD"], 驗證交易=v["交易次數"],
                         確認夏普值=t["夏普值"], 確認CAGR=t["CAGR"], 確認MDD=t["MDD"], 確認交易=t["交易次數"],
                         第四關確認夏普值=base_m["確認"]["夏普值"], 第四關確認CAGR=base_m["確認"]["CAGR"],
                         第四關確認MDD=base_m["確認"]["MDD"],
                         長期持有確認夏普值=bh["夏普值"], 長期持有確認CAGR=bh["CAGR"], 長期持有確認MDD=bh["MDD"],
                         判定=verdict, 未通過的項目="、".join(fails),
                         通過第五關="是" if verdict == "✅ 穩健" else "否",
                         確認段夏普值勝過長期持有="是" if t["夏普值"] > bh["夏普值"] else "否",
                         設定JSON=json.dumps(new_cfg, ensure_ascii=False)))
        curves[(sym, st)] = dict(prev=base_res[0], now=cur_res[0], bh=W.buy_hold_curve(R.day), dates=R.dates,
                                 prev_name=r.第四關設定, now_name=cfg_text5(new_cfg),
                                 changed=bool(size_label or guard_label))
        print(f"  {sym} {st}：{note} → {verdict}")

    D = pd.DataFrame(rows)
    O = pd.DataFrame(opt_rows)
    os.makedirs(OUT, exist_ok=True)
    D.to_csv(os.path.join(OUT, "level5_結果.csv"), index=False, encoding="utf-8-sig")
    O.to_csv(os.path.join(OUT, "level5_各選項.csv"), index=False, encoding="utf-8-sig")
    D[D.通過第五關 == "是"].to_csv(os.path.join(OUT, "level5_通過名單.csv"), index=False, encoding="utf-8-sig")
    with open(os.path.join(OUT, "level5_curves.pkl"), "wb") as f:
        pickle.dump(dict(split=sp, curves=curves), f)

    pd.set_option("display.unicode.east_asian_width", True)
    pd.set_option("display.width", 300)
    pd.set_option("display.max_colwidth", 80)
    print("\n第五關結果（最終確認段的數字只用來判定，沒有拿來挑設定）：")
    cols = ["代號", "策略", "第五關設定", "訓練夏普值", "驗證夏普值", "確認夏普值", "確認CAGR", "確認MDD",
            "第四關確認夏普值", "長期持有確認夏普值", "長期持有確認MDD", "判定", "未通過的項目"]
    print(D[cols].round(2).to_string(index=False))
    print(f"\n通過第五關：{(D.通過第五關 == '是').sum()} / {len(D)} 組")
    for step in ("5-1 部位大小", "5-2 風控護欄"):
        x = O[O.步驟 == step]
        print(f"{step}：試了 {len(x)} 個選項，符合採用條件的有 {(x.符合採用條件 == '是').sum()} 個。")
    print("完整表格：output/level5_結果.csv、level5_各選項.csv、level5_通過名單.csv")
    print("✅ 第五關完成。請把上面的結果貼回來確認，再畫資金曲線（選 2）。")


def level5_plot():
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker
    except ImportError:
        sys.exit("❌ 需要 matplotlib，請先執行：pip install matplotlib")
    plt.rcParams["font.sans-serif"] = ["Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Heiti TC", "Arial Unicode MS", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fp = os.path.join(OUT, "level5_結果.csv")
    cp = os.path.join(OUT, "level5_curves.pkl")
    if not (os.path.exists(fp) and os.path.exists(cp)):
        sys.exit("❌ 請先跑第五關（選 1）。")
    D = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    with open(cp, "rb") as f:
        data = pickle.load(f)
    sp, curves = data["split"], data["curves"]
    os.makedirs(os.path.join(OUT, "charts_level5"), exist_ok=True)
    s0, e0 = np.datetime64(sp["訓練起"]), np.datetime64(sp["確認迄"])
    for _, row in D.iterrows():
        c = curves[(row.代號, row.策略)]
        m = (c["dates"] >= s0) & (c["dates"] < e0)
        days = pd.to_datetime(c["dates"][m])
        norm = lambda x: x[m] / x[m][0] * W.CAPITAL / 1e4
        fig, ax = plt.subplots(figsize=(11, 5))
        if c["changed"]:
            ax.plot(days, norm(c["prev"]), label=f"第四關：{c['prev_name']}", lw=1.2, color="tab:blue", alpha=0.5)
        ax.plot(days, norm(c["now"]), label=f"第五關：{c['now_name']}", lw=1.6, color="tab:red")
        ax.plot(days, norm(c["bh"]), label="長期持有", lw=1.1, color="gray")
        ax.axvspan(sp["驗證起"], sp["確認起"], color="gold", alpha=0.10, label="驗證段")
        ax.axvspan(sp["確認起"], sp["確認迄"], color="green", alpha=0.08, label="最終確認段")
        ax.set_yscale("log")
        fmt = matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.set_minor_formatter(fmt)
        ax.set_title(f"{row.代號} {row.策略}　第五關判定：{row.判定.split()[-1]}　最終確認段 夏普值 {row.確認夏普值:.2f}｜CAGR {row.確認CAGR:.1f}%｜MDD {row.確認MDD:.1f}%")
        ax.set_ylabel("淨值（萬元，對數刻度）")
        ax.legend(loc="upper left", fontsize=8)
        ax.grid(alpha=0.3)
        fn = os.path.join(OUT, "charts_level5", f"{row.代號}_{row.策略}.png")
        fig.tight_layout()
        fig.savefig(fn, dpi=120)
        plt.close(fig)
        print(f"  已存：{fn}")
    print("✅ 資金曲線完成。")


def main():
    print("第五關：部位大小 ＋ 風控護欄（R.E.A.L 走勢前推版）")
    print("  1 = 跑第五關\n  2 = 畫資金曲線")
    s = sys.argv[1] if len(sys.argv) > 1 else input("請輸入（1/2）：").strip()
    {"1": level5_run, "2": level5_plot}.get(s, lambda: print("請輸入 1 或 2"))()


if __name__ == "__main__":
    main()
