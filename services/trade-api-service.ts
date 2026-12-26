import type { TradeInput, TradeRecord, trackRecordStats, tradePnlStats } from "@/lib/trades";

export type TradeCollection = { trades: TradeRecord[]; stats: ReturnType<typeof trackRecordStats>; pnlStats: ReturnType<typeof tradePnlStats> };

export class TradeApiError extends Error {
  constructor(public code: string, public field?: string) { super(code); }
}

async function request(path = "", init?: RequestInit) {
  const response = await fetch(`/api/trades${path}`, { ...init, cache: "no-store" });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new TradeApiError(error?.error ?? "unavailable", error?.field);
  }
  return response;
}

export async function listTrades(signal?: AbortSignal): Promise<TradeCollection> {
  return (await request("", { signal })).json();
}

export async function saveTrade(input: TradeInput, id?: string): Promise<TradeRecord> {
  const response = await request(id ? `/${encodeURIComponent(id)}` : "", {
    method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  return (await response.json()).trade;
}

export async function deleteTrade(id: string) {
  await request(`/${encodeURIComponent(id)}`, { method: "DELETE" });
}
