"use client";

import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { useLanguage } from "@/hooks/use-language";
import {
  defaultRevenueChannels, normalizeRevenueOptionName, revenueOptionLabel, type RevenueOption, type RevenueOptionKind,
} from "@/lib/revenue";
import { createRevenueOption } from "@/services/revenue-api-service";

function channelOrder(option: RevenueOption) {
  if (option.defaultKey === "other") return defaultRevenueChannels.length;
  const index = defaultRevenueChannels.findIndex((channel) =>
    channel.defaultKey === option.defaultKey || channel.name.toLowerCase() === option.name.toLowerCase(),
  );
  return index < 0 ? defaultRevenueChannels.length - 1 : index;
}

export function RevenueOptionSelect({ kind, options, value, onChange, onCreated, onEditingChange, all = false }: {
  kind: RevenueOptionKind;
  options: RevenueOption[];
  value: string;
  onChange: (id: string) => void;
  onCreated?: (kind: RevenueOptionKind, option: RevenueOption) => void;
  onEditingChange?: (editing: boolean) => void;
  all?: boolean;
}) {
  const { t, language } = useLanguage();
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addLabel = kind === "categories" ? "revenue.addCategory" : "revenue.addChannel";
  const displayedOptions = kind === "channels" ? [...options].sort((a, b) =>
    channelOrder(a) - channelOrder(b) || a.name.localeCompare(b.name, language),
  ) : options;

  function close() {
    setAdding(false);
    setName("");
    setError(null);
    onEditingChange?.(false);
  }

  async function save() {
    if (pending || !onCreated) return;
    let normalized: string;
    try { normalized = normalizeRevenueOptionName(name).name; } catch {
      setError("revenue.invalidOptionName");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const option = await createRevenueOption(kind, normalized);
      onCreated(kind, option);
      onChange(option.id);
      close();
    } catch {
      setError("revenue.optionSaveError");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="text-sm font-medium">{t(kind === "categories" ? "revenue.category" : "revenue.channel")}</label>
      <div className="flex items-center gap-2">
        <select id={id} className="app-input min-w-0 text-base sm:text-sm" value={value} required={!all}
          disabled={pending} onChange={(event) => onChange(event.target.value)}>
          {all && <option value="">{t("revenue.allOptions")}</option>}
          {displayedOptions.map((option) => <option key={option.id} value={option.id}>{revenueOptionLabel(option, kind, t)}</option>)}
        </select>
        {onCreated && <button type="button" className="app-icon-button shrink-0" aria-label={t(addLabel)}
          title={t(addLabel)} disabled={adding || pending} onClick={() => {
            setAdding(true); onEditingChange?.(true);
          }}>
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>}
      </div>
      {adding && <div role="group" aria-label={t(addLabel)} className="space-y-2 rounded-[18px] border border-[color:var(--border)] p-3">
        <label className="grid gap-2 text-sm">
          <span>{t("revenue.optionName")}</span>
          <input className="app-input text-base sm:text-sm" value={name} maxLength={80} disabled={pending}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") { event.preventDefault(); void save(); }
            }} />
        </label>
        {error && <p role="alert" className="app-text-danger text-sm">{t(error)}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="app-button-secondary text-sm" disabled={pending} onClick={() => void save()}>
            {t(pending ? "revenue.saving" : "common.save")}
          </button>
          <button type="button" className="app-button-secondary text-sm" disabled={pending} onClick={close}>{t("common.cancel")}</button>
        </div>
      </div>}
    </div>
  );
}
