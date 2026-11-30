"use client";

import { useEffect, useState } from "react";
import type { RevenueOption, RevenueOptionKind, RevenueOptions } from "@/lib/revenue";
import { loadRevenueOptions } from "@/services/revenue-api-service";

export function useRevenueOptions() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; data: RevenueOptions | null; error: boolean } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    loadRevenueOptions(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ attempt, data, error: false }); },
      () => { if (!controller.signal.aborted) setResult({ attempt, data: null, error: true }); },
    );
    return () => controller.abort();
  }, [attempt]);
  return {
    data: result?.attempt === attempt ? result.data : null,
    error: result?.attempt === attempt && result.error,
    reload: () => setAttempt((value) => value + 1),
    add: (kind: RevenueOptionKind, option: RevenueOption) => setResult((current) => {
      if (!current?.data) return current;
      return {
        ...current,
        data: { ...current.data, [kind]: [...current.data[kind].filter((item) => item.id !== option.id), option] },
      };
    }),
  };
}
