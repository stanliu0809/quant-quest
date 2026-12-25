"""
第二關：進場時段濾網（R.E.A.L 走勢前推版）
==========================================

用法：把這個檔案和 wfo_tw.py、台股 ETF 的 CSV 放在同一個資料夾，先跑完第一關（wfo_tw.py 步驟 1～3），再執行
    python level2_wfo.py
程式會讓你選：
    1 = 跑第二關（試加進場時段濾網 → 決定要不要採用 → 判定）
    2 = 畫資金曲線（第一關版本 vs 第二關版本 vs 長期持有）

誰可以進第二關：第一關判定「✅ 穩健」的策略（讀 output/step3_最終策略.csv）。

第二關做什麼：
    只加一種東西：限制「幾點的 K 棒才可以進場」，出場不受影響。
    第一關選出的策略、週期、停損、停利全部不動。
    日 K、2 日 K、3 日 K、週 K 沒有盤中時段可選，直接沿用第一關設定。
    星期濾網說不出合理原因，所以不測。

R.E.A.L：
    R  要不要採用濾網，只看訓練段與驗證段；最終確認段只用來判定，不會拿來改設定
    E  一樣是 K 棒收盤出訊號、下一根開盤成交；濾網看的是「成交那一根」的開始時間
    A  一樣是每邊 0.3%（沿用 wfo_tw.py 的 COST_PER_SIDE）
    L  濾網只用當下的時間，不用任何未來資料
"""

import json
import os
import re
import sys

import numpy as np
import pandas as pd

import wfo_tw as W   # 第一關的程式：讀資料、指標、訊號、績效、切分都共用，確保兩關算法完全一樣

# ════════════════════════════════════════════════════════════════
# 設定區
# ════════════════════════════════════════════════════════════════

# 每個分 K 週期可以試的進場時段（開始, 結束），時間是「成交那根 K 棒」的開始時間，含開始、不含結束
# family（同一類）裡有順序的，會檢查前後相鄰的選項是否也有改善（避免只有一個時間點剛好好）
TIME_FILTERS = {
    "15":  {"開始時間": [("10:00 以後才進場", "10:00", None), ("11:00 以後才進場", "11:00", None)],
            "結束時間": [("13:00 以前才進場", None, "13:00"), ("12:00 以前才進場", None, "12:00")]},
    "30":  {"開始時間": [("10:00 以後才進場", "10:00", None), ("11:00 以後才進場", "11:00", None)],
            "結束時間": [("13:00 以前才進場", None, "13:00"), ("12:00 以前才進場", None, "12:00")]},
    "60":  {"開始時間": [("10:00 以後才進場", "10:00", None), ("11:00 以後才進場", "11:00", None)],
            "結束時間": [("13:00 以前才進場", None, "13:00"), ("12:00 以前才進場", None, "12:00")]},
    # 120 分 K 一天三根：09:00、11:00、13:00（最後一根只有 30 分鐘）
    "120": {"開始時間": [("不在 09:00 那根進場", "11:00", None)],
            "結束時間": [("不在 13:00 那根進場", None, "13:00"), ("只在 09:00 那根進場", None, "11:00")]},
    # 135 分 K 一天兩根：09:00、11:15，兩個選項沒有順序
    "135": {"只選一根": [("只在 09:00 那根進場", None, "11:15"), ("只在 11:15 那根進場", "11:15", None)]},
}

# 採用濾網的條件（和之前第二～五關一樣，再加上驗證段不能變差）
ADOPT_SHARPE_GAIN = 0.10       # 訓練段夏普值至少提高 0.10
ADOPT_UNORDERED_GAIN = 0.15    # 沒有順序的選項（例如 135 分 K 選一根），要提高 0.15
ADOPT_MAX_CAGR_DROP = 0.2      # 訓練段 CAGR 下降不超過 0.2 個百分點
ADOPT_MAX_MDD_RISE = 1.0       # 訓練段 MDD 增加不超過 1 個百分點
NEIGHBOR_MIN_GAIN = 0.05       # 有順序的選項：前後相鄰的選項至少一個比基準高 0.05，且都不能比基準差

