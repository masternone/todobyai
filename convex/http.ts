import { httpRouter } from "convex/server";
import { Webhook } from "standardwebhooks";
import { internal } from "./_generated/api";
import { env, httpAction } from "./_generated/server";

const http = httpRouter();

http.route({
  path: "/clerk/webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = env.CLERK_WEBHOOK_SIGNING_SECRET;
    if (!secret) return new Response(null, { status: 503 });
    const verifier = new Webhook(secret);
    const body = new Uint8Array(await request.arrayBuffer());
    let event: unknown;
    try {
      event = verifier.verify(body, {
        "webhook-id": request.headers.get("svix-id") ?? "",
        "webhook-timestamp": request.headers.get("svix-timestamp") ?? "",
        "webhook-signature": request.headers.get("svix-signature") ?? "",
      });
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!event || typeof event !== "object" || !("type" in event) || typeof event.type !== "string")
      return new Response(null, { status: 400 });
    if (event.type === "user.deleted") {
      const data = "data" in event && event.data;
      if (
        !data ||
        typeof data !== "object" ||
        !("id" in data) ||
        typeof data.id !== "string" ||
        !data.id.trim()
      )
        return new Response(null, { status: 400 });
      await ctx.runMutation(internal.identityLifecycle.recordDeletion, { clerkUserId: data.id });
    }
    return new Response(null, { status: 204 });
  }),
});

export default http;
