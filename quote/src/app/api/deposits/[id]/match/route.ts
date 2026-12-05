import { decodeId, fail, json, parseBody } from "@/lib/api";
import { matchDeposit, unmatchDeposit } from "@/lib/deposits/service";
import { depositMatchSchema } from "@/lib/schemas";
import { guard } from "../../../expenses/guard";

/** 입금을 정산에 연결 → 그 정산의 입금 내역에 한 줄이 생긴다 */
export const POST = guard(async (req: Request, ctx: RouteContext<"/api/deposits/[id]/match">) => {
  const r = await parseBody(req, depositMatchSchema);
  if ("error" in r) return r.error;
  const saved = await matchDeposit(decodeId((await ctx.params).id), r.data.matches);
  return saved ? json(saved) : fail("not_found", 404);
});
/** 연결 풀기. ?receipt= 를 주면 그 한 건만 */
export const DELETE = guard(async (req: Request, ctx: RouteContext<"/api/deposits/[id]/match">) => {
  const saved = await unmatchDeposit(decodeId((await ctx.params).id), new URL(req.url).searchParams.get("receipt") ?? undefined);
  return saved ? json(saved) : fail("not_found", 404);
});