OUT = W.OUT


# ════════════════════════════════════════════════════════════════
# 把第一關的參數文字轉回設定
# ════════════════════════════════════════════════════════════════
def parse_param(text):
    """'Breach 135 分 K，停損 4 倍，停利 3R' → ('Breach', '135', 4.0, 3.0)"""
    st = text.split()[0]
    if "週 K" in text:
        tf = "W"
    elif "日 K" in text:
        m = re.search(r"(\d+) 日 K", text)
        tf = f"{m.group(1)}D" if m else "D"
    else:
        tf = re.search(r"(\d+) 分 K", text).group(1)
    stop = float(re.search(r"停損 ([\d.]+) 倍", text).group(1))
    m = re.search(r"停利 ([\d.]+)R", text)
    reward = float(m.group(1)) if m else np.nan
    return st, tf, stop, reward


def config_text(cfg):
    s = W.param_name((cfg["策略"], cfg["週期"], cfg["停損"], cfg["停利"]))
    if cfg.get("時段"):
        s += f"，{cfg['時段']}"
    return s


# ════════════════════════════════════════════════════════════════
# 回測：和第一關完全一樣，只多一個「這根 K 棒可不可以進場」
# ════════════════════════════════════════════════════════════════
def entry_mask(bars, start, end):
    """回傳每根 K 棒可不可以「在開盤進場」。start / end 是 'HH:MM' 或 None。"""
    if start is None and end is None:
        return None
    t = bars.index.hour * 60 + bars.index.minute
    ok = np.ones(len(bars), dtype=bool)
    if start:
        h, m = map(int, start.split(":"))
        ok &= t >= h * 60 + m
    if end:
        h, m = map(int, end.split(":"))
        ok &= t < h * 60 + m
    return ok


def backtest_filtered(d, sig, strategy, stop_mult, reward, ok=None):
    """和 wfo_tw.backtest 一樣；ok[i] = False 的 K 棒不可以進場（出場照常）。"""
    if ok is None:
        return W.backtest(d, sig, strategy, stop_mult, reward)
    sig = sig.copy()
    # 訊號在第 i 根收盤產生、第 i+1 根開盤成交，所以第 i+1 根不能進場時，把第 i 根的「進場訊號」拿掉
    blocked_next = np.append(~ok[1:], True)
    sig[(sig == 1) & blocked_next] = 0      # 只拿掉進場的 +1；-1（出場訊號）不動
    return W.backtest(d, sig, strategy, stop_mult, reward)


class Runner:
    """同一檔 ETF 的資料只讀一次，K 棒與指標也只算一次。"""

    def __init__(self, sym, path):
        self.sym = sym
        self.d = W.load_csv(path)
        self.day = W.daily_bars(self.d)
        self.dates = self.day.index.values
        self.cache = {}

    def bars(self, tf):
        if tf not in self.cache:
            b = W.resample(self.d, tf)
            self.cache[tf] = None if b is None or len(b) < 120 else W.indicators(b)
        return self.cache[tf]

    def run(self, st, tf, stop, reward, start=None, end=None):
        b = self.bars(tf)
        if b is None:
            return None
        sig = W.signals(st, b)
        ok = entry_mask(b, start, end) if tf.isdigit() else None
        cash, pos, ent = backtest_filtered(b, sig, st, stop, reward, ok)
        return W.daily_equity(b, cash, pos, self.day), ent

    def metrics(self, res, segs):
        eq, ent = res
        return {g: W.seg_metrics(eq, self.dates, np.datetime64(a), np.datetime64(b), ent) for g, a, b in segs}


