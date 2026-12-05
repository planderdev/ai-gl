import { decodeId, fail, json, parseBody } from "@/lib/api";
import { removeVoucher, updateVoucher } from "@/lib/expenses/service";
import { voucherPatchSchema } from "@/lib/schemas";
import { guard } from "../guard";

export const PATCH = guard(async (req: Request, ctx: RouteContext<"/api/expenses/[id]">) => {
  const r = await parseBody(req, voucherPatchSchema);
  if ("error" in r) return r.error;
  // 지우려고 비워 보낸 칸("" · null)은 빈 값으로 저장한다(서비스의 tidy 가 칸을 없앤다)
  const patch = Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, v === null ? "" : v]));
  const saved = await updateVoucher(decodeId((await ctx.params).id), patch);
  return saved ? json(saved) : fail("not_found", 404);
});
export const DELETE = guard(async (_req: Request, ctx: RouteContext<"/api/expenses/[id]">) => ((await removeVoucher(decodeId((await ctx.params).id))) ? json({ ok: true }) : fail("not_found", 404)));
