"use client";

import type { RevenueEntry, RevenueFields, RevenueMonth, RevenuePeriod, RevenueTarget } from "@/lib/revenue";

async function requestRevenue<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/revenue${path}`, { ...init, cache: "no-store" });
  if (!response.ok) throw new Error("Revenue request failed");
  return response.status === 204 ? undefined as T : response.json();
}

export function loadRevenueMonth(period: RevenuePeriod, signal?: AbortSignal) {
  return requestRevenue<RevenueMonth>(`?year=${period.year}&month=${period.month}`, { signal });
}

export async function saveRevenueEntry(fields: RevenueFields, id?: string) {
  const { amount, description, entryDate, category } = fields;
  const { entry } = await requestRevenue<{ entry: RevenueEntry }>(id ? `/${encodeURIComponent(id)}` : "", {
    method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount, description, entryDate, category }),
  });
  return entry;
}

export function deleteRevenueEntry(id: string) {
  return requestRevenue<void>(`/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function saveRevenueTarget(period: RevenuePeriod, targetAmount: string) {
  const { target } = await requestRevenue<{ target: RevenueTarget }>("/target", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ year: period.year, month: period.month, targetAmount }),
  });
  return target;
}
