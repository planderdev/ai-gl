import { fail, handle, json } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { actionSchema, refusalText, runAction } from "@/lib/agent/actions";
import { agentStatus } from "@/lib/agent/llm";
import { todayKst } from "@/lib/crawler/airseoul";

/**
 * 승인 카드의 ‘승인하고 실행’. 담당자가 누른 요청만 온다(AI 는 이 주소를 부르지 못한다 — 서버의 대화 루프에는 실행 도구가 없다).
 * 받은 값은 처음부터 다시 검사하고, 문의 진행의 서비스 함수로 실행한다(단계 조건 · 금액 한도 · 수배 잠금 · 이력이 화면과 같다). AI 채팅이 닫혀 있으면 이 주소도 닫혀 있다.
 */
export const POST = handle(async (req: Request) => {
  const actor = await requireSession("에이전트가 제안한 일의 실행은");
  const status = await agentStatus();
  if (!status.on || !status.keyed) return fail("AI 채팅이 닫혀 있습니다.", 404);
  const body = (await req.json().catch(() => null)) as { action?: unknown } | null;
  const parsed = actionSchema.safeParse(body?.action);
  if (!parsed.success) return fail("실행할 내용이 맞지 않습니다. 에이전트에게 다시 요청해 주세요.", 422);
  try { return json({ ok: true, ...(await runAction(parsed.data, actor, todayKst())) }); }
  catch (e) { const why = refusalText(e); if (why) return fail(why, 409); throw e; }
});
