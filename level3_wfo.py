"""
第三關：出場工具（R.E.A.L 走勢前推版）
======================================

用法：把這個檔案和 wfo_tw.py、level2_wfo.py、台股 ETF 的 CSV 放在同一個資料夾，先跑完第二關，再執行
    python level3_wfo.py
程式會讓你選：
    1 = 跑第三關（試加出場工具 → 決定要不要採用 → 判定）
    2 = 畫資金曲線（第二關版本 vs 第三關版本 vs 長期持有）

誰可以進第三關：第二關「通過」的策略（讀 output/level2_通過名單.csv）。

第三關做什麼：
    保留第二關的所有設定（策略、週期、停損、停利、進場時段），只試加「一種出場工具」：
      保本         ：賺到 0.5 / 1 / 1.5 / 2R 之後，停損移到進場價
      移動停損     ：停損跟著「進場後最高價 − N 倍 ATR」往上移（N = 3 / 4 / 5 / 6 / 8）
      部分平倉     ：賺到 0.5 / 1 / 1.5 / 2R 先賣一半，剩下的照原本規則
      持有上限     ：最多持有 10 / 20 / 40 / 60 個交易日
      週末前平倉   ：週五最後一根 K 棒開盤前出場（只限分 K）
      取消固定停利 ：只限 Breach
    （R = 進場時的停損距離，例如「賺到 1R」= 獲利等於停損距離）

R.E.A.L：
    R  要不要採用工具，只看訓練段與驗證段；最終確認段只用來判定
    E  保本、移動停損、持有上限、週末前平倉都在 K 棒收盤時決定，下一根才生效；
       部分平倉是「掛好的限價單」，盤中碰到就成交（和停利一樣）；同一根先檢查停損（保守）
    A  一樣是每邊 0.3%（沿用 wfo_tw.py 的 COST_PER_SIDE），部分平倉也扣
    L  只用進場後「已經發生」的價格，不看未來
"""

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

# 每個週期一天有幾根 K 棒（用來把「交易日」換成「K 棒數」）
BARS_PER_DAY = {"15": 18, "30": 9, "60": 5, "120": 3, "135": 2, "D": 1, "2D": 1 / 2, "3D": 1 / 3, "W": 1 / 5}


def tool_families(strategy, tf):
    """回傳 {類別: [(名稱, 參數 dict), ...]}，同一類依順序排列。"""
    F = {
        "保本": [(f"賺到 {r:g}R 停損移到進場價", dict(breakeven_r=r)) for r in (0.5, 1, 1.5, 2)],
        "移動停損": [(f"移動停損 {a:g} 倍 ATR", dict(trail_atr=a)) for a in (3, 4, 5, 6, 8)],
        "部分平倉": [(f"賺到 {r:g}R 先平一半", dict(partial_r=r)) for r in (0.5, 1, 1.5, 2)],
        "持有上限": [(f"最多持有 {n} 個交易日", dict(max_days=n)) for n in (10, 20, 40, 60)],
    }
    if tf.isdigit():
        F["週末前平倉"] = [("週五最後一根前平倉", dict(weekend_exit=True))]
    if strategy == "Breach":
        F["取消固定停利"] = [("取消固定停利", dict(no_target=True))]
    return F


OUT = W.OUT


