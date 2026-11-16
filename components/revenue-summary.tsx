"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/hooks/use-language";
import { useCurrentRevenueDate, useRevenueMonth, useRevenueYear } from "@/hooks/use-revenue-month";
import { formatMonthLabel } from "@/lib/date";
import { formatRevenueMoney, formatRevenuePercentage, type RevenueMonth, type RevenueYear } from "@/lib/revenue";

export function RevenueSummary({ data, compact = false, yearly = false }: { data: RevenueMonth | RevenueYear; compact?: boolean; yearly?: boolean }) {
  const { t, language } = useLanguage();
  const money = (amount: string) => formatRevenueMoney(amount, language);
  const progress = Math.min(100, Math.max(0, Number(data.percentage ?? "0")));
  const percentage = formatRevenuePercentage(data.percentage ?? "0", language);
  return (
    <div className="space-y-4">
      <dl className={compact ? "space-y-2" : "grid grid-cols-2 gap-4 sm:grid-cols-4"}>
        <div>
          <dt className="text-sm text-[color:var(--muted)]">{t(yearly ? "revenue.yearTotal" : "revenue.total")}</dt>
          <dd className="mt-1 break-words text-xl font-semibold tabular-nums">{money(data.total)}</dd>
        </div>
        <div>
          <dt className="text-sm text-[color:var(--muted)]">{t(yearly ? "revenue.yearTarget" : "revenue.target")}</dt>
          <dd className="mt-1 break-words font-medium tabular-nums">{data.target ? money(data.target.targetAmount) : t(yearly ? "revenue.noYearTarget" : "revenue.noTarget")}</dd>
        </div>
        {(data.target || yearly) && (
          <>
            <div>
              <dt className="text-sm text-[color:var(--muted)]">{t("revenue.achieved")}</dt>
              <dd className="mt-1 font-medium tabular-nums">{percentage}</dd>
            </div>
            <div>
              <dt className="text-sm text-[color:var(--muted)]">{t("revenue.remaining")}</dt>
              <dd className="mt-1 break-words font-medium tabular-nums">{data.remaining === null ? "-" : money(data.remaining)}</dd>
            </div>
          </>
        )}
      </dl>
      {data.target && (
        <div
          role="progressbar"
          aria-label={t("revenue.achieved")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          aria-valuetext={percentage}
          className="app-progress-track h-1.5 overflow-hidden rounded-full"
        >
          <div className="h-full rounded-full bg-[color:var(--accent-strong)]" style={{ width: `${progress}%` }} />
        </div>
      )}
    </div>
  );
}

export function RevenueDashboardCard() {
  const { user, isReady } = useAuth();
  return isReady && user ? <CurrentRevenueCard key={user.id} /> : null;
}

function CurrentRevenueCard() {
  const { t, language } = useLanguage();
  const today = useCurrentRevenueDate();
  const [year, month] = today.split("-").map(Number);
  const { data, error, reload } = useRevenueMonth({ year, month });
  const yearly = useRevenueYear(year);
  return (
    <section className="app-surface app-panel space-y-4">
      <h2 className="text-sm font-semibold">
        {t("nav.revenue")} · {formatMonthLabel(month, year, language)}
      </h2>
      {data ? <RevenueSummary compact data={data} /> : (
        <p role={error ? "alert" : "status"} className="text-sm text-[color:var(--muted)]">
          {t(error ? "revenue.loadError" : "common.loading")}
        </p>
      )}
      {error && <button type="button" className="app-button-secondary text-sm" onClick={reload}>{t("common.retry")}</button>}
      <div className="border-t border-[color:var(--border)] pt-3 text-sm">
        <p className="text-[color:var(--muted)]">{t("revenue.year")} {year}</p>
        {yearly.data ? (
          <p className="mt-1 break-words font-medium tabular-nums">
            {formatRevenueMoney(yearly.data.total, language)} / {yearly.data.target
              ? formatRevenueMoney(yearly.data.target.targetAmount, language) : t("revenue.noYearTarget")}
          </p>
        ) : <p role={yearly.error ? "alert" : "status"}>{t(yearly.error ? "revenue.loadError" : "common.loading")}</p>}
        {yearly.error && <button type="button" className="app-button-secondary mt-2 text-sm" onClick={yearly.reload}>{t("common.retry")}</button>}
      </div>
      <Link href="/revenue" className="app-button-secondary text-sm">{t("revenue.open")}</Link>
    </section>
  );
}
