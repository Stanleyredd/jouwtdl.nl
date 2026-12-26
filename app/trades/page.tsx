"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { TradeForm } from "@/components/trade-form";
import { TradeSummary } from "@/components/trade-summary";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/hooks/use-language";
import { formatLongDate } from "@/lib/date";
import { formatTradeDecimal, formatTradePnl, tradePnlColor, type TradeRecord } from "@/lib/trades";
import { listTrades, type TradeCollection } from "@/services/trade-api-service";

const initialFilters = { pair: "", direction: "", order: "", rules: "", result: "", from: "", to: "" };

export default function TradesPage() {
  const { user, isReady } = useAuth();
  const { t } = useLanguage();
  return isReady && user ? <TradeWorkspace key={user.id} /> :
    <PageHeader eyebrow={t("nav.trades")} title="Trading Track Record" description={t(isReady ? "trades.signIn" : "common.loading")} />;
}

function TradeWorkspace() {
  const { t, language } = useLanguage();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ attempt: number; data: TradeCollection | null } | null>(null);
  const [editor, setEditor] = useState<TradeRecord | "new" | null>(null);
  const [feedback, setFeedback] = useState("");
  const [filters, setFilters] = useState(initialFilters);
  useEffect(() => {
    const controller = new AbortController();
    listTrades(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setLoaded({ attempt, data }); },
      () => { if (!controller.signal.aborted) setLoaded({ attempt, data: null }); },
    );
    return () => controller.abort();
  }, [attempt]);
  const data = loaded?.attempt === attempt ? loaded.data : null;
  const error = loaded?.attempt === attempt && !data;
  const trades = data?.trades ?? [];
  const pairs = [...new Set(trades.map((trade) => trade.pair))].sort();
  const visible = trades.filter((trade) =>
    (!filters.pair || trade.pair === filters.pair) &&
    (!filters.direction || trade.direction === filters.direction) &&
    (!filters.order || trade.entryOrderType === filters.order) &&
    (!filters.rules || trade.rulesFollowed === (filters.rules === "yes")) &&
    (!filters.result || trade.result === filters.result) &&
    (!filters.from || trade.tradeDate >= filters.from) && (!filters.to || trade.tradeDate <= filters.to),
  );

  function changed(message: string) {
    setEditor(null);
    setFeedback(message);
    setAttempt((value) => value + 1);
  }

  function filterSelect(key: keyof typeof initialFilters, label: string, options: [string, string][]) {
    return (
      <label className="grid min-w-0 gap-1.5 text-sm font-medium">
        <span>{t(label)}</span>
        <select className="app-input min-w-0 text-base sm:text-sm" value={filters[key]}
          onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}>
          <option value="">{t("trades.all")}</option>
          {options.map(([value, name]) => <option value={value} key={value}>{name}</option>)}
        </select>
      </label>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={t("nav.trades")} title="Trading Track Record" description={t("trades.description")}
        action={<button type="button" className="app-button-primary text-sm" disabled={editor !== null}
          onClick={() => { setEditor("new"); setFeedback(""); }}><Plus className="h-4 w-4" aria-hidden="true" />{t("trades.new")}</button>} />
      {editor && <TradeForm key={editor === "new" ? "new" : editor.id} trade={editor === "new" ? undefined : editor}
        onClose={() => setEditor(null)} onSaved={() => changed("common.saved")} onDeleted={() => changed("trades.deleted")} />}
      {feedback && <p role="status" className="text-sm text-[color:var(--muted)]">{t(feedback)}</p>}
      {data ? <TradeSummary {...data} /> : <section className="app-surface app-panel space-y-2">
        <p role={error ? "alert" : "status"}>{t(error ? "trades.loadError" : "common.loading")}</p>
        {error && <button type="button" className="app-button-secondary text-sm" onClick={() => setAttempt((value) => value + 1)}>{t("common.retry")}</button>}
      </section>}
      {data && <section className="space-y-3" aria-labelledby="trade-history-heading">
        <h2 id="trade-history-heading" className="font-semibold">{t("trades.history")}</h2>
        {trades.length > 0 && <fieldset className="app-surface app-panel grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <legend className="sr-only">{t("trades.filters")}</legend>
          {filterSelect("pair", "trades.pair", pairs.map((pair) => [pair, pair]))}
          {filterSelect("direction", "trades.direction", [["long", "LONG"], ["short", "SHORT"]])}
          {filterSelect("order", "trades.entryOrderType", [["limit", "Limit"], ["market", "Market"]])}
          {filterSelect("rules", "trades.rules", [["yes", t("trades.followed")], ["no", t("trades.notFollowed")]])}
          {filterSelect("result", "trades.result", ["win", "loss", "even", "open"].map((item) => [item, t(`trades.${item}`)]))}
          {(["from", "to"] as const).map((field) => <label key={field} className="grid min-w-0 gap-1.5 text-sm font-medium">
            <span>{t(`trades.${field}`)}</span>
            <input type="date" className="app-input min-w-0 text-base sm:text-sm" value={filters[field]}
              onChange={(event) => setFilters({ ...filters, [field]: event.target.value })} />
          </label>)}
          <button type="button" className="app-button-secondary self-end text-sm" onClick={() => setFilters(initialFilters)}>{t("common.clear")}</button>
        </fieldset>}
        {visible.length === 0 ? <EmptyState title={t(trades.length ? "trades.noMatches" : "trades.empty")}
          description={t(trades.length ? "trades.filterHint" : "trades.description")} /> :
          <ul className="space-y-2">
            {visible.map((trade) => (
              <li key={trade.id}>
                <button type="button" className="app-surface app-panel grid w-full min-w-0 gap-3 text-left sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto] sm:items-center"
                  disabled={editor !== null} onClick={() => {
                    setEditor(trade); setFeedback("");
                    window.scrollTo({ top: 0 });
                  }}>
                  <span className="min-w-0">
                    <span className="block font-semibold [overflow-wrap:anywhere]">#{trade.tradeNumber} · {trade.pair} · {trade.direction.toUpperCase()}</span>
                    <span className="block text-xs text-[color:var(--muted)]">{formatLongDate(trade.tradeDate, language)} · {trade.tradeTime} · {trade.entryOrderType === "limit" ? "Limit" : "Market"}</span>
                  </span>
                  <span className="grid grid-cols-3 gap-2 text-xs tabular-nums [overflow-wrap:anywhere]">
                    {([["Entry", trade.averageEntry], ["SL", trade.stopLoss], ["Exit", trade.averageExit]] as const).map(([label, amount]) =>
                      <span key={label}><span className="block text-[color:var(--muted)]">{label}</span>{formatTradeDecimal(amount, language)}</span>)}
                  </span>
                  <span className="text-sm sm:text-right [overflow-wrap:anywhere]">
                    <span className="block font-semibold">{trade.r === null ? t("trades.open") : `${formatTradeDecimal(trade.r, language, 4, true)}R`}</span>
                    <span className={`block font-semibold tabular-nums ${tradePnlColor(trade.realisedPnlUsdt)}`}>{formatTradePnl(trade.realisedPnlUsdt, language)}</span>
                    <span className="text-xs text-[color:var(--muted)]">{t(trade.rulesFollowed ? "trades.followed" : "trades.notFollowed")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>}
      </section>}
    </div>
  );
}
