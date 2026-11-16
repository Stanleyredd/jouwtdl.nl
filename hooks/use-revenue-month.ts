"use client";

import { useEffect, useState } from "react";
import { currentRevenueDate, type RevenueMonth, type RevenuePeriod, type RevenueYear } from "@/lib/revenue";
import { loadRevenueMonth, loadRevenueYear } from "@/services/revenue-api-service";

export function useCurrentRevenueDate() {
  const [date, setDate] = useState(currentRevenueDate);
  useEffect(() => {
    const timer = window.setInterval(() => setDate(currentRevenueDate()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  return date;
}

export function useRevenueMonth({ year, month }: RevenuePeriod) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: RevenueMonth | null; error: boolean } | null>(null);
  const key = `${year}-${month}-${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    loadRevenueMonth({ year, month }, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ key, data, error: false }); },
      () => { if (!controller.signal.aborted) setResult({ key, data: null, error: true }); },
    );
    return () => controller.abort();
  }, [year, month, key]);
  return {
    data: result?.key === key ? result.data : null,
    error: result?.key === key && result.error,
    reload: () => setAttempt((current) => current + 1),
  };
}

export function useRevenueYear(year: number) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: RevenueYear | null; error: boolean } | null>(null);
  const key = `${year}-${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    loadRevenueYear(year, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ key, data, error: false }); },
      () => { if (!controller.signal.aborted) setResult({ key, data: null, error: true }); },
    );
    return () => controller.abort();
  }, [year, key]);
  return {
    data: result?.key === key ? result.data : null,
    error: result?.key === key && result.error,
    reload: () => setAttempt((current) => current + 1),
  };
}
