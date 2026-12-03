"use client";

import type { RevenueEntry, RevenueFields, RevenueMonth, RevenuePeriod, RevenueTarget, RevenueYear, YearlyRevenueTarget, RevenueOption, RevenueOptionKind, RevenueOptions } from "@/lib/revenue";

async function requestRevenue<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api/revenue${path}`, { ...init, cache: "no-store" });
  if (!response.ok) throw new Error("Revenue request failed");
  return response.status === 204 ? undefined as T : response.json();
}

export function loadRevenueMonth(period: RevenuePeriod, signal?: AbortSignal) {
  return requestRevenue<RevenueMonth>(`?year=${period.year}&month=${period.month}`, { signal });
}

export function loadRevenueYear(year: number, signal?: AbortSignal) {
  return requestRevenue<RevenueYear>(`/year-target?year=${year}`, { signal });
}

export async function saveRevenueYearTarget(year: number, targetAmount: string) {
  const { target } = await requestRevenue<{ target: YearlyRevenueTarget }>("/year-target", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ year, targetAmount }),
  });
  return target;
}

export async function saveRevenueEntry(fields: RevenueFields & { otherChannelName?: string }, id?: string) {
  const { amount, description, entryDate, categoryId, channelId, otherChannelName } = fields;
  const { entry } = await requestRevenue<{ entry: RevenueEntry }>(id ? `/${encodeURIComponent(id)}` : "", {
    method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ amount, description, entryDate, categoryId, channelId, otherChannelName }),
  });
  return entry;
}

export async function loadRevenueOptions(signal?: AbortSignal): Promise<RevenueOptions> {
  const [categories, channels] = await Promise.all([
    requestRevenue<{ categories: RevenueOption[] }>("/categories", { signal }),
    requestRevenue<{ channels: RevenueOption[] }>("/channels", { signal }),
  ]);
  return { categories: categories.categories, channels: channels.channels };
}

export async function createRevenueOption(kind: RevenueOptionKind, name: string) {
  const { option } = await requestRevenue<{ option: RevenueOption }>(`/${kind}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
  });
  return option;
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
