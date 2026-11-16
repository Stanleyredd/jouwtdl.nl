"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useLanguage } from "@/hooks/use-language";
import { useCurrentRevenueDate, useRevenueMonth } from "@/hooks/use-revenue-month";
import { formatMonthLabel } from "@/lib/date";
import { formatRevenueMoney, type RevenueMonth } from "@/lib/revenue";

export function RevenueSummary({ data, compact = false }: { data: RevenueMonth; compact?: boolean }) {
  const { t, language } = useLanguage();
  const money = (amount: string) => formatRevenueMoney(amount, language);
  const progress = Math.min(100, Math.max(0, Number(data.percentage ?? "0")));
  return (
    <div className="space-y-4">
      <dl className={compact ? "space-y-2" : "grid grid-cols-2 gap-4 sm:grid-cols-4"}>
        <div>
          <dt className="text-sm text-[color:var(--muted)]">{t("revenue.total")}</dt>
          <dd className="mt-1 break-words text-xl font-semibold tabular-nums">{money(data.total)}</dd>
        </div>
        <div>
          <dt className="text-sm text-[color:var(--muted)]">{t("revenue.target")}</dt>
          <dd className="mt-1 break-words font-medium tabular-nums">{data.target ? money(data.target.targetAmount) : t("revenue.noTarget")}</dd>
        </div>
        {data.target && (
          <>
            <div>
              <dt className="text-sm text-[color:var(--muted)]">{t("revenue.achieved")}</dt>
              <dd className="mt-1 font-medium tabular-nums">{data.percentage}%</dd>
            </div>
            <div>
              <dt className="text-sm text-[color:var(--muted)]">{t("revenue.remaining")}</dt>
              <dd className="mt-1 break-words font-medium tabular-nums">{money(data.remaining ?? "0.00")}</dd>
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
          aria-valuetext={`${data.percentage}%`}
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
      <Link href="/revenue" className="app-button-secondary text-sm">{t("revenue.open")}</Link>
    </section>
  );
}