def neighbors_of(st, tf, stop, reward):
    """第一關參數的相鄰設定（週期、停損、停利各差一格）。"""
    out = []
    ti, si = W.TIMEFRAMES.index(tf), W.STOPS.index(stop)
    for k in (-1, 1):
        if 0 <= ti + k < len(W.TIMEFRAMES):
            out.append((st, W.TIMEFRAMES[ti + k], stop, reward))
        if 0 <= si + k < len(W.STOPS):
            out.append((st, tf, W.STOPS[si + k], reward))
        if st == "Breach":
            ri = W.BREACH_REWARDS.index(reward)
            if 0 <= ri + k < len(W.BREACH_REWARDS):
                out.append((st, tf, stop, W.BREACH_REWARDS[ri + k]))
    return out


def judge(m, bh, nb_ratio):
    """和第一關一模一樣的判定規則。m = 三段績效。"""
    a, v, t = m["訓練"], m["驗證"], m["確認"]
    dec = v["夏普值"] - t["夏普值"]
    fails = []
    if not t["夏普值"] >= W.ROBUST_MIN_SHARPE: fails.append("最終確認夏普值不足")
    if not dec <= W.ROBUST_MAX_DECAY: fails.append("驗證→確認退化大")
    if not nb_ratio >= W.ROBUST_MIN_NEIGHBOR: fails.append("相鄰參數表現差（孤峰）")
    if not t["MDD"] <= bh["MDD"]: fails.append("回撤大於長期持有")
    if not (a["夏普值"] >= W.ROBUST_MIN_IS_SHARPE and v["夏普值"] >= W.ROBUST_MIN_IS_SHARPE):
        fails.append(f"訓練或驗證夏普值低於 {W.ROBUST_MIN_IS_SHARPE}")
    if not t["夏普值"] >= W.OVERFIT_MIN_SHARPE or dec > W.OVERFIT_DECAY:
        return "❌ 過度擬合", fails
    return ("✅ 穩健" if not fails else "⚠️ 脆弱"), fails


# ════════════════════════════════════════════════════════════════
# 第二關
# ════════════════════════════════════════════════════════════════
def adopt_ok(opt, base, family_opts, ordered):
    """opt / base：訓練段與驗證段績效。family_opts：同一類其他選項（依順序）。回傳 (是否採用, 原因)。"""
    a, b = opt["訓練"], base["訓練"]
    if a["交易次數"] < W.MIN_TRADES_TRAIN:
        return False, "訓練段交易太少"
    if opt["驗證"]["交易次數"] < W.MIN_TRADES_VALID:
        return False, "驗證段交易太少"
    need = ADOPT_SHARPE_GAIN if ordered else ADOPT_UNORDERED_GAIN
    if not a["夏普值"] >= b["夏普值"] + need:
        return False, f"訓練段夏普值提高不到 {need}"
    if not a["CAGR"] >= b["CAGR"] - ADOPT_MAX_CAGR_DROP:
        return False, "訓練段 CAGR 下降太多"
    if not a["MDD"] <= b["MDD"] + ADOPT_MAX_MDD_RISE:
        return False, "訓練段 MDD 變大"
    if not opt["驗證"]["夏普值"] >= base["驗證"]["夏普值"]:
        return False, "驗證段沒有比不加濾網好"
    if ordered:
        # 相鄰選項（含「不加濾網」本身）：都不能比基準差，且至少一個比基準高 0.05
        adj = [x["訓練"]["夏普值"] for x in family_opts]
        if not adj or min(adj) < b["夏普值"] or max(adj) < b["夏普值"] + NEIGHBOR_MIN_GAIN:
            return False, "相鄰選項沒有一起改善（孤峰）"
    return True, "符合"


