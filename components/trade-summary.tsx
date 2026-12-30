"use client";

import { useLanguage } from "@/hooks/use-language";
import { formatTradeDecimal, formatTradePnl, tradeCurve, tradePnlColor, tradePnlCurve } from "@/lib/trades";
import type { TradeCollection } from "@/services/trade-api-service";

export function TradeSummary({ trades, stats, pnlStats }: TradeCollection) {
  const { t, language } = useLanguage();
  const r = (value: string | null, signed = false) => value === null ? "-" : `${formatTradeDecimal(value, language, 4, signed)}R`;
  const percent = (value: string | null) => value === null ? "-" : `${formatTradeDecimal(value, language, 2)}%`;
  const curve = tradeCurve([...trades].reverse());
  const pnlCurve = tradePnlCurve(trades);
  const pnlValues = [
    ["pnlNet", pnlStats.net], ["pnlProfit", pnlStats.profit],
    ["pnlLoss", pnlStats.loss], ["pnlAverage", pnlStats.average],
  ] as const;
  const values = [
    ["closed", stats.closed], ["wins", stats.wins], ["losses", stats.losses], ["even", stats.even],
    ["winRate", percent(stats.winRate)], ["lossRate", percent(stats.lossRate)],
    ["averageWin", r(stats.averageWin)], ["averageLoss", r(stats.averageLoss)],
    ["expectancy", stats.expectancy === null ? "-" : `${r(stats.expectancy, true)} ${t("trades.perTrade")}`],
    ["cumulative", r(stats.cumulative, true)], ["adherence", percent(stats.adherence)],
  ] as const;
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className="app-surface app-panel space-y-4" aria-labelledby="trade-stats-heading">
        <div>
          <h2 id="trade-stats-heading" className="font-semibold">{t("trades.stats")}</h2>
          <p className="text-sm text-[color:var(--muted)]">{t("trades.statsHint")} {t("trades.open")}: {stats.open}.</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {values.map(([key, value]) => (
            <div key={key} className="min-w-0 rounded-xl bg-[color:var(--surface-soft)] p-3">
              <dt className="text-xs text-[color:var(--muted)]">{t(`trades.${key}`)}</dt>
              <dd className="mt-1 font-semibold tabular-nums [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="space-y-4">
        <section className="app-surface app-panel space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">100 Live Trades</h2>
            <span className="font-semibold tabular-nums">{stats.challenge} / 100</span>
          </div>
          <progress aria-label="100 Live Trades" value={stats.challenge} max={100}
            className="block h-2 w-full overflow-hidden rounded-full accent-[color:var(--accent-strong)]" />
          <p className="text-sm text-[color:var(--muted)]">{stats.challenge}%{stats.challenge === 100 ? ` · ${t("trades.completed")}` : ""}</p>
        </section>
        <section className="app-surface app-panel space-y-3">
          <h2 className="font-semibold">{t("trades.curve")}</h2>
          {curve ? <>
            <svg role="img" aria-label={t("trades.curveHint")} viewBox="0 0 600 120" className="h-28 w-full text-[color:var(--accent-strong)]" preserveAspectRatio="none">
              <line x1="8" x2="592" y1={curve.zero} y2={curve.zero} stroke="var(--border-strong)" strokeDasharray="5 5" />
              <polyline points={curve.points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="flex justify-between gap-2 text-xs text-[color:var(--muted)]">
              <span>0 → {stats.closed} {t("trades.tradeCount")}</span>
              <span className="text-right [overflow-wrap:anywhere]">{r(curve.low)} / {r(curve.high, true)}</span>
            </div>
          </> : <p className="text-sm text-[color:var(--muted)]">{t("trades.noCurve")}</p>}
        </section>
      </div>
      <section className="app-surface app-panel space-y-4" aria-labelledby="trade-pnl-heading">
        <div>
          <h2 id="trade-pnl-heading" className="font-semibold">{t("trades.pnlStats")}</h2>
          <p className="text-sm text-[color:var(--muted)]">{t("trades.pnlStatsHint")}</p>
          <p className="mt-1 text-sm font-medium tabular-nums">
            {pnlStats.recorded} / {stats.closed} {t("trades.pnlRecorded")}
          </p>
          {pnlStats.missing > 0 && <p className="text-sm text-[color:var(--muted)]">
            {t("trades.pnlIncomplete")} ({pnlStats.missing})
          </p>}
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {pnlValues.map(([key, value]) => {
            const places = key === "pnlAverage" ? 2 : undefined;
            return (
              <div key={key} className="min-w-0 rounded-xl bg-[color:var(--surface-soft)] p-3">
                <dt className="text-xs text-[color:var(--muted)]">{t(`trades.${key}`)}</dt>
                <dd className={`mt-1 font-semibold tabular-nums [overflow-wrap:anywhere] ${tradePnlColor(value, places)}`}>
                  {formatTradePnl(value, language, places)}
                </dd>
              </div>
            );
          })}
        </dl>
      </section>
      <section className="app-surface app-panel space-y-3" aria-labelledby="trade-pnl-curve-heading">
        <h2 id="trade-pnl-curve-heading" className="font-semibold">{t("trades.pnlCurve")}</h2>
        {pnlCurve ? <>
          <svg role="img" aria-label={t("trades.pnlCurveHint")} viewBox="0 0 600 120"
            className={`h-28 w-full ${tradePnlColor(pnlStats.net) || "text-[color:var(--accent-strong)]"}`} preserveAspectRatio="none">
            <line x1="8" x2="592" y1={pnlCurve.zero} y2={pnlCurve.zero} stroke="var(--border-strong)" strokeDasharray="5 5" />
            <polyline points={pnlCurve.points} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="flex justify-between gap-2 text-xs text-[color:var(--muted)]">
            <span>0 → {pnlStats.recorded} {t("trades.tradeCount")}</span>
            <span className="text-right [overflow-wrap:anywhere]">{formatTradePnl(pnlCurve.low, language)} / {formatTradePnl(pnlCurve.high, language)}</span>
          </div>
        </> : <p className="text-sm text-[color:var(--muted)]">{t("trades.pnlNoCurve")}</p>}
      </section>
    </div>
  );
}
