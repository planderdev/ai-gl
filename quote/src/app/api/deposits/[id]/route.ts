import { decodeId, fail, json, parseBody } from "@/lib/api";
import { removeDeposit, updateDeposit } from "@/lib/deposits/service";
import { depositPatchSchema } from "@/lib/schemas";
import { guard } from "../../expenses/guard";

/** 입금 고치기(보낸 칸만). 입금일 · 입금자 · 금액을 바꿔 다른 입금과 같아지면 409 + 이유 + `duplicate`(같은 입금의 건수), `allowDuplicate: true` 로 다시 보내면 고친다 */
export const PATCH = guard(async (req: Request, ctx: RouteContext<"/api/deposits/[id]">) => {
  const r = await parseBody(req, depositPatchSchema);
  if ("error" in r) return r.error;
  const { allowDuplicate, ...patch } = r.data;
  const saved = await updateDeposit(decodeId((await ctx.params).id), patch, { allowDuplicate });
  return saved ? json(saved) : fail("not_found", 404);
});
export const DELETE = guard(async (_req: Request, ctx: RouteContext<"/api/deposits/[id]">) => ((await removeDeposit(decodeId((await ctx.params).id))) ? json({ ok: true }) : fail("not_found", 404)));
