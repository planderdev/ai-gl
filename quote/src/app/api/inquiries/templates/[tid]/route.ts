import { decodeId, json } from "@/lib/api";
import { withFlow } from "@/lib/inquiries/flow-api";
import { listTemplates, removeTemplate } from "@/lib/inquiries/flow-service";

export const DELETE = withFlow(async (_req: Request, ctx: RouteContext<"/api/inquiries/templates/[tid]">) => {
  await removeTemplate(decodeId((await ctx.params).tid));
  return json({ items: await listTemplates() });
});
