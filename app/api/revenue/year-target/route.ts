import { normalizeRevenueAmount, parseRevenueYear } from "@/lib/revenue";
import { getRevenueYearForUser, saveRevenueYearTargetForUser } from "@/services/revenue-repository";
import { revenueBody, withRevenueUser } from "@/services/revenue-route-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withRevenueUser(async (userId) => {
    const year = parseRevenueYear(new URL(request.url).searchParams.get("year"));
    return Response.json(await getRevenueYearForUser(userId, year));
  });
}

export async function PUT(request: Request) {
  return withRevenueUser(async (userId) => {
    const body = await revenueBody(request);
    const year = parseRevenueYear(body.year);
    const amount = normalizeRevenueAmount(body.targetAmount, true);
    return Response.json({ target: await saveRevenueYearTargetForUser(userId, year, amount) });
  });
}