def level2_run():
    fp = os.path.join(OUT, "step3_最終策略.csv")
    if not os.path.exists(fp):
        sys.exit("❌ 找不到 output/step3_最終策略.csv，請先跑完第一關（wfo_tw.py 步驟 3）。")
    L1 = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    L1 = L1[L1.判定 == "✅ 穩健"]
    chk = os.path.join(OUT, "step1_資料檢查.csv")
    if os.path.exists(chk):
        t1 = pd.read_csv(chk, encoding="utf-8-sig", dtype={"代號": str})
        if "納入" in t1:
            L1 = L1[L1.代號.isin(t1[t1.納入 == "是"].代號)]
    if L1.empty:
        sys.exit("第一關沒有 ✅ 穩健的策略，第二關沒有可以測的對象。")
    files = W.list_csv()
    sp = W.make_split()
    segs = (("訓練", sp["訓練起"], sp["驗證起"]), ("驗證", sp["驗證起"], sp["確認起"]), ("確認", sp["確認起"], sp["確認迄"]))
    print(f"第二關：進場時段濾網　{W.split_text(sp)}")
    print(f"第一關 ✅ 穩健、可以進第二關的有 {len(L1)} 組\n")

    runners, rows, opt_rows, curves = {}, [], [], {}
    for _, r in L1.iterrows():
        sym = r.代號
        if sym not in files:
            print(f"  ❌ {sym}：資料夾裡找不到 CSV，略過")
            continue
        if sym not in runners:
            runners[sym] = Runner(sym, files[sym])
        R = runners[sym]
        st, tf, stop, reward = parse_param(r.參數)
        bh = W.seg_metrics(W.buy_hold_curve(R.day), R.dates, np.datetime64(sp["確認起"]), np.datetime64(sp["確認迄"]))

        base_res = R.run(st, tf, stop, reward)
        if base_res is None:
            print(f"  ❌ {sym} {st}：這份資料切不出 {W.tf_name(tf)}，略過")
            continue
        base = R.metrics(base_res, segs)
        chosen, chosen_m, chosen_res, note = None, base, base_res, ""

        if tf not in TIME_FILTERS:
            note = "日 K 以上沒有盤中時段可選，沿用第一關"
        else:
            cands = []
            for fam, opts in TIME_FILTERS[tf].items():
                ordered = len(opts) > 1 and fam != "只選一根"
                fam_m = []
                for label, s0, e0 in opts:
                    res = R.run(st, tf, stop, reward, s0, e0)
                    fam_m.append((label, s0, e0, R.metrics(res, segs), res))
                # 有順序的家族：第 0 個選項的相鄰是「不加濾網」和第 1 個；最後一個的相鄰是前一個
                chain = [("不加", None, None, base, base_res)] + fam_m
                for i, (label, s0, e0, m, res) in enumerate(fam_m, start=1):
                    adj = [chain[i - 1][3]] if i - 1 > 0 else []
                    if i + 1 < len(chain):
                        adj.append(chain[i + 1][3])
                    ok, why = adopt_ok(m, base, adj, ordered)
                    opt_rows.append(dict(代號=sym, 策略=st, 第一關設定=r.參數, 類別=fam, 濾網=label,
                                         訓練夏普值=m["訓練"]["夏普值"], 訓練CAGR=m["訓練"]["CAGR"], 訓練MDD=m["訓練"]["MDD"],
                                         訓練交易=m["訓練"]["交易次數"],
                                         驗證夏普值=m["驗證"]["夏普值"], 驗證CAGR=m["驗證"]["CAGR"], 驗證MDD=m["驗證"]["MDD"],
                                         驗證交易=m["驗證"]["交易次數"],
                                         基準訓練夏普值=base["訓練"]["夏普值"], 基準驗證夏普值=base["驗證"]["夏普值"],
                                         符合採用條件="是" if ok else "否", 原因=why))
                    if ok:
                        cands.append((m["驗證"]["夏普值"], label, s0, e0, m, res))
            if cands:
                cands.sort(key=lambda x: x[0], reverse=True)
                _, label, s0, e0, chosen_m, chosen_res = cands[0]
                chosen = (label, s0, e0)
                note = f"採用「{label}」"
            else:
                note = "沒有濾網符合採用條件，沿用第一關"

        # 判定：用和第一關相同的規則；孤峰檢查用相鄰參數「加上同樣的濾網」
        s0, e0 = (chosen[1], chosen[2]) if chosen else (None, None)
        nb_v = []
        for q in neighbors_of(st, tf, stop, reward):
            res = R.run(*q, s0, e0)
            if res is not None:
                nb_v.append(R.metrics(res, segs)["驗證"]["夏普值"])
        nb_v = [x for x in nb_v if x == x]
        v_s = chosen_m["驗證"]["夏普值"]
        nb_ratio = np.median(nb_v) / v_s if nb_v and v_s > 0 else np.nan
        verdict, fails = judge(chosen_m, bh, nb_ratio)

        cfg = dict(策略=st, 週期=tf, 停損=stop, 停利=None if reward != reward else reward,
                   時段=chosen[0] if chosen else None, 進場開始=s0, 進場結束=e0)
        a, v, t = chosen_m["訓練"], chosen_m["驗證"], chosen_m["確認"]
        rows.append(dict(代號=sym, 策略=st, 第一關設定=r.參數, 第二關處理=note, 第二關設定=config_text(cfg),
                         訓練夏普值=a["夏普值"], 訓練CAGR=a["CAGR"], 訓練MDD=a["MDD"], 訓練交易=a["交易次數"],
                         驗證夏普值=v["夏普值"], 驗證CAGR=v["CAGR"], 驗證MDD=v["MDD"], 驗證交易=v["交易次數"],
                         確認夏普值=t["夏普值"], 確認CAGR=t["CAGR"], 確認MDD=t["MDD"], 確認交易=t["交易次數"],
                         第一關確認夏普值=base["確認"]["夏普值"], 第一關確認MDD=base["確認"]["MDD"],
                         長期持有確認夏普值=bh["夏普值"], 長期持有確認MDD=bh["MDD"],
                         判定=verdict, 未通過的項目="、".join(fails),
                         通過第二關="是" if verdict == "✅ 穩健" else "否",
                         設定JSON=json.dumps(cfg, ensure_ascii=False)))
        curves[(sym, st)] = dict(L1=base_res[0], L2=chosen_res[0], bh=W.buy_hold_curve(R.day), dates=R.dates,
                                 L1name=r.參數, L2name=config_text(cfg))
        print(f"  {sym} {st}：{note} → {verdict}")

    D = pd.DataFrame(rows)
    O = pd.DataFrame(opt_rows)
    os.makedirs(OUT, exist_ok=True)
    D.to_csv(os.path.join(OUT, "level2_結果.csv"), index=False, encoding="utf-8-sig")
    O.to_csv(os.path.join(OUT, "level2_各時段濾網.csv"), index=False, encoding="utf-8-sig")
    D[D.通過第二關 == "是"].to_csv(os.path.join(OUT, "level2_通過名單.csv"), index=False, encoding="utf-8-sig")
    import pickle
    with open(os.path.join(OUT, "level2_curves.pkl"), "wb") as f:
        pickle.dump(dict(split=sp, curves=curves), f)

    pd.set_option("display.unicode.east_asian_width", True)
    pd.set_option("display.width", 250)
    pd.set_option("display.max_colwidth", 50)
    print("\n第二關結果（最終確認段的數字只用來判定，沒有拿來挑濾網）：")
    cols = ["代號", "策略", "第二關設定", "訓練夏普值", "驗證夏普值", "確認夏普值", "確認CAGR", "確認MDD",
            "第一關確認夏普值", "長期持有確認夏普值", "判定", "未通過的項目"]
    print(D[cols].round(2).to_string(index=False))
    print(f"\n通過第二關：{(D.通過第二關 == '是').sum()} / {len(D)} 組")
    if len(O):
        print(f"共試了 {len(O)} 個時段濾網，符合採用條件的有 {(O.符合採用條件 == '是').sum()} 個。")
    print("完整表格：output/level2_結果.csv、level2_各時段濾網.csv、level2_通過名單.csv（給第三關用）")
    print("✅ 第二關完成。請把上面的結果貼回來確認，再畫資金曲線（選 2）。")


