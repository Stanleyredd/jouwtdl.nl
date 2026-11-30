"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { RevenueEntryForm, RevenueTargetForm } from "@/components/revenue-forms";
import { RevenueSummary } from "@/components/revenue-summary";
import { RevenueOptionSelect } from "@/components/revenue-option-select";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/hooks/use-language";
import { useCurrentRevenueDate, useRevenueMonth, useRevenueYear } from "@/hooks/use-revenue-month";
import { useRevenueOptions } from "@/hooks/use-revenue-options";
import { formatLongDate, formatMonthLabel, getMonthKey, getMonthKeyForDate } from "@/lib/date";
import { filterRevenueEntries, formatRevenueMoney, revenueOptionLabel, type RevenueEntry } from "@/lib/revenue";

export default function RevenuePage() {
  const { user, isReady } = useAuth();
  const { t } = useLanguage();
  return isReady && user ? <RevenueWorkspace key={user.id} /> :
    <PageHeader eyebrow={t("app.name")} title={t("nav.revenue")} description={t("common.loading")} />;
}

function RevenueWorkspace() {
  const { t, language } = useLanguage();
  const today = useCurrentRevenueDate();
  const [selectedMonth, setSelectedMonth] = useState("");
  const [selectedYear, setSelectedYear] = useState(() => Number(today.slice(0, 4)));
  const monthKey = selectedMonth || getMonthKeyForDate(today);
  const [year, month] = monthKey.split("-").map(Number);
  const period = { year, month };
  const { data, error, reload } = useRevenueMonth(period);
  const yearly = useRevenueYear(selectedYear);
  const options = useRevenueOptions();
  const [categoryFilter, setCategoryFilter] = useState("");
  const [channelFilter, setChannelFilter] = useState("");
  const visibleEntries = filterRevenueEntries(data?.entries ?? [], categoryFilter, channelFilter);
  const [editor, setEditor] = useState<RevenueEntry | "new" | null>(null);
  const [targetEditing, setTargetEditing] = useState<"month" | "year" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const busy = editor !== null || targetEditing !== null;

  function shiftMonth(offset: number) {
    const date = new Date(year, month - 1 + offset, 1);
    setSelectedMonth(getMonthKey(date.getMonth() + 1, date.getFullYear()));
    setFeedback(null);
  }
  function saved() {
    setFeedback("common.saved");
    setEditor(null);
    setTargetEditing(null);
    reload();
    yearly.reload();
  }

  return (
    <div className="space-y-5">
      <PageHeader eyebrow={t("app.name")} title={t("nav.revenue")} description={t("revenue.description")}
        action={<button type="button" className="app-button-primary text-sm" disabled={busy || !data || !options.data}
          onClick={() => { setSelectedMonth(monthKey); setEditor("new"); setFeedback(null); }}>
          <Plus aria-hidden="true" className="h-4 w-4" />{t("revenue.add")}
        </button>} />

      <section className="app-surface app-panel space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">{formatMonthLabel(month, year, language)}</h2>
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" className="app-icon-button" aria-label={t("revenue.previousMonth")}
              disabled={busy || monthKey === "1900-01"} onClick={() => shiftMonth(-1)}><ChevronLeft className="h-4 w-4" /></button>
            <label className="min-w-0">
              <span className="sr-only">{t("revenue.month")}</span>
              <input className="app-input min-w-0 text-base sm:text-sm" type="month" value={monthKey} min="1900-01" max="9998-12"
                disabled={busy} onChange={(event) => {
                  const value = event.target.value;
                  if (/^\d{4}-\d{2}$/.test(value) && value >= "1900-01" && value <= "9998-12") {
                    setSelectedMonth(value); setFeedback(null);
                  }
                }} />
            </label>
            <button type="button" className="app-icon-button" aria-label={t("revenue.nextMonth")}
              disabled={busy || monthKey === "9998-12"} onClick={() => shiftMonth(1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
        {data ? <RevenueSummary data={data} /> : <p role={error ? "alert" : "status"}>{t(error ? "revenue.loadError" : "common.loading")}</p>}
        {error && <button type="button" className="app-button-secondary text-sm" onClick={reload}>{t("common.retry")}</button>}
        {data && <button type="button" disabled={busy} className="app-button-secondary text-sm"
          onClick={() => { setSelectedMonth(monthKey); setTargetEditing("month"); setFeedback(null); }}>{t("revenue.editTarget")}</button>}
      </section>
      <section className="app-surface app-panel space-y-4" aria-labelledby="revenue-year-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="revenue-year-heading" className="font-semibold">{t("revenue.year")} {selectedYear}</h2>
          <div className="flex min-w-0 items-center gap-2">
            <button type="button" className="app-icon-button" aria-label={t("revenue.previousYear")}
              disabled={busy || selectedYear <= 1900}
              onClick={() => { setSelectedYear((current) => current - 1); setFeedback(null); }}>
              <ChevronLeft className="h-4 w-4" />
            </button>
            <output aria-label={t("revenue.year")} className="app-input min-w-[5rem] text-center text-base tabular-nums sm:text-sm">
              {selectedYear}
            </output>
            <button type="button" className="app-icon-button" aria-label={t("revenue.nextYear")}
              disabled={busy || selectedYear >= 9998}
              onClick={() => { setSelectedYear((current) => current + 1); setFeedback(null); }}>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
        {yearly.data ? <RevenueSummary yearly data={yearly.data} /> :
          <p role={yearly.error ? "alert" : "status"}>{t(yearly.error ? "revenue.loadError" : "common.loading")}</p>}
        {yearly.error && <button type="button" className="app-button-secondary text-sm" onClick={yearly.reload}>{t("common.retry")}</button>}
        {yearly.data && <button type="button" disabled={busy} className="app-button-secondary text-sm"
          onClick={() => { setTargetEditing("year"); setFeedback(null); }}>
          {t(yearly.data.target ? "revenue.editYearTarget" : "revenue.setYearTarget")}
        </button>}
        {targetEditing === "year" && yearly.data &&
          <RevenueTargetForm yearly key={selectedYear} period={{ year: selectedYear, month: 1 }} target={yearly.data.target} onSaved={saved} onClose={() => setTargetEditing(null)} />}
      </section>
      {feedback && <p role="status" className="text-sm text-[color:var(--muted)]">{t(feedback)}</p>}
      {options.error && <div className="app-surface app-panel space-y-3">
        <p role="alert" className="text-sm">{t("revenue.optionsLoadError")}</p>
        <button type="button" className="app-button-secondary text-sm" onClick={options.reload}>{t("common.retry")}</button>
      </div>}
      {targetEditing === "month" && data && <RevenueTargetForm key={monthKey} period={period} target={data.target} onSaved={saved} onClose={() => setTargetEditing(null)} />}
      {editor && options.data && <RevenueEntryForm key={editor === "new" ? "new" : editor.id}
        entry={editor === "new" ? undefined : editor}
        options={options.data} onOptionCreated={options.add}
        onClose={() => setEditor(null)}
        onSaved={(entry) => { setSelectedMonth(getMonthKeyForDate(entry.entryDate)); saved(); }}
        onDeleted={() => { saved(); setFeedback("revenue.deleted"); }}
      />}
      {data && <section className="space-y-3">
        <h2 className="text-sm font-semibold">{t("revenue.entries")}</h2>
        {options.data && <div className="app-surface app-panel grid gap-4 sm:grid-cols-2" role="group" aria-label={t("revenue.filters")}>
          <RevenueOptionSelect all kind="categories" options={options.data.categories} value={categoryFilter} onChange={setCategoryFilter} />
          <RevenueOptionSelect all kind="channels" options={options.data.channels} value={channelFilter} onChange={setChannelFilter} />
        </div>}
        {data.entries.length === 0 ? <EmptyState title={t("revenue.empty")} description={t("revenue.emptyHint")} /> :
          visibleEntries.length === 0 ? <div className="space-y-3">
            <EmptyState title={t("revenue.noMatches")} description={t("revenue.noMatchesHint")} />
            <button type="button" className="app-button-secondary text-sm"
              onClick={() => { setCategoryFilter(""); setChannelFilter(""); }}>{t("common.clear")}</button>
          </div> :
          <ul className="space-y-3">
            {visibleEntries.map((entry) => <li key={entry.id}>
              <button type="button" className="app-surface app-panel block w-full space-y-2 text-left enabled:hover:border-[color:var(--border-strong)]"
                disabled={busy || !options.data} onClick={() => { setSelectedMonth(monthKey); setEditor(entry); setFeedback(null); }}>
                <span className="block break-words text-lg font-semibold tabular-nums">{formatRevenueMoney(entry.amount, language, true)}</span>
                <span className="block text-sm [overflow-wrap:anywhere]">{entry.description}</span>
                <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[color:var(--muted)]">
                  <span className="[overflow-wrap:anywhere]">{revenueOptionLabel(entry.category, "categories", t)} · {revenueOptionLabel(entry.channel, "channels", t)}</span>
                  <time dateTime={entry.entryDate}>{formatLongDate(entry.entryDate, language)}</time>
                </span>
              </button>
            </li>)}
          </ul>}
      </section>}
    </div>
  );
}
