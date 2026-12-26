import "server-only";

import { Prisma, type Trade } from "@prisma/client";
import { getPrismaClient } from "@/lib/prisma";
import { parseTrade, tradeMetrics, tradePnlStats, trackRecordStats, type TradeInput } from "@/lib/trades";

function tradeInput(row: Trade): TradeInput {
  const { h1, meanReversion, correctEntry, correctStop, correctTarget } = row;
  return {
    tradeDate: row.tradeDate.toISOString().slice(0, 10),
    tradeTime: row.tradeTime.toISOString().slice(11, 16),
    pair: row.pair, entryOrderType: row.entryOrderType, rules: { h1, meanReversion, correctEntry, correctStop, correctTarget },
    averageEntry: row.averageEntry.toFixed(), stopLoss: row.stopLoss.toFixed(),
    averageExit: row.averageExit?.toFixed() ?? null, risk: row.risk.toFixed(),
    expectedLoss: row.expectedLoss.toFixed(), realisedLoss: row.realisedLoss?.toFixed() ?? null,
    realisedPnlUsdt: row.realisedPnlUsdt?.toFixed() ?? null, size: row.size.toFixed(),
  };
}

function toRecord(row: Trade) {
  const input = tradeInput(row);
  return { ...input, ...tradeMetrics(input), id: row.id, tradeNumber: row.tradeNumber };
}

function tradeData({ tradeDate, tradeTime, rules, ...fields }: TradeInput) {
  return {
    ...fields, ...rules,
    tradeDate: new Date(`${tradeDate}T00:00:00Z`),
    tradeTime: new Date(`1970-01-01T${tradeTime}:00Z`),
  } satisfies Prisma.TradeUpdateManyMutationInput;
}

export async function listTradesForUser(userId: string) {
  const trades = (await getPrismaClient().trade.findMany({
    where: { userId }, orderBy: [{ tradeDate: "desc" }, { tradeTime: "desc" }, { tradeNumber: "desc" }],
  })).map(toRecord);
  return { trades, stats: trackRecordStats(trades), pnlStats: tradePnlStats(trades) };
}

export async function getTradeForUser(userId: string, id: string) {
  const row = await getPrismaClient().trade.findUnique({ where: { id_userId: { id, userId } } });
  return row ? toRecord(row) : null;
}

export async function createTradeForUser(userId: string, raw: Record<string, unknown>) {
  const data = tradeData(parseTrade(raw));
  return getPrismaClient().$transaction(async (prisma) => {
    // The upsert serializes numbering per profile and rolls back if creation fails.
    const [counter] = await prisma.$queryRaw<{ last_number: number }[]>`
      INSERT INTO "trade_counters" ("user_id", "last_number") VALUES (${userId}::uuid, 1)
      ON CONFLICT ("user_id") DO UPDATE SET "last_number" = "trade_counters"."last_number" + 1
      RETURNING "last_number"
    `;
    return toRecord(await prisma.trade.create({ data: { ...data, userId, tradeNumber: counter.last_number } }));
  });
}

export async function updateTradeForUser(userId: string, id: string, raw: Record<string, unknown>) {
  return getPrismaClient().$transaction(async (prisma) => {
    // Partial updates validate against the latest committed values, not a stale snapshot.
    const [locked] = await prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "trades" WHERE "id" = ${id}::uuid AND "user_id" = ${userId}::uuid FOR UPDATE
    `;
    if (!locked) return null;
    const where = { id_userId: { id, userId } };
    const current = await prisma.trade.findUniqueOrThrow({ where });
    const data = tradeData(parseTrade(raw, tradeInput(current)));
    return toRecord(await prisma.trade.update({ where, data }));
  });
}

export async function deleteTradeForUser(userId: string, id: string) {
  const { count } = await getPrismaClient().trade.deleteMany({ where: { id, userId } });
  return count === 1;
}
