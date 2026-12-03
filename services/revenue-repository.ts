import "server-only";

import { Prisma, type MonthlyRevenueTarget as TargetRow, type YearlyRevenueTarget as YearTargetRow } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
import {
  normalizeRevenueAmount, parseRevenueDate, parseRevenuePeriod, parseRevenueYear,
  legacyRevenueCategories, normalizeRevenueOptionName, RevenueOptionNotFoundError, RevenueValidationError,
  type RevenueEntryInput, type RevenueFields, type RevenueMonth, type RevenuePeriod, type RevenueYear,
} from "@/lib/revenue";
import { ensureRevenueOptionsForUser, findOrCreateRevenueChannel, mapRevenueOption } from "@/services/revenue-option-repository";

const entryInclude = { category: true, channel: true } satisfies Prisma.RevenueEntryInclude;
type EntryRow = Prisma.RevenueEntryGetPayload<{ include: typeof entryInclude }>;

function mapEntry(row: EntryRow) {
  return {
    id: row.id, amount: row.amount.toFixed(2), description: row.description,
    categoryId: row.categoryId, channelId: row.channelId,
    category: mapRevenueOption(row.category), channel: mapRevenueOption(row.channel),
    entryDate: row.entryDate.toISOString().slice(0, 10),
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
      where, include: entryInclude, orderBy: [{ entryDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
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
  const row = await getPrismaClient().revenueEntry.findUnique({ where: { id_userId: { id, userId } }, include: entryInclude });
  return row ? mapEntry(row) : null;
}

async function revenueLinks(
  prisma: Prisma.TransactionClient, userId: string, fields: RevenueEntryInput, creating: boolean,
  existingChannelId?: string,
) {
  const links: { categoryId?: string; channelId?: string; legacyCategory?: (typeof legacyRevenueCategories)[number] } = {};
  if (creating || fields.categoryId !== undefined || fields.legacyCategory !== undefined) {
    const category = await prisma.revenueCategory.findUnique({
      where: fields.categoryId
        ? { id_userId: { id: fields.categoryId, userId } }
        : { userId_defaultKey: { userId, defaultKey: fields.legacyCategory ?? "other" } },
    });
    if (!category) throw new RevenueOptionNotFoundError();
    links.categoryId = category.id;
    links.legacyCategory = legacyRevenueCategories.find((key) => key === category.defaultKey) ?? "other";
  }
  if (creating || fields.channelId !== undefined || fields.otherChannelName !== undefined) {
    const selectedChannelId = fields.channelId ?? existingChannelId;
    const channel = await prisma.revenueChannel.findUnique({
      where: selectedChannelId
        ? { id_userId: { id: selectedChannelId, userId } }
        : { userId_defaultKey: { userId, defaultKey: "other" } },
    });
    if (!channel) throw new RevenueOptionNotFoundError();
    if (fields.otherChannelName !== undefined) {
      if (channel.defaultKey !== "other") throw new RevenueValidationError("Custom name requires Other");
      links.channelId = (await findOrCreateRevenueChannel(
        prisma, userId, normalizeRevenueOptionName(fields.otherChannelName),
      )).id;
    } else {
      links.channelId = channel.id;
    }
  }
  return links;
}

export async function createRevenueEntryForUser(
  userId: string, fields: RevenueEntryInput & Pick<RevenueFields, "amount" | "description" | "entryDate">,
) {
  return getPrismaClient().$transaction(async (prisma) => {
    await ensureRevenueOptionsForUser(userId, prisma);
    const links = await revenueLinks(prisma, userId, fields, true);
    if (!links.categoryId || !links.channelId) throw new RevenueOptionNotFoundError();
    return mapEntry(await prisma.revenueEntry.create({
      data: {
        userId, description: fields.description, ...links,
        categoryId: links.categoryId, channelId: links.channelId,
        amount: new Prisma.Decimal(normalizeRevenueAmount(fields.amount)), entryDate: parseRevenueDate(fields.entryDate),
      },
      include: entryInclude,
    }));
  });
}

export async function updateRevenueEntryForUser(userId: string, id: string, fields: RevenueEntryInput) {
  return getPrismaClient().$transaction(async (prisma) => {
    const existing = await prisma.revenueEntry.findUnique({ where: { id_userId: { id, userId } } });
    if (!existing) return null;
    if (fields.legacyCategory !== undefined) await ensureRevenueOptionsForUser(userId, prisma);
    const links = await revenueLinks(prisma, userId, fields, false, existing.channelId);
    const [row] = await prisma.revenueEntry.updateManyAndReturn({
      where: { id, userId },
      data: {
        description: fields.description, ...links,
        ...(fields.amount !== undefined ? { amount: new Prisma.Decimal(normalizeRevenueAmount(fields.amount)) } : {}),
        ...(fields.entryDate !== undefined ? { entryDate: parseRevenueDate(fields.entryDate) } : {}),
      },
      include: entryInclude,
    });
    return row ? mapEntry(row) : null;
  });
}

export async function deleteRevenueEntryForUser(userId: string, id: string) {
  const { count } = await getPrismaClient().revenueEntry.deleteMany({ where: { id, userId } });
  return count === 1;
}
