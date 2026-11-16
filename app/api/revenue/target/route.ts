import { normalizeRevenueAmount, parseRevenuePeriod } from "@/lib/revenue";
import { getRevenueTargetForUser, saveRevenueTargetForUser } from "@/services/revenue-repository";
import { revenueBody, revenuePeriodFromUrl, withRevenueUser } from "@/services/revenue-route-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withRevenueUser(async (userId) =>
    Response.json({ target: await getRevenueTargetForUser(userId, revenuePeriodFromUrl(request)) }),
  );
}

export async function PUT(request: Request) {
  return withRevenueUser(async (userId) => {
    const body = await revenueBody(request);
    const period = parseRevenuePeriod(body.year, body.month);
    const amount = normalizeRevenueAmount(body.targetAmount, true);
    return Response.json({ target: await saveRevenueTargetForUser(userId, period, amount) });
  });
}
