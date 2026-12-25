import { getRelayConfigStatus } from "@/lib/config";
import { logOperational } from "@/lib/log";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const body = {
    ok: true,
    configured: getRelayConfigStatus(),
  };
  logOperational("/health", 200);
  return Response.json(body, {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}
