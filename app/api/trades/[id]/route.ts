import { deleteTradeForUser, getTradeForUser, updateTradeForUser } from "@/services/trade-repository";
import { isTradeId, tradeBody, tradeNotFound, withTradeUser } from "@/services/trade-route-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(_request: Request, { params }: RouteContext<"/api/trades/[id]">) {
  return withTradeUser(async (userId) => {
    const { id } = await params;
    const trade = isTradeId(id) ? await getTradeForUser(userId, id) : null;
    return trade ? Response.json({ trade }) : tradeNotFound();
  });
}

export function PATCH(request: Request, { params }: RouteContext<"/api/trades/[id]">) {
  return withTradeUser(async (userId) => {
    const { id } = await params;
    if (!isTradeId(id)) return tradeNotFound();
    const trade = await updateTradeForUser(userId, id, await tradeBody(request));
    return trade ? Response.json({ trade }) : tradeNotFound();
  });
}

export function DELETE(_request: Request, { params }: RouteContext<"/api/trades/[id]">) {
  return withTradeUser(async (userId) => {
    const { id } = await params;
    return isTradeId(id) && await deleteTradeForUser(userId, id) ?
      new Response(null, { status: 204 }) : tradeNotFound();
  });
}
