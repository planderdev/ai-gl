import { decodeId, fail, json } from "@/lib/api";
import { reloadCost } from "@/lib/settlements/service";
import { totalsOf } from "@/lib/settlements/calc";
import { currentActor } from "@/lib/auth/access";
import { guard } from "../../guard";

/**
 * 여행상품에서 항목을 다시 가져온다. 직접 넣은 줄과 지급 정보는 남기고, 같은 줄은 줄 id 도 그대로 둔다. 지출결의서에 묶인 줄이 새 원가에 없으면 409.
 * 지급완료된 줄이 새 원가에 없어 빠지게 되면 관리자만 할 수 있다(아니면 403)
 */
export const POST = guard(async (_req: Request, ctx: RouteContext<"/api/settlements/[id]/reload-cost">) => {
  const item = await reloadCost(decodeId((await ctx.params).id), await currentActor());
  return item ? json({ ...item, totals: totalsOf(item) }) : fail("not_found", 404);
});
