import "server-only";

import { getCurrentUser } from "@/lib/auth";
import { TradeValidationError } from "@/lib/trades";

function errorResponse(status: number, error: string, field?: string) {
  return Response.json({ error, ...(field ? { field } : {}) }, {
    status, headers: { "Cache-Control": "private, no-store" },
  });
}

export async function withTradeUser(action: (userId: string) => Promise<Response>) {
  try {
    const user = await getCurrentUser();
    if (!user) return errorResponse(401, "unauthenticated");
    const response = await action(user.id);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    if (error instanceof TradeValidationError) return errorResponse(400, error.code, error.field);
    return errorResponse(500, "unavailable");
  }
}

export async function tradeBody(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new TradeValidationError("body");
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new TradeValidationError("body");
  return body as Record<string, unknown>;
}

export function isTradeId(id: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) && id.length === 36;
}

export function tradeNotFound() {
  return errorResponse(404, "notFound");
}
