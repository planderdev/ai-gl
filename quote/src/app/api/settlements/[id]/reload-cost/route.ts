import { decodeId, fail, json } from "@/lib/api";
import { reloadCost } from "@/lib/settlements/service";
import { totalsOf } from "@/lib/settlements/calc";
import { guard } from "../../guard";

/** 원가표에서 항목을 다시 가져온다. 직접 넣은 줄과 지급 정보는 남긴다 */
export const POST = guard(async (_req: Request, ctx: RouteContext<"/api/settlements/[id]/reload-cost">) => {
  const item = await reloadCost(decodeId((await ctx.params).id));
  return item ? json({ ...item, totals: totalsOf(item) }) : fail("not_found", 404);
});
