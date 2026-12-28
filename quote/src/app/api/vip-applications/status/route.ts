import { z } from "zod";
import { fail, handle, json } from "@/lib/api";
import { dropAlertCounts } from "@/lib/alerts/service";
import { requireSession } from "@/lib/auth/access";
import { setVipStatus } from "@/lib/sgl-vip/contact";

/**
 * VIP 사전신청 여러 건을 ‘안내완료’로 바꾸기 · 그 되돌리기. 로그인한 계정만(연동 키로는 열리지 않는다).
 * 응답에는 바뀐 신청의 id 와 건수만 싣는다(이름 · 연락처 없음).
 */
const body = z.object({ action: z.enum(["contacted", "undo"]), ids: z.array(z.string().trim().min(1).max(80)).min(1).max(200) });
export const maxDuration = 120;
export const POST = handle(async (req: Request) => {
  await requireSession("VIP 가입 신청의 상태를 한꺼번에 바꾸는 일은");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("요청이 맞지 않습니다. 화면을 새로 고친 뒤 다시 눌러 주세요.", 422);
  const result = await setVipStatus(parsed.data.action, parsed.data.ids);
  dropAlertCounts(); // 머리줄의 ‘VIP 신청’ 건수가 바로 바뀌게
  return json({ ok: true, ...result });
});
