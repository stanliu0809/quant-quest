"""
第四關：行情濾網（R.E.A.L 走勢前推版）
======================================

用法：把這個檔案和 wfo_tw.py、level2_wfo.py、level3_wfo.py、台股 ETF 的 CSV 放在同一個資料夾，先跑完第三關，再執行
    python level4_wfo.py
程式會讓你選：
    1 = 跑第四關（試加行情濾網 → 決定要不要採用 → 判定）
    2 = 畫資金曲線（第三關版本 vs 第四關版本 vs 長期持有）

誰可以進第四關：第三關「通過」的策略（讀 output/level3_通過名單.csv）。

第四關做什麼：
    保留第三關的所有設定（策略、週期、停損、停利、進場時段、出場工具），只試加「一種行情濾網」，
    行情不對就不進場（已經持有的部位照原本規則出場）：
      ADX          ：ADX(14) 大於 15 / 18 / 20 / 22 / 25 / 28 / 30 才進場（確認有趨勢）
      價格在均線上 ：收盤價在 EMA 100 / 200 / 400 / 1000 上方才進場（確認多頭環境）
      均線往上     ：EMA 100 / 200 / 400 比 20 根 K 棒前高才進場（確認長期趨勢向上）
    均線長度是「這個策略週期的 K 棒數」，例如 60 分 K 的 EMA 200 ≈ 40 個交易日。
    資料不夠算出均線的週期（例如週 K 的 EMA 1000），那個選項會自動略過。

R.E.A.L：
    R  要不要採用濾網，只看訓練段與驗證段；最終確認段只用來判定
    E  濾網看的是「出訊號那一根」收盤時的 ADX、均線，下一根開盤才成交
    A  一樣是每邊 0.3%（沿用 wfo_tw.py 的 COST_PER_SIDE）
    L  ADX、EMA 都只用當根與之前的資料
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

# ════════════════════════════════════════════════════════════════
# 設定區
# ════════════════════════════════════════════════════════════════
ADX_PERIOD = 14
ADX_LEVELS = [15, 18, 20, 22, 25, 28, 30]
PRICE_EMAS = [100, 200, 400, 1000]
SLOPE_EMAS = [100, 200, 400]
SLOPE_LOOKBACK = 20            # 「均線往上」= EMA 比 20 根 K 棒前高
MIN_BARS_AFTER_WARMUP = 250    # 均線要算得出來，且之後至少還有 250 根 K 棒，否則略過這個選項

OUT = W.OUT


def regime_families():
    return {
        "ADX": [(f"ADX 大於 {x} 才進場", dict(kind="adx", value=x)) for x in ADX_LEVELS],
        "價格在均線上": [(f"價格在 EMA {e} 上方才進場", dict(kind="above", value=e)) for e in PRICE_EMAS],
        "均線往上": [(f"EMA {e} 往上才進場", dict(kind="slope", value=e)) for e in SLOPE_EMAS],
    }


# ════════════════════════════════════════════════════════════════
# 指標（只用當根與之前的資料）
# ════════════════════════════════════════════════════════════════
def adx(bars, n=ADX_PERIOD):
    """Wilder 的 ADX。"""
    h, l, c = bars.high, bars.low, bars.close
    up = h.diff()
    dn = -l.diff()
    plus_dm = np.where((up > dn) & (up > 0), up, 0.0)
    minus_dm = np.where((dn > up) & (dn > 0), dn, 0.0)
    tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()], axis=1).max(axis=1)
    alpha = 1 / n
    atr_w = tr.ewm(alpha=alpha, adjust=False).mean()
    pdi = 100 * pd.Series(plus_dm, index=bars.index).ewm(alpha=alpha, adjust=False).mean() / atr_w
    mdi = 100 * pd.Series(minus_dm, index=bars.index).ewm(alpha=alpha, adjust=False).mean() / atr_w
    dx = 100 * (pdi - mdi).abs() / (pdi + mdi).replace(0, np.nan)
    out = dx.ewm(alpha=alpha, adjust=False).mean()
    out.iloc[:2 * n] = np.nan                       # 前面幾根還不穩定，不使用
    return out.values


def regime_mask(bars, rule):
    """回傳每根 K 棒「收盤時」行情是否符合；None 代表資料不夠，這個選項不能用。"""
    k, v = rule["kind"], rule["value"]
    c = bars.close
    if k == "adx":
        a = adx(bars)
        return np.nan_to_num(a, nan=0.0) > v
    if len(bars) < v + MIN_BARS_AFTER_WARMUP:
        return None
    e = c.ewm(span=v, adjust=False).mean()
    ready = np.arange(len(bars)) >= v                # EMA 至少要有 v 根資料才算數
    if k == "above":
        return (c.values > e.values) & ready
    if k == "slope":
        return (e.values > e.shift(SLOPE_LOOKBACK).values) & ready & (np.arange(len(bars)) >= v + SLOPE_LOOKBACK)
    raise ValueError(k)


class Runner4(L3.Runner3):
    def run4(self, cfg, rule=None, params=None):
        st, tf, stop, reward = params or (cfg["策略"], cfg["週期"], cfg["停損"], cfg["停利"])
        b = self.bars(tf)
        if b is None:
            return None
        sig = W.signals(st, b).copy()
        if rule:
            key = (tf, rule["kind"], rule["value"])
            if key not in self.cache:
                self.cache[key] = regime_mask(b, rule)
            mask = self.cache[key]
            if mask is None:
                return None
            sig[(sig == 1) & ~mask] = 0               # 行情不符合：拿掉進場訊號（出場訊號 -1 不動）
        ok = L2.entry_mask(b, cfg.get("進場開始"), cfg.get("進場結束")) if tf.isdigit() else None
        cash, pos, ent = L3.backtest_v3(b, sig, st, stop, reward, ok, cfg.get("出場參數") or {}, tf)
        return W.daily_equity(b, cash, pos, self.day), ent


def cfg_text4(cfg):
    s = L3.cfg_text3(cfg)
    if cfg.get("行情濾網"):
        s += f"，{cfg['行情濾網']}"
    return s


# ════════════════════════════════════════════════════════════════
# 第四關
# ════════════════════════════════════════════════════════════════
def level4_run():
    fp = os.path.join(OUT, "level3_通過名單.csv")
    if not os.path.exists(fp):
        sys.exit("❌ 找不到 output/level3_通過名單.csv，請先跑完第三關（level3_wfo.py 選 1）。")
    P = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    if P.empty:
        sys.exit("第三關沒有通過的策略，第四關沒有可以測的對象。")
    files = W.list_csv()
    sp = W.make_split()
    segs = (("訓練", sp["訓練起"], sp["驗證起"]), ("驗證", sp["驗證起"], sp["確認起"]), ("確認", sp["確認起"], sp["確認迄"]))
    print(f"第四關：行情濾網　{W.split_text(sp)}")
    print(f"第三關通過、可以進第四關的有 {len(P)} 組\n")

    runners, rows, opt_rows, curves = {}, [], [], {}
    for _, r in P.iterrows():
        sym = r.代號
        if sym not in files:
            print(f"  ❌ {sym}：資料夾裡找不到 CSV，略過")
            continue
        if sym not in runners:
            runners[sym] = Runner4(sym, files[sym])
        R = runners[sym]
        cfg = L3.cfg_from_row(r)
        st, tf = cfg["策略"], cfg["週期"]
        bh = W.seg_metrics(W.buy_hold_curve(R.day), R.dates, np.datetime64(sp["確認起"]), np.datetime64(sp["確認迄"]))

        base_res = R.run4(cfg)
        base = R.metrics(base_res, segs)
        cands = []
        for fam, opts in regime_families().items():
            fam_m = []
            for label, rule in opts:
                res = R.run4(cfg, rule)
                if res is None:
                    continue                                  # 資料不夠算這條均線
                fam_m.append((label, rule, R.metrics(res, segs), res))
            ordered = len(fam_m) > 1
            for i, (label, rule, m, res) in enumerate(fam_m):
                adj = [fam_m[j][2] for j in (i - 1, i + 1) if 0 <= j < len(fam_m)]
                ok, why = L2.adopt_ok(m, base, adj, ordered)
                opt_rows.append(dict(代號=sym, 策略=st, 第三關設定=r.第三關設定, 類別=fam, 行情濾網=label,
                                     訓練夏普值=m["訓練"]["夏普值"], 訓練CAGR=m["訓練"]["CAGR"], 訓練MDD=m["訓練"]["MDD"],
                                     訓練交易=m["訓練"]["交易次數"],
                                     驗證夏普值=m["驗證"]["夏普值"], 驗證CAGR=m["驗證"]["CAGR"], 驗證MDD=m["驗證"]["MDD"],
                                     驗證交易=m["驗證"]["交易次數"],
                                     基準訓練夏普值=base["訓練"]["夏普值"], 基準驗證夏普值=base["驗證"]["夏普值"],
                                     符合採用條件="是" if ok else "否", 原因=why))
                if ok:
                    cands.append((m["驗證"]["夏普值"], label, rule, m, res))

        if cands:
            cands.sort(key=lambda x: x[0], reverse=True)
            _, label, rule, chosen_m, chosen_res = cands[0]
            note = f"採用「{label}」"
        else:
            label, rule, chosen_m, chosen_res = None, None, base, base_res
            note = "沒有行情濾網符合採用條件，沿用第三關"

        # 判定（和前三關相同規則）；孤峰檢查：相鄰參數加上同樣的時段、出場工具與行情濾網
        nb_v = []
        for q in L2.neighbors_of(st, tf, cfg["停損"], cfg["停利"]):
            res = R.run4(cfg, rule, q)
            if res is not None:
                nb_v.append(R.metrics(res, segs)["驗證"]["夏普值"])
        nb_v = [x for x in nb_v if x == x]
        v_s = chosen_m["驗證"]["夏普值"]
        nb_ratio = np.median(nb_v) / v_s if nb_v and v_s > 0 else np.nan
        verdict, fails = L2.judge(chosen_m, bh, nb_ratio)

        new_cfg = dict(cfg, 停利=None if cfg["停利"] != cfg["停利"] else cfg["停利"], 行情濾網=label, 行情參數=rule)
        a, v, t = chosen_m["訓練"], chosen_m["驗證"], chosen_m["確認"]
        rows.append(dict(代號=sym, 策略=st, 第三關設定=r.第三關設定, 第四關處理=note, 第四關設定=cfg_text4(new_cfg),
                         訓練夏普值=a["夏普值"], 訓練CAGR=a["CAGR"], 訓練MDD=a["MDD"], 訓練交易=a["交易次數"],
                         驗證夏普值=v["夏普值"], 驗證CAGR=v["CAGR"], 驗證MDD=v["MDD"], 驗證交易=v["交易次數"],
                         確認夏普值=t["夏普值"], 確認CAGR=t["CAGR"], 確認MDD=t["MDD"], 確認交易=t["交易次數"],
                         第三關確認夏普值=base["確認"]["夏普值"], 第三關確認MDD=base["確認"]["MDD"],
                         長期持有確認夏普值=bh["夏普值"], 長期持有確認MDD=bh["MDD"],
                         判定=verdict, 未通過的項目="、".join(fails),
                         通過第四關="是" if verdict == "✅ 穩健" else "否",
                         設定JSON=json.dumps(new_cfg, ensure_ascii=False)))
        curves[(sym, st)] = dict(prev=base_res[0], now=chosen_res[0], bh=W.buy_hold_curve(R.day), dates=R.dates,
                                 prev_name=r.第三關設定, now_name=cfg_text4(new_cfg), changed=bool(label))
        print(f"  {sym} {st}：{note} → {verdict}")

    D = pd.DataFrame(rows)
    O = pd.DataFrame(opt_rows)
    os.makedirs(OUT, exist_ok=True)
    D.to_csv(os.path.join(OUT, "level4_結果.csv"), index=False, encoding="utf-8-sig")
    O.to_csv(os.path.join(OUT, "level4_各行情濾網.csv"), index=False, encoding="utf-8-sig")
    D[D.通過第四關 == "是"].to_csv(os.path.join(OUT, "level4_通過名單.csv"), index=False, encoding="utf-8-sig")
    with open(os.path.join(OUT, "level4_curves.pkl"), "wb") as f:
        pickle.dump(dict(split=sp, curves=curves), f)

    pd.set_option("display.unicode.east_asian_width", True)
    pd.set_option("display.width", 280)
    pd.set_option("display.max_colwidth", 70)
    print("\n第四關結果（最終確認段的數字只用來判定，沒有拿來挑濾網）：")
    cols = ["代號", "策略", "第四關設定", "訓練夏普值", "驗證夏普值", "確認夏普值", "確認CAGR", "確認MDD",
            "第三關確認夏普值", "長期持有確認夏普值", "判定", "未通過的項目"]
    print(D[cols].round(2).to_string(index=False))
    print(f"\n通過第四關：{(D.通過第四關 == '是').sum()} / {len(D)} 組")
    print(f"共試了 {len(O)} 個行情濾網，符合採用條件的有 {(O.符合採用條件 == '是').sum()} 個。")
    print("完整表格：output/level4_結果.csv、level4_各行情濾網.csv、level4_通過名單.csv（給第五關用）")
    print("✅ 第四關完成。請把上面的結果貼回來確認，再畫資金曲線（選 2）。")


def level4_plot():
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker
    except ImportError:
        sys.exit("❌ 需要 matplotlib，請先執行：pip install matplotlib")
    plt.rcParams["font.sans-serif"] = ["Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Heiti TC", "Arial Unicode MS", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fp = os.path.join(OUT, "level4_結果.csv")
    cp = os.path.join(OUT, "level4_curves.pkl")
    if not (os.path.exists(fp) and os.path.exists(cp)):
        sys.exit("❌ 請先跑第四關（選 1）。")
    D = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    with open(cp, "rb") as f:
        data = pickle.load(f)
    sp, curves = data["split"], data["curves"]
    os.makedirs(os.path.join(OUT, "charts_level4"), exist_ok=True)
    s0, e0 = np.datetime64(sp["訓練起"]), np.datetime64(sp["確認迄"])
    for _, row in D.iterrows():
        c = curves[(row.代號, row.策略)]
        m = (c["dates"] >= s0) & (c["dates"] < e0)
        days = pd.to_datetime(c["dates"][m])
        norm = lambda x: x[m] / x[m][0] * W.CAPITAL / 1e4
        fig, ax = plt.subplots(figsize=(11, 5))
        if c["changed"]:
            ax.plot(days, norm(c["prev"]), label=f"第三關：{c['prev_name']}", lw=1.2, color="tab:blue", alpha=0.5)
        ax.plot(days, norm(c["now"]), label=f"第四關：{c['now_name']}", lw=1.6, color="tab:red")
        ax.plot(days, norm(c["bh"]), label="長期持有", lw=1.1, color="gray")
        ax.axvspan(sp["驗證起"], sp["確認起"], color="gold", alpha=0.10, label="驗證段")
        ax.axvspan(sp["確認起"], sp["確認迄"], color="green", alpha=0.08, label="最終確認段")
        ax.set_yscale("log")
        fmt = matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.set_minor_formatter(fmt)
        ax.set_title(f"{row.代號} {row.策略}　第四關判定：{row.判定.split()[-1]}　最終確認段 夏普值 {row.確認夏普值:.2f}｜CAGR {row.確認CAGR:.1f}%｜MDD {row.確認MDD:.1f}%")
        ax.set_ylabel("淨值（萬元，對數刻度）")
        ax.legend(loc="upper left", fontsize=9)
        ax.grid(alpha=0.3)
        fn = os.path.join(OUT, "charts_level4", f"{row.代號}_{row.策略}.png")
        fig.tight_layout()
        fig.savefig(fn, dpi=120)
        plt.close(fig)
        print(f"  已存：{fn}")
    print("✅ 資金曲線完成。")


def main():
    print("第四關：行情濾網（R.E.A.L 走勢前推版）")
    print("  1 = 跑第四關\n  2 = 畫資金曲線")
    s = sys.argv[1] if len(sys.argv) > 1 else input("請輸入（1/2）：").strip()
    {"1": level4_run, "2": level4_plot}.get(s, lambda: print("請輸入 1 或 2"))()


if __name__ == "__main__":
    main()
