"use client";

import { useId, useState, type FormEvent } from "react";
import { useLanguage } from "@/hooks/use-language";
import {
  currentRevenueDate, normalizeRevenueAmount, revenueCategories,
  type RevenueEntry, type RevenueFields, type RevenuePeriod, type RevenueTarget,
} from "@/lib/revenue";
import { deleteRevenueEntry, saveRevenueEntry, saveRevenueTarget, saveRevenueYearTarget } from "@/services/revenue-api-service";

export function RevenueEntryForm({ entry, onSaved, onDeleted, onClose }: {
  entry?: RevenueEntry;
  onSaved: (entry: RevenueEntry) => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const categoryId = useId();
  const [fields, setFields] = useState<RevenueFields>(entry ?? {
    amount: "", description: "", category: "other", entryDate: currentRevenueDate(),
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function change<K extends keyof RevenueFields>(key: K, value: RevenueFields[K]) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    let amount: string;
    try { amount = normalizeRevenueAmount(fields.amount); } catch {
      setError("revenue.invalidAmount");
      return;
    }
    setPending(true);
    setError(null);
    try {
      onSaved(await saveRevenueEntry({ ...fields, amount }, entry?.id));
    } catch {
      setError("revenue.saveError");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!entry || pending || !window.confirm(t("revenue.confirmDelete"))) return;
    setPending(true);
    setError(null);
    try {
      await deleteRevenueEntry(entry.id);
      onDeleted();
    } catch {
      setError("revenue.deleteError");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="app-surface-strong app-panel-lg" aria-labelledby="revenue-entry-heading">
      <h2 id="revenue-entry-heading" className="mb-4 font-semibold">{t(entry ? "revenue.edit" : "revenue.add")}</h2>
      <form onSubmit={submit}>
        <fieldset disabled={pending} className="min-w-0 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid min-w-0 gap-2 text-sm font-medium">
              <span>{t("revenue.amount")}</span>
              <input className="app-input text-base sm:text-sm" type="text" inputMode="decimal"
                value={fields.amount} onChange={(event) => change("amount", event.target.value)} maxLength={16} placeholder="50,00" required />
            </label>
            <label className="grid min-w-0 gap-2 text-sm font-medium">
              <span>{t("revenue.date")}</span>
              <input className="app-input min-w-0 text-base sm:text-sm" type="date" min="1900-01-01" max="9998-12-31"
                value={fields.entryDate} onChange={(event) => change("entryDate", event.target.value)} required />
            </label>
          </div>
          <label className="grid gap-2 text-sm font-medium">
            <span>{t("revenue.descriptionLabel")}</span>
            <textarea className="app-input min-h-28 resize-y text-base sm:text-sm" rows={4} value={fields.description}
              onChange={(event) => change("description", event.target.value)} maxLength={500} required />
          </label>
          <div className="grid gap-2 text-sm font-medium">
            <label htmlFor={categoryId}>{t("revenue.category")}</label>
            <select id={categoryId} className="app-input text-base sm:text-sm" value={fields.category}
              onChange={(event) => change("category", event.target.value as RevenueFields["category"])}>
              {revenueCategories.map((category) => <option key={category} value={category}>{t(`revenue.category.${category}`)}</option>)}
            </select>
          </div>
          <p className="text-xs text-[color:var(--muted)]">{t("revenue.refundHint")}</p>
          {error && <p role="alert" className="app-text-danger text-sm">{t(error)}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="app-button-primary text-sm">{t(pending ? "revenue.saving" : entry ? "common.save" : "revenue.add")}</button>
            <button type="button" className="app-button-secondary text-sm" onClick={onClose}>{t("common.cancel")}</button>
            {entry && <button type="button" className="app-button-secondary app-text-danger text-sm sm:ml-auto" onClick={() => void remove()}>{t("revenue.delete")}</button>}
          </div>
        </fieldset>
      </form>
    </section>
  );
}

export function RevenueTargetForm({ period, target, onSaved, onClose, yearly = false }: {
  period: RevenuePeriod;
  target: Pick<RevenueTarget, "targetAmount"> | null;
  yearly?: boolean;
  onSaved: () => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const [amount, setAmount] = useState(target?.targetAmount ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    let normalized: string;
    try { normalized = normalizeRevenueAmount(amount, true); } catch {
      setError(yearly ? "revenue.invalidYearTarget" : "revenue.invalidTarget");
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (yearly) await saveRevenueYearTarget(period.year, normalized);
      else await saveRevenueTarget(period, normalized);
      onSaved();
    } catch {
      setError("revenue.saveError");
    } finally {
      setPending(false);
    }
  }
  return (
    <form className="app-surface app-panel" onSubmit={submit} aria-label={t(yearly ? "revenue.editYearTarget" : "revenue.editTarget")}>
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <label className="grid gap-2 text-sm font-medium">
          <span>{t(yearly ? "revenue.yearTarget" : "revenue.target")}</span>
          <input className="app-input text-base sm:text-sm" type="text" inputMode="decimal"
            value={amount} maxLength={15} onChange={(event) => setAmount(event.target.value)} placeholder={yearly ? "25000,00" : "2000,00"} required />
        </label>
        {error && <p role="alert" className="app-text-danger text-sm">{t(error)}</p>}
        <div className="flex gap-2">
          <button type="submit" className="app-button-primary text-sm">{t(pending ? "revenue.saving" : "common.save")}</button>
          <button type="button" className="app-button-secondary text-sm" onClick={onClose}>{t("common.cancel")}</button>
        </div>
      </fieldset>
    </form>
  );
}
