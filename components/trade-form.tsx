"use client";

import { useState, type FormEvent } from "react";
import { useLanguage } from "@/hooks/use-language";
import {
  formatTradeDecimal, newTradeInput, parseTrade, tradeDeviation, tradePriceMetrics,
  tradeRuleKeys, TradeValidationError, type TradeInput, type TradeRecord,
} from "@/lib/trades";
import { deleteTrade, saveTrade, TradeApiError } from "@/services/trade-api-service";

function preview<T>(calculate: () => T): T | null {
  try { return calculate(); } catch { return null; }
}

export function TradeForm({ trade, onSaved, onDeleted, onClose }: {
  trade?: TradeRecord;
  onSaved: () => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { t, language } = useLanguage();
  const [values, setValues] = useState<TradeInput>(() => trade ?? newTradeInput());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ code: string; field?: string } | null>(null);
  const prices = preview(() => tradePriceMetrics(values.averageEntry, values.stopLoss, null));
  const outcome = preview(() => tradePriceMetrics(values.averageEntry, values.stopLoss, values.averageExit));
  const deviation = preview(() => tradeDeviation(values.risk, values.realisedLoss));
  const followed = tradeRuleKeys.every((key) => values.rules[key]);

  function change<K extends keyof TradeInput>(field: K, value: TradeInput[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      await saveTrade(parseTrade(values), trade?.id);
      onSaved();
    } catch (error) {
      if (error instanceof TradeValidationError || error instanceof TradeApiError) setError(error);
      else setError({ code: "unavailable" });
    } finally { setPending(false); }
  }

  async function remove() {
    if (!trade || pending || !window.confirm(t("trades.confirmDelete"))) return;
    setError(null);
    setPending(true);
    try {
      await deleteTrade(trade.id);
      onDeleted();
    } catch { setError({ code: "unavailable" }); }
    finally { setPending(false); }
  }

  function decimalField(key: "averageEntry" | "stopLoss" | "averageExit" | "risk" | "expectedLoss" | "realisedLoss" | "realisedPnlUsdt" | "size", optional = false, hint?: string) {
    return (
      <label className="grid min-w-0 content-start gap-1.5 text-sm font-medium">
        <span>{t(`trades.${key}`)}</span>
        <input className="app-input min-w-0 text-base tabular-nums sm:text-sm" inputMode="decimal" maxLength={key === "realisedPnlUsdt" ? 40 : 39}
          value={values[key] ?? ""} required={!optional} onChange={(event) => change(key, event.target.value)} />
        {hint && <span className="text-xs font-normal text-[color:var(--muted)]">{t(hint)}</span>}
      </label>
    );
  }

  return (
    <section className="app-surface-strong app-panel-lg" aria-labelledby="trade-form-heading">
      <h2 id="trade-form-heading" className="mb-4 text-lg font-semibold">
        {trade ? `${t("trades.edit")} #${trade.tradeNumber}` : t("trades.new")}
      </h2>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="min-w-0 space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              <span>{t("trades.tradeDate")}</span>
              <input className="app-input min-w-0 text-base sm:text-sm" type="date" min="1900-01-01" max="9998-12-31"
                required value={values.tradeDate} onChange={(event) => change("tradeDate", event.target.value)} />
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              <span>{t("trades.tradeTime")}</span>
              <input className="app-input min-w-0 text-base sm:text-sm" type="time" required value={values.tradeTime}
                onChange={(event) => change("tradeTime", event.target.value)} />
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              <span>{t("trades.pair")}</span>
              <input className="app-input min-w-0 text-base sm:text-sm" autoCapitalize="characters" spellCheck={false}
                placeholder="BTCUSDT" maxLength={32} required value={values.pair}
                onChange={(event) => change("pair", event.target.value.toUpperCase())} />
            </label>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              <span>{t("trades.entryOrderType")}</span>
              <select className="app-input min-w-0 text-base sm:text-sm" value={values.entryOrderType}
                onChange={(event) => change("entryOrderType", event.target.value === "market" ? "market" : "limit")}>
                <option value="limit">Limit</option><option value="market">Market</option>
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {decimalField("averageEntry")}
            {decimalField("stopLoss")}
            {decimalField("averageExit", true, "trades.exitHint")}
            {decimalField("size")}
            {decimalField("risk", false, "trades.riskHint")}
            {decimalField("expectedLoss", false, "trades.expectedHint")}
            {decimalField("realisedLoss", true)}
            {decimalField("realisedPnlUsdt", true, "trades.pnlHint")}
          </div>
          <dl aria-live="polite" className="grid grid-cols-3 gap-3 rounded-2xl bg-[color:var(--surface-soft)] p-3 text-sm [overflow-wrap:anywhere]">
            <div><dt>{t("trades.direction")}</dt><dd className="font-semibold">{prices?.direction.toUpperCase() ?? "-"}</dd></div>
            <div><dt>R</dt><dd className="font-semibold">{outcome?.r != null ? `${formatTradeDecimal(outcome.r, language, 4, true)}R` : "-"}</dd></div>
            <div><dt>{t("trades.deviation")}</dt><dd className="font-semibold">{deviation !== null ? `${formatTradeDecimal(deviation, language, 2)}%` : "-"}</dd></div>
          </dl>
          <fieldset className="min-w-0">
            <legend className="mb-2 font-semibold">{t("trades.rules")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {tradeRuleKeys.map((key) => (
                <label key={key} className="flex items-start gap-2 py-1 text-sm">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={values.rules[key]}
                    onChange={(event) => change("rules", { ...values.rules, [key]: event.target.checked })} />
                  {t(`trades.${key}`)}
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-[color:var(--muted)]">{t(followed ? "trades.followed" : "trades.notFollowed")}</p>
          </fieldset>
          {error && <p role="alert" className="app-text-danger text-sm">{t(`trades.error.${error.code}`)}
            {error.code === "invalid" && error.field && error.field !== "body" ? ` (${t(`trades.${error.field}`)})` : ""}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="app-button-primary text-sm">{t(pending ? "trades.saving" : "trades.save")}</button>
            <button type="button" className="app-button-secondary text-sm" onClick={onClose}>{t("common.cancel")}</button>
            {trade && <button type="button" className="app-button-secondary app-text-danger text-sm sm:ml-auto" onClick={() => void remove()}>{t("trades.delete")}</button>}
          </div>
        </fieldset>
      </form>
    </section>
  );
}
