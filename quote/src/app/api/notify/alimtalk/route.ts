import { fail, handle, json } from "@/lib/api";
import { requireActor } from "@/lib/auth/access";
import { alimtalkStatus, sendTestAlimtalk } from "@/lib/notify/alimtalk";

/**
 * 문의 접수 알림톡의 연동 상태와 시험 발송(로그인한 계정만 — `src/proxy.ts`).
 * - GET: 솔라피 키 유무 · 설정 요약 · 오늘 보낸 건수 · 최근 발송 기록. **전화번호와 키는 싣지 않는다**(번호는 개수만).
 * - POST `{ which: "staff" | "customer" }`: 고른 템플릿을 설정에 적힌 담당자 번호로만 시험 발송한다. 받는 번호를 요청으로 받지 않는다. **관리자만**(권한 `notify.manage` — 2026-12-08 사용자 결정, 관리자 지정 전에는 모든 계정).
 */
export const dynamic = "force-dynamic";
export const GET = handle(async () => json(await alimtalkStatus()));
export const POST = handle(async (req: Request) => {
  await requireActor("notify.manage");
  const body = (await req.json().catch(() => null)) as { which?: unknown } | null;
  if (body?.which !== "staff" && body?.which !== "customer") return fail("which 는 staff 또는 customer 여야 합니다", 422);
  return json(await sendTestAlimtalk(body.which));
});
