import "server-only";

import type { Prisma } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
import {
  defaultRevenueCategories, defaultRevenueChannels, normalizeRevenueOptionName,
  type RevenueOption,
} from "@/lib/revenue";

export function mapRevenueOption(row: RevenueOption): RevenueOption {
  return { id: row.id, name: row.name, defaultKey: row.defaultKey };
}

export async function ensureRevenueOptionsForUser(userId: string, prisma: Prisma.TransactionClient = getPrismaClient()) {
  const seed = (defaults: typeof defaultRevenueCategories) => defaults.map((option) => ({
    userId, defaultKey: option.defaultKey, ...normalizeRevenueOptionName(option.name),
  }));
  await prisma.revenueCategory.createMany({ data: seed(defaultRevenueCategories), skipDuplicates: true });
  await prisma.revenueChannel.createMany({ data: seed(defaultRevenueChannels), skipDuplicates: true });
}

export async function listRevenueCategoriesForUser(userId: string) {
  await ensureRevenueOptionsForUser(userId);
  const rows = await getPrismaClient().revenueCategory.findMany({ where: { userId }, orderBy: { name: "asc" } });
  return rows.map(mapRevenueOption);
}

export async function listRevenueChannelsForUser(userId: string) {
  await ensureRevenueOptionsForUser(userId);
  const rows = await getPrismaClient().revenueChannel.findMany({ where: { userId }, orderBy: { name: "asc" } });
  return rows.map(mapRevenueOption);
}

export async function createRevenueCategoryForUser(userId: string, value: unknown) {
  const data = normalizeRevenueOptionName(value);
  await ensureRevenueOptionsForUser(userId);
  const prisma = getPrismaClient();
  await prisma.revenueCategory.createMany({ data: [{ userId, ...data }], skipDuplicates: true });
  const row = await prisma.revenueCategory.findUnique({
    where: { userId_normalizedName: { userId, normalizedName: data.normalizedName } },
  });
  if (!row) throw new Error("Revenue option unavailable");
  return mapRevenueOption(row);
}

export async function createRevenueChannelForUser(userId: string, value: unknown) {
  const data = normalizeRevenueOptionName(value);
  await ensureRevenueOptionsForUser(userId);
  return findOrCreateRevenueChannel(getPrismaClient(), userId, data);
}

export async function findOrCreateRevenueChannel(
  prisma: Prisma.TransactionClient, userId: string, data: ReturnType<typeof normalizeRevenueOptionName>,
) {
  await prisma.revenueChannel.createMany({ data: [{ userId, ...data }], skipDuplicates: true });
  const row = await prisma.revenueChannel.findUnique({
    where: { userId_normalizedName: { userId, normalizedName: data.normalizedName } },
  });
  if (!row) throw new Error("Revenue option unavailable");
  return mapRevenueOption(row);
}