# ════════════════════════════════════════════════════════════════
# 回測：和第一關的 backtest 相同，再加上出場工具
# ════════════════════════════════════════════════════════════════
def backtest_v3(d, sig, strategy, stop_mult, reward, ok=None, tools=None, tf="60"):
    tools = tools or {}
    o, h, l, c = d.open.values, d.high.values, d.low.values, d.close.values
    atr, mid = d.atr.values, d.mid.values
    times = d.index.values
    n = len(d)
    warm = max(W.AERO_SLOW, W.BREACH_LOOKBACK + 1, W.ORBIT_PERIOD, W.ATR_PERIOD) + 1
    cost = W.COST_PER_SIDE

    be_r = tools.get("breakeven_r")
    trail = tools.get("trail_atr")
    part_r = tools.get("partial_r")
    max_bars = max(1, int(round(tools["max_days"] * BARS_PER_DAY[tf]))) if tools.get("max_days") else None
    no_target = tools.get("no_target", False)

    # 週末前平倉：找出「週五最後一根」K 棒（交易所時刻表事先就知道）
    fri_last = np.zeros(n, dtype=bool)
    if tools.get("weekend_exit") and tf.isdigit():
        day = d.index.normalize()
        last_of_day = np.append(day[1:] != day[:-1], True)
        fri_last = last_of_day & (d.index.day_of_week == 4)

    # 進場限制：第二關的時段濾網；週末前平倉時，週五最後一根也不進場
    allow = np.ones(n, dtype=bool) if ok is None else ok.copy()
    allow &= ~fri_last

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

    def sell(qty, px):
        nonlocal cash, pos
        cash += qty * px * (1 - cost)
        pos -= qty

    for i in range(n):
        just_exited_mid = False

        # ① 開盤：上一根收盤決定要出場的
        if pos > 0 and exit_next:
            sell(pos, o[i])
            just_exited_mid = strategy == "Orbit"
        exit_next = False

        # ② 開盤：進場
        if pos == 0 and pending == 1 and not just_exited_mid and i > warm and allow[i]:
            a = atr[i - 1]
            if a == a and a > 0:
                price = o[i]
                qty = int(cash / (price * (1 + cost)) // W.LOT * W.LOT)
                if qty > 0:
                    cash -= qty * price * (1 + cost)
                    pos = qty
                    entry = price
                    dist = stop_mult * a
                    stop = price - dist
                    target = price + dist * reward if (strategy == "Breach" and not no_target) else np.inf
                    part_px = price + dist * part_r if part_r else np.inf
                    peak = price
                    held = 0
                    entries.append(times[i])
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
                part_px = np.inf                              # 只做一次

        # ④ 收盤：更新保本、移動停損、持有天數（下一根才生效），記錄淨值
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


class Runner3(L2.Runner):
    def run3(self, cfg, tools=None, params=None):
        st, tf, stop, reward = params or (cfg["策略"], cfg["週期"], cfg["停損"], cfg["停利"])
        b = self.bars(tf)
        if b is None:
            return None
        sig = W.signals(st, b)
        ok = L2.entry_mask(b, cfg.get("進場開始"), cfg.get("進場結束")) if tf.isdigit() else None
        cash, pos, ent = backtest_v3(b, sig, st, stop, reward, ok, tools, tf)
        return W.daily_equity(b, cash, pos, self.day), ent


def cfg_from_row(row):
    cfg = json.loads(row.設定JSON)
    if cfg.get("停利") is None:
        cfg["停利"] = np.nan
    return cfg


def cfg_text3(cfg):
    s = L2.config_text(cfg)
    if cfg.get("出場工具"):
        s += f"，{cfg['出場工具']}"
    return s


# ════════════════════════════════════════════════════════════════
# 第三關
# ════════════════════════════════════════════════════════════════
def level3_run():
    fp = os.path.join(OUT, "level2_通過名單.csv")
    if not os.path.exists(fp):
        sys.exit("❌ 找不到 output/level2_通過名單.csv，請先跑完第二關（level2_wfo.py 選 1）。")
    P = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    if P.empty:
        sys.exit("第二關沒有通過的策略，第三關沒有可以測的對象。")
    files = W.list_csv()
    sp = W.make_split()
    segs = (("訓練", sp["訓練起"], sp["驗證起"]), ("驗證", sp["驗證起"], sp["確認起"]), ("確認", sp["確認起"], sp["確認迄"]))
    print(f"第三關：出場工具　{W.split_text(sp)}")
    print(f"第二關通過、可以進第三關的有 {len(P)} 組\n")

    runners, rows, opt_rows, curves = {}, [], [], {}
    for _, r in P.iterrows():
        sym = r.代號
        if sym not in files:
            print(f"  ❌ {sym}：資料夾裡找不到 CSV，略過")
            continue
        if sym not in runners:
            runners[sym] = Runner3(sym, files[sym])
        R = runners[sym]
        cfg = cfg_from_row(r)
        st, tf = cfg["策略"], cfg["週期"]
        bh = W.seg_metrics(W.buy_hold_curve(R.day), R.dates, np.datetime64(sp["確認起"]), np.datetime64(sp["確認迄"]))

        base_res = R.run3(cfg)
        base = R.metrics(base_res, segs)
        cands = []
        for fam, opts in tool_families(st, tf).items():
            ordered = len(opts) > 1
            fam_m = []
            for label, kw in opts:
                res = R.run3(cfg, kw)
                fam_m.append((label, kw, R.metrics(res, segs), res))
            for i, (label, kw, m, res) in enumerate(fam_m):
                adj = [fam_m[j][2] for j in (i - 1, i + 1) if 0 <= j < len(fam_m)]
                ok, why = L2.adopt_ok(m, base, adj, ordered)
                opt_rows.append(dict(代號=sym, 策略=st, 第二關設定=r.第二關設定, 類別=fam, 出場工具=label,
                                     訓練夏普值=m["訓練"]["夏普值"], 訓練CAGR=m["訓練"]["CAGR"], 訓練MDD=m["訓練"]["MDD"],
                                     訓練交易=m["訓練"]["交易次數"],
                                     驗證夏普值=m["驗證"]["夏普值"], 驗證CAGR=m["驗證"]["CAGR"], 驗證MDD=m["驗證"]["MDD"],
                                     驗證交易=m["驗證"]["交易次數"],
                                     基準訓練夏普值=base["訓練"]["夏普值"], 基準驗證夏普值=base["驗證"]["夏普值"],
                                     符合採用條件="是" if ok else "否", 原因=why))
                if ok:
                    cands.append((m["驗證"]["夏普值"], label, kw, m, res))

        if cands:
            cands.sort(key=lambda x: x[0], reverse=True)
            _, label, kw, chosen_m, chosen_res = cands[0]
            note = f"採用「{label}」"
        else:
            label, kw, chosen_m, chosen_res = None, {}, base, base_res
            note = "沒有出場工具符合採用條件，沿用第二關"

        # 判定（和第一、二關相同規則）；孤峰檢查：相鄰參數加上同樣的時段與出場工具
        nb_v = []
        for q in L2.neighbors_of(st, tf, cfg["停損"], cfg["停利"]):
            res = R.run3(cfg, kw, q)
            if res is not None:
                nb_v.append(R.metrics(res, segs)["驗證"]["夏普值"])
        nb_v = [x for x in nb_v if x == x]
        v_s = chosen_m["驗證"]["夏普值"]
        nb_ratio = np.median(nb_v) / v_s if nb_v and v_s > 0 else np.nan
        verdict, fails = L2.judge(chosen_m, bh, nb_ratio)

        new_cfg = dict(cfg, 停利=None if cfg["停利"] != cfg["停利"] else cfg["停利"], 出場工具=label, 出場參數=kw)
        a, v, t = chosen_m["訓練"], chosen_m["驗證"], chosen_m["確認"]
        rows.append(dict(代號=sym, 策略=st, 第二關設定=r.第二關設定, 第三關處理=note, 第三關設定=cfg_text3(new_cfg),
                         訓練夏普值=a["夏普值"], 訓練CAGR=a["CAGR"], 訓練MDD=a["MDD"], 訓練交易=a["交易次數"],
                         驗證夏普值=v["夏普值"], 驗證CAGR=v["CAGR"], 驗證MDD=v["MDD"], 驗證交易=v["交易次數"],
                         確認夏普值=t["夏普值"], 確認CAGR=t["CAGR"], 確認MDD=t["MDD"], 確認交易=t["交易次數"],
                         第二關確認夏普值=base["確認"]["夏普值"], 第二關確認MDD=base["確認"]["MDD"],
                         長期持有確認夏普值=bh["夏普值"], 長期持有確認MDD=bh["MDD"],
                         判定=verdict, 未通過的項目="、".join(fails),
                         通過第三關="是" if verdict == "✅ 穩健" else "否",
                         設定JSON=json.dumps(new_cfg, ensure_ascii=False)))
        curves[(sym, st)] = dict(prev=base_res[0], now=chosen_res[0], bh=W.buy_hold_curve(R.day), dates=R.dates,
                                 prev_name=r.第二關設定, now_name=cfg_text3(new_cfg), changed=bool(label))
        print(f"  {sym} {st}：{note} → {verdict}")

    D = pd.DataFrame(rows)
    O = pd.DataFrame(opt_rows)
    os.makedirs(OUT, exist_ok=True)
    D.to_csv(os.path.join(OUT, "level3_結果.csv"), index=False, encoding="utf-8-sig")
    O.to_csv(os.path.join(OUT, "level3_各出場工具.csv"), index=False, encoding="utf-8-sig")
    D[D.通過第三關 == "是"].to_csv(os.path.join(OUT, "level3_通過名單.csv"), index=False, encoding="utf-8-sig")
    with open(os.path.join(OUT, "level3_curves.pkl"), "wb") as f:
        pickle.dump(dict(split=sp, curves=curves), f)

    pd.set_option("display.unicode.east_asian_width", True)
    pd.set_option("display.width", 260)
    pd.set_option("display.max_colwidth", 60)
    print("\n第三關結果（最終確認段的數字只用來判定，沒有拿來挑工具）：")
    cols = ["代號", "策略", "第三關設定", "訓練夏普值", "驗證夏普值", "確認夏普值", "確認CAGR", "確認MDD",
            "第二關確認夏普值", "長期持有確認夏普值", "判定", "未通過的項目"]
    print(D[cols].round(2).to_string(index=False))
    print(f"\n通過第三關：{(D.通過第三關 == '是').sum()} / {len(D)} 組")
    print(f"共試了 {len(O)} 個出場工具，符合採用條件的有 {(O.符合採用條件 == '是').sum()} 個。")
    print("完整表格：output/level3_結果.csv、level3_各出場工具.csv、level3_通過名單.csv（給第四關用）")
    print("✅ 第三關完成。請把上面的結果貼回來確認，再畫資金曲線（選 2）。")


def level3_plot():
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker
    except ImportError:
        sys.exit("❌ 需要 matplotlib，請先執行：pip install matplotlib")
    plt.rcParams["font.sans-serif"] = ["Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Heiti TC", "Arial Unicode MS", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fp = os.path.join(OUT, "level3_結果.csv")
    cp = os.path.join(OUT, "level3_curves.pkl")
    if not (os.path.exists(fp) and os.path.exists(cp)):
        sys.exit("❌ 請先跑第三關（選 1）。")
    D = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    with open(cp, "rb") as f:
        data = pickle.load(f)
    sp, curves = data["split"], data["curves"]
    os.makedirs(os.path.join(OUT, "charts_level3"), exist_ok=True)
    s0, e0 = np.datetime64(sp["訓練起"]), np.datetime64(sp["確認迄"])
    for _, row in D.iterrows():
        c = curves[(row.代號, row.策略)]
        m = (c["dates"] >= s0) & (c["dates"] < e0)
        days = pd.to_datetime(c["dates"][m])
        norm = lambda x: x[m] / x[m][0] * W.CAPITAL / 1e4
        fig, ax = plt.subplots(figsize=(11, 5))
        if c["changed"]:
            ax.plot(days, norm(c["prev"]), label=f"第二關：{c['prev_name']}", lw=1.2, color="tab:blue", alpha=0.5)
        ax.plot(days, norm(c["now"]), label=f"第三關：{c['now_name']}", lw=1.6, color="tab:red")
        ax.plot(days, norm(c["bh"]), label="長期持有", lw=1.1, color="gray")
        ax.axvspan(sp["驗證起"], sp["確認起"], color="gold", alpha=0.10, label="驗證段")
        ax.axvspan(sp["確認起"], sp["確認迄"], color="green", alpha=0.08, label="最終確認段")
        ax.set_yscale("log")
        fmt = matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.set_minor_formatter(fmt)
        ax.set_title(f"{row.代號} {row.策略}　第三關判定：{row.判定.split()[-1]}　最終確認段 夏普值 {row.確認夏普值:.2f}｜CAGR {row.確認CAGR:.1f}%｜MDD {row.確認MDD:.1f}%")
        ax.set_ylabel("淨值（萬元，對數刻度）")
        ax.legend(loc="upper left", fontsize=9)
        ax.grid(alpha=0.3)
        fn = os.path.join(OUT, "charts_level3", f"{row.代號}_{row.策略}.png")
        fig.tight_layout()
        fig.savefig(fn, dpi=120)
        plt.close(fig)
        print(f"  已存：{fn}")
    print("✅ 資金曲線完成。")


def main():
    print("第三關：出場工具（R.E.A.L 走勢前推版）")
    print("  1 = 跑第三關\n  2 = 畫資金曲線")
    s = sys.argv[1] if len(sys.argv) > 1 else input("請輸入（1/2）：").strip()
    {"1": level3_run, "2": level3_plot}.get(s, lambda: print("請輸入 1 或 2"))()


if __name__ == "__main__":
    main()