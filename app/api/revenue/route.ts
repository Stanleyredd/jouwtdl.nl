import { parseRevenueFields, RevenueValidationError } from "@/lib/revenue";
import { createRevenueEntryForUser, getRevenueMonthForUser } from "@/services/revenue-repository";
import { revenueBody, revenuePeriodFromUrl, withRevenueUser } from "@/services/revenue-route-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  return withRevenueUser(async (userId) =>
    Response.json(await getRevenueMonthForUser(userId, revenuePeriodFromUrl(request))),
  );
}

export async function POST(request: Request) {
  return withRevenueUser(async (userId) => {
    const fields = parseRevenueFields(await revenueBody(request), true);
    if (fields.amount === undefined || !fields.description || !fields.entryDate) {
      throw new RevenueValidationError("Invalid payload");
    }
    const entry = await createRevenueEntryForUser(userId, { ...fields, amount: fields.amount,
      description: fields.description, entryDate: fields.entryDate, category: fields.category ?? "other" });
    return Response.json({ entry }, { status: 201 });
  });
}
