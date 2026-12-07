import { decodeId, fail, json, parseBody } from "@/lib/api";
import { currentActor } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { withFlow } from "@/lib/inquiries/flow-api";
import { moveStage, removeFlow } from "@/lib/inquiries/flow-service";
import { getInquiry, removeInquiry, updateInquiry } from "@/lib/inquiries/service";
import { inquiryPatchSchema } from "@/lib/schemas";
import type { Inquiry } from "@/types";

export const GET = withFlow(async (_req: Request, ctx: RouteContext<"/api/inquiries/[id]">) => {
  const item = await getInquiry(decodeId((await ctx.params).id));
  return item ? json(item) : fail("not_found", 404);
});
/**
 * 보낸 칸만 고친다. 단계(status · consult)는 `moveStage` 로 넘긴다 — 조건이 남아 있으면 409 + reasons 를 돌려주고 다른 칸도 저장하지 않는다(`force: true` 로 다시 보내면 강제로 넘긴다).
 * 출발 확정 내용만 적어 보내면(상태를 따로 보내지 않고) 구두로 확정한 것으로 보고 출발 확정으로 강제로 넘긴다.
 */
export const PATCH = withFlow(async (req: Request, ctx: RouteContext<"/api/inquiries/[id]">) => {
  const id = decodeId((await ctx.params).id);
  const r = await parseBody(req, inquiryPatchSchema);
  if ("error" in r) return r.error;
  const { force, status, consult, ...rest } = r.data;
  const patch = { ...rest } as Partial<Inquiry>;
  const verbal = !!patch.confirmText && status === undefined;
  if (status !== undefined || consult !== undefined || verbal) {
    const cur = await getInquiry(id);
    if (!cur) return fail("not_found", 404);
    await moveStage(id, { to: verbal ? "confirmed" : status ?? cur.status, consult, force: !!force || verbal, note: verbal ? "출발 확정 내용 입력" : undefined }, await currentActor(), todayKst());
  }
  const item = Object.keys(patch).length ? await updateInquiry(id, patch) : await getInquiry(id);
  return item ? json(item) : fail("not_found", 404);
});
/** 문의를 지우면 그 문의의 진행 기록(견적 · 결제 · 일정)도 함께 지운다 */
export const DELETE = withFlow(async (_req: Request, ctx: RouteContext<"/api/inquiries/[id]">) => {
  const id = decodeId((await ctx.params).id);
  if (!(await removeInquiry(id))) return fail("not_found", 404);
  await removeFlow(id).catch((e) => console.error("[inquiries] 진행 기록을 지우지 못했습니다", e instanceof Error ? e.message : e));
  return json({ ok: true });
});
