import { createTradeForUser, listTradesForUser } from "@/services/trade-repository";
import { tradeBody, withTradeUser } from "@/services/trade-route-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return withTradeUser(async (userId) => Response.json(await listTradesForUser(userId)));
}

export function POST(request: Request) {
  return withTradeUser(async (userId) => Response.json({
    trade: await createTradeForUser(userId, await tradeBody(request)),
  }, { status: 201 }));
}
