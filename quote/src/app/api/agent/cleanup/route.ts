import { z } from "zod";
import { fail, handle, json } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { CleanupError, closePassed, undoCleanup } from "@/lib/agent/cleanup";
import { todayKst } from "@/lib/crawler/airseoul";

/**
 * 정리할 문의를 한꺼번에 종료 · 그 되돌리기. 로그인한 계정만(연동 키로는 열리지 않는다).
 * 종료할 문의는 서버가 다시 고른다 — 요청은 화면에서 본 건수(`expect`)만 보내고, 건수가 달라졌으면 바꾸지 않고 409 로 알린다.
 * 응답에는 건수만 싣는다(문의 id · 이름 없음).
 */
const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("close-passed"), expect: z.number().int().min(1).max(100_000) }),
  z.object({ action: z.literal("undo"), id: z.string().trim().min(1).max(80) }),
]);
export const maxDuration = 300;
export const POST = handle(async (req: Request) => {
  const actor = await requireSession("문의를 한꺼번에 종료하는 일은");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("요청이 맞지 않습니다. 화면을 새로 고친 뒤 다시 눌러 주세요.", 422);
  try {
    const today = todayKst();
    if (parsed.data.action === "undo") return json({ ok: true, ...(await undoCleanup(parsed.data.id, actor, today)) });
    return json({ ok: true, ...(await closePassed(parsed.data.expect, actor, today)) });
  } catch (e) {
    if (e instanceof CleanupError) return fail(e.message, e.status, e.extra);
    throw e;
  }
});
