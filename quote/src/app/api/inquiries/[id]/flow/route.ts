import { decodeId, fail, json, parseBody } from "@/lib/api";
import { currentActor } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { withFlow } from "@/lib/inquiries/flow-api";
import { addPayment, forRole, issueQuote, loadFlow, moveStage, saveFlow, saveLocalCare, setPayment } from "@/lib/inquiries/flow-service";
import { getInquiry } from "@/lib/inquiries/service";
import { flowActionSchema, flowBodySchema } from "@/lib/schemas";

type Ctx = RouteContext<"/api/inquiries/[id]/flow">;
/** 응답은 늘 같은 모양: 문의 + 역할에 맞게 가린 진행 기록 */
async function reply(id: string) {
  const [inquiry, actor] = await Promise.all([getInquiry(id), currentActor()]);
  if (!inquiry) return fail("not_found", 404);
  const { flow, saved } = await loadFlow(inquiry, todayKst());
  return json({ inquiry, flow: forRole(flow, actor?.role), saved });
}
export const GET = withFlow(async (_req: Request, ctx: Ctx) => reply(decodeId((await ctx.params).id)));
/** 진행 화면의 저장(견적 · 일정 · 수배 체크 · 일정표 · 담당자). 결제 · 발행 기록 · 현지 케어비는 받지 않는다 */
export const PUT = withFlow(async (req: Request, ctx: Ctx) => {
  const id = decodeId((await ctx.params).id);
  const r = await parseBody(req, flowBodySchema);
  if ("error" in r) return r.error;
  const { expect, ...body } = r.data;
  await saveFlow(id, body, { expect, actor: await currentActor(), today: todayKst() });
  return reply(id);
});
/** 동작: 견적서 발행 · 단계 넘기기(강제 포함) · 결제 요청 · 결제 상태 · 현지 케어비 */
export const POST = withFlow(async (req: Request, ctx: Ctx) => {
  const id = decodeId((await ctx.params).id);
  const r = await parseBody(req, flowActionSchema);
  if ("error" in r) return r.error;
  const a = r.data, actor = await currentActor(), today = todayKst();
  if (a.action === "issue-quote") await issueQuote(id, actor, today);
  else if (a.action === "stage") await moveStage(id, { to: a.to, consult: a.consult, force: a.force, note: a.note }, actor, today);
  else if (a.action === "pay-add") await addPayment(id, { kind: a.kind, method: a.method, amount: a.amount, dueDate: a.dueDate, link: a.link, memo: a.memo }, actor, today);
  else if (a.action === "pay-set") await setPayment(id, a.paymentId, { status: a.status, paidDate: a.paidDate, dueDate: a.dueDate, link: a.link, memo: a.memo }, actor, today);
  else await saveLocalCare(id, { perPerson: a.perPerson, people: a.people, collected: a.collected, memo: a.memo }, actor, today);
  return reply(id);
});
