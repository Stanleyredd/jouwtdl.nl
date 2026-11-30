import { createRevenueChannelForUser, listRevenueChannelsForUser } from "@/services/revenue-option-repository";
import { revenueBody, withRevenueUser } from "@/services/revenue-route-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return withRevenueUser(async (userId) => Response.json({ channels: await listRevenueChannelsForUser(userId) }));
}

export async function POST(request: Request) {
  return withRevenueUser(async (userId) =>
    Response.json({ option: await createRevenueChannelForUser(userId, (await revenueBody(request)).name) }, { status: 201 }),
  );
}
