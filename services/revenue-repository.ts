import "server-only";

import { Prisma, type RevenueEntry as EntryRow, type MonthlyRevenueTarget as TargetRow, type YearlyRevenueTarget as YearTargetRow } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
import {
  normalizeRevenueAmount, parseRevenueDate, parseRevenuePeriod, parseRevenueYear,
  type RevenueFields, type RevenueMonth, type RevenuePeriod, type RevenueYear,
} from "@/lib/revenue";

function mapEntry(row: EntryRow) {
  return {
    id: row.id, amount: row.amount.toFixed(2), description: row.description,
    category: row.category, entryDate: row.entryDate.toISOString().slice(0, 10),
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

function mapTarget(row: TargetRow) {
  return {
    id: row.id, year: row.year, month: row.month, targetAmount: row.targetAmount.toFixed(2),
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

function mapYearTarget(row: YearTargetRow) {
  return {
    id: row.id, year: row.year, targetAmount: row.targetAmount.toFixed(2),
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getRevenueYearForUser(userId: string, value: number): Promise<RevenueYear> {
  const year = parseRevenueYear(value);
  const prisma = getPrismaClient();
  const [aggregate, target] = await prisma.$transaction([
    prisma.revenueEntry.aggregate({
      where: { userId, entryDate: {
        gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)),
      } },
      _sum: { amount: true },
    }),
    prisma.yearlyRevenueTarget.findUnique({ where: { userId_year: { userId, year } } }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const total = aggregate._sum.amount ?? new Prisma.Decimal(0);
  return {
    year, target: target ? mapYearTarget(target) : null, total: total.toFixed(2),
    remaining: target ? Prisma.Decimal.max(target.targetAmount.minus(total), 0).toFixed(2) : null,
    percentage: target ? total.div(target.targetAmount).times(100).toFixed(1) : null,
  };
}

export async function saveRevenueYearTargetForUser(userId: string, value: number, amount: string) {
  const year = parseRevenueYear(value);
  const targetAmount = new Prisma.Decimal(normalizeRevenueAmount(amount, true));
  return mapYearTarget(await getPrismaClient().yearlyRevenueTarget.upsert({
    where: { userId_year: { userId, year } },
    create: { userId, year, targetAmount },
    update: { targetAmount },
  }));
}

export async function getRevenueMonthForUser(userId: string, period: RevenuePeriod): Promise<RevenueMonth> {
  const { year, month } = parseRevenuePeriod(period.year, period.month);
  const where = {
    userId,
    entryDate: { gte: new Date(Date.UTC(year, month - 1, 1)), lt: new Date(Date.UTC(year, month, 1)) },
  };
  const [entries, aggregate, target] = await getPrismaClient().$transaction([
    getPrismaClient().revenueEntry.findMany({
      where, orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    }),
    getPrismaClient().revenueEntry.aggregate({ where, _sum: { amount: true } }),
    getPrismaClient().monthlyRevenueTarget.findUnique({ where: { userId_year_month: { userId, year, month } } }),
  ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const total = aggregate._sum.amount ?? new Prisma.Decimal(0);
  return {
    year, month, entries: entries.map(mapEntry), target: target ? mapTarget(target) : null,
    total: total.toFixed(2),
    remaining: target ? Prisma.Decimal.max(target.targetAmount.minus(total), 0).toFixed(2) : null,
    // Keep the percentage as decimal text too; only the CSS bar is clamped by the UI.
    percentage: target ? total.div(target.targetAmount).times(100).toFixed(0) : null,
  };
}

export async function getRevenueTargetForUser(userId: string, period: RevenuePeriod) {
  const { year, month } = parseRevenuePeriod(period.year, period.month);
  const target = await getPrismaClient().monthlyRevenueTarget.findUnique({
    where: { userId_year_month: { userId, year, month } },
  });
  return target ? mapTarget(target) : null;
}

export async function saveRevenueTargetForUser(userId: string, period: RevenuePeriod, value: string) {
  const { year, month } = parseRevenuePeriod(period.year, period.month);
  const targetAmount = new Prisma.Decimal(normalizeRevenueAmount(value, true));
  const target = await getPrismaClient().monthlyRevenueTarget.upsert({
    where: { userId_year_month: { userId, year, month } },
    create: { userId, year, month, targetAmount },
    update: { targetAmount },
  });
  return mapTarget(target);
}

export async function getRevenueEntryForUser(userId: string, id: string) {
  const row = await getPrismaClient().revenueEntry.findUnique({ where: { id_userId: { id, userId } } });
  return row ? mapEntry(row) : null;
}

export async function createRevenueEntryForUser(userId: string, fields: RevenueFields) {
  const row = await getPrismaClient().revenueEntry.create({
    data: {
      userId, description: fields.description, category: fields.category,
      amount: new Prisma.Decimal(normalizeRevenueAmount(fields.amount)), entryDate: parseRevenueDate(fields.entryDate),
    },
  });
  return mapEntry(row);
}

export async function updateRevenueEntryForUser(userId: string, id: string, fields: Partial<RevenueFields>) {
  const [row] = await getPrismaClient().revenueEntry.updateManyAndReturn({
    where: { id, userId },
    data: {
      description: fields.description, category: fields.category,
      ...(fields.amount !== undefined ? { amount: new Prisma.Decimal(normalizeRevenueAmount(fields.amount)) } : {}),
      ...(fields.entryDate !== undefined ? { entryDate: parseRevenueDate(fields.entryDate) } : {}),
    },
  });
  return row ? mapEntry(row) : null;
}

export async function deleteRevenueEntryForUser(userId: string, id: string) {
  const { count } = await getPrismaClient().revenueEntry.deleteMany({ where: { id, userId } });
  return count === 1;
}
