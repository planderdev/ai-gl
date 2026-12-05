import { decodeId, fail, json, parseBody } from "@/lib/api";
import { getSettlement, removeSettlement, updateSettlement, type SettlementPatch } from "@/lib/settlements/service";
import { totalsOf } from "@/lib/settlements/calc";
import { settlementPatchSchema } from "@/lib/schemas";
import { currentActor } from "@/lib/auth/access";
import { guard } from "../guard";

type Ctx = RouteContext<"/api/settlements/[id]">;
export const GET = guard(async (_req: Request, ctx: Ctx) => {
  const item = await getSettlement(decodeId((await ctx.params).id));
  return item ? json({ ...item, totals: totalsOf(item) }) : fail("not_found", 404);
});
/**
 * 보낸 칸만 고친다. 확정된 정산은 입금·지급 정보만, 마감된 정산은 마감취소만 받는다. 단계를 바꾸는 요청은 관리자만 한다(아니면 403). 지출결의서에 묶인 줄을 빼고 보내면 409.
 * 줄을 지급완료로 바꾸는 저장과 지급완료된 줄을 뺀 저장도 관리자만(403) — 관리자가 아닌 계정의 저장은 이미 지급완료인 줄의 지급 상태·요청일·지급일을 바꾸지 않는다 */
export const PATCH = guard(async (req: Request, ctx: Ctx) => {
  const r = await parseBody(req, settlementPatchSchema);
  if ("error" in r) return r.error;
  const item = await updateSettlement(decodeId((await ctx.params).id), r.data as SettlementPatch, await currentActor());
  return item ? json({ ...item, totals: totalsOf(item) }) : fail("not_found", 404);
});
/** 마감된 정산과 지출결의서에 묶인 줄이 있는 정산은 지우지 않는다(409). 확정된 정산과 지급완료된 줄이 있는 정산은 관리자만 지운다(403) */
export const DELETE = guard(async (_req: Request, ctx: Ctx) => ((await removeSettlement(decodeId((await ctx.params).id), await currentActor())) ? json({ ok: true }) : fail("not_found", 404)));