def level2_plot():
    import pickle
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        import matplotlib.ticker
    except ImportError:
        sys.exit("❌ 需要 matplotlib，請先執行：pip install matplotlib")
    plt.rcParams["font.sans-serif"] = ["Microsoft JhengHei", "PingFang TC", "Noto Sans CJK TC", "Heiti TC", "Arial Unicode MS", "DejaVu Sans"]
    plt.rcParams["axes.unicode_minus"] = False
    fp = os.path.join(OUT, "level2_結果.csv")
    cp = os.path.join(OUT, "level2_curves.pkl")
    if not (os.path.exists(fp) and os.path.exists(cp)):
        sys.exit("❌ 請先跑第二關（選 1）。")
    D = pd.read_csv(fp, encoding="utf-8-sig", dtype={"代號": str})
    with open(cp, "rb") as f:
        data = pickle.load(f)
    sp, curves = data["split"], data["curves"]
    os.makedirs(os.path.join(OUT, "charts_level2"), exist_ok=True)
    s0, e0 = np.datetime64(sp["訓練起"]), np.datetime64(sp["確認迄"])
    for _, row in D.iterrows():
        c = curves[(row.代號, row.策略)]
        m = (c["dates"] >= s0) & (c["dates"] < e0)
        days = pd.to_datetime(c["dates"][m])
        fig, ax = plt.subplots(figsize=(11, 5))
        same = row.第二關處理.startswith("沿用") or row.第二關處理.startswith("沒有") or row.第二關處理.startswith("日 K")
        if not same:
            ax.plot(days, c["L1"][m] / c["L1"][m][0] * W.CAPITAL / 1e4, label=f"第一關：{c['L1name']}", lw=1.2, color="tab:blue", alpha=0.5)
        ax.plot(days, c["L2"][m] / c["L2"][m][0] * W.CAPITAL / 1e4, label=f"第二關：{c['L2name']}", lw=1.6, color="tab:red")
        ax.plot(days, c["bh"][m] / c["bh"][m][0] * W.CAPITAL / 1e4, label="長期持有", lw=1.1, color="gray")
        ax.axvspan(sp["驗證起"], sp["確認起"], color="gold", alpha=0.10, label="驗證段")
        ax.axvspan(sp["確認起"], sp["確認迄"], color="green", alpha=0.08, label="最終確認段")
        ax.set_yscale("log")
        fmt = matplotlib.ticker.FuncFormatter(lambda v, _: f"{v:,.0f}")
        ax.yaxis.set_major_formatter(fmt)
        ax.yaxis.set_minor_formatter(fmt)
        ax.set_title(f"{row.代號} {row.策略}　第二關判定：{row.判定.split()[-1]}　最終確認段 夏普值 {row.確認夏普值:.2f}｜CAGR {row.確認CAGR:.1f}%｜MDD {row.確認MDD:.1f}%")
        ax.set_ylabel("淨值（萬元，對數刻度）")
        ax.legend(loc="upper left", fontsize=9)
        ax.grid(alpha=0.3)
        fn = os.path.join(OUT, "charts_level2", f"{row.代號}_{row.策略}.png")
        fig.tight_layout()
        fig.savefig(fn, dpi=120)
        plt.close(fig)
        print(f"  已存：{fn}")
    print("✅ 資金曲線完成。")


def main():
    print("第二關：進場時段濾網（R.E.A.L 走勢前推版）")
    print("  1 = 跑第二關\n  2 = 畫資金曲線")
    s = sys.argv[1] if len(sys.argv) > 1 else input("請輸入（1/2）：").strip()
    {"1": level2_run, "2": level2_plot}.get(s, lambda: print("請輸入 1 或 2"))()


if __name__ == "__main__":
    main()