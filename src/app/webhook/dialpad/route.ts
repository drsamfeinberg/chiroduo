import { handleDialpadWebhook } from "@/lib/relay";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  return handleDialpadWebhook(request);
}
