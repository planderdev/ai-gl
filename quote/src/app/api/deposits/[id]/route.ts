import { decodeId, fail, json, parseBody } from "@/lib/api";
import { removeDeposit, updateDeposit } from "@/lib/deposits/service";
import { depositPatchSchema } from "@/lib/schemas";
import { guard } from "../../expenses/guard";

export const PATCH = guard(async (req: Request, ctx: RouteContext<"/api/deposits/[id]">) => {
  const r = await parseBody(req, depositPatchSchema);
  if ("error" in r) return r.error;
  const saved = await updateDeposit(decodeId((await ctx.params).id), r.data);
  return saved ? json(saved) : fail("not_found", 404);
});
export const DELETE = guard(async (_req: Request, ctx: RouteContext<"/api/deposits/[id]">) => ((await removeDeposit(decodeId((await ctx.params).id))) ? json({ ok: true }) : fail("not_found", 404)));
