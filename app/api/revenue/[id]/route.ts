import { parseRevenueFields } from "@/lib/revenue";
import { deleteRevenueEntryForUser, getRevenueEntryForUser, updateRevenueEntryForUser } from "@/services/revenue-repository";
import { isRevenueId, revenueBody, revenueNotFound, withRevenueUser } from "@/services/revenue-route-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(_request: Request, { params }: RouteContext<"/api/revenue/[id]">) {
  return withRevenueUser(async (userId) => {
    const { id } = await params;
    if (!isRevenueId(id)) return revenueNotFound();
    const entry = await getRevenueEntryForUser(userId, id);
    return entry ? Response.json({ entry }) : revenueNotFound();
  });
}

export async function PATCH(request: Request, { params }: RouteContext<"/api/revenue/[id]">) {
  return withRevenueUser(async (userId) => {
    const { id } = await params;
    if (!isRevenueId(id)) return revenueNotFound();
    const fields = parseRevenueFields(await revenueBody(request), false);
    const entry = await updateRevenueEntryForUser(userId, id, fields);
    return entry ? Response.json({ entry }) : revenueNotFound();
  });
}

export async function DELETE(_request: Request, { params }: RouteContext<"/api/revenue/[id]">) {
  return withRevenueUser(async (userId) => {
    const { id } = await params;
    if (!isRevenueId(id)) return revenueNotFound();
    return (await deleteRevenueEntryForUser(userId, id)) ? new Response(null, { status: 204 }) : revenueNotFound();
  });
}
