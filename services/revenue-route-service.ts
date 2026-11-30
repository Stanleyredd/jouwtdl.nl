import "server-only";

import { getCurrentUser } from "@/lib/auth";
import { parseRevenuePeriod, RevenueOptionNotFoundError, RevenueValidationError } from "@/lib/revenue";

export async function withRevenueUser(action: (userId: string) => Promise<Response>) {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: "Log in om Omzet te gebruiken." }, { status: 401 });
    const response = await action(user.id);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    if (error instanceof RevenueOptionNotFoundError) return revenueNotFound();
    const invalid = error instanceof RevenueValidationError;
    return Response.json({
      error: invalid ? "Controleer bedrag, datum en overige velden." : "De omzet kon niet worden verwerkt. Probeer het opnieuw.",
    }, { status: invalid ? 400 : 500 });
  }
}

export function revenuePeriodFromUrl(request: Request) {
  const { searchParams } = new URL(request.url);
  return parseRevenuePeriod(searchParams.get("year"), searchParams.get("month"));
}

export async function revenueBody(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new RevenueValidationError("Invalid content type");
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new RevenueValidationError("Invalid body");
  return body as Record<string, unknown>;
}

export function isRevenueId(id: string) {
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
}

export function revenueNotFound() {
  return Response.json({ error: "Omzetregel niet gevonden." }, { status: 404 });
}
