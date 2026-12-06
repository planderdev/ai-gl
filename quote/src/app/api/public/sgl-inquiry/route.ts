import { fail, json } from "@/lib/api";
import { ownInquirySchema } from "@/lib/schemas";
import { inquiryFormAccess } from "@/lib/sgl/access";
import { createOwnInquiry } from "@/lib/sgl/bookings";
import { readPublicBody } from "@/lib/sgl/public-api";

/**
 * 자체 문의폼(/sgl-inquiry) 접수(로그인 불필요). 문의관리에 ‘문의폼’ 표시가 붙은 문의 한 건이 생긴다.
 * - 문의폼 공개 스위치(설정 › 고객 사이트 › 문의폼 공개)가 꺼져 있으면 404(로그인한 관리자의 미리보기 접수만 받는다).
 * - 응답에는 성공 여부만 싣는다(접수 내용 · 다른 문의 · 내부 오류는 내보내지 않는다). 이름 · 전화는 서버 로그에 남기지 않는다.
 */
export async function POST(req: Request) {
  const r = await readPublicBody(req, ownInquirySchema, "own-inquiry", 20, async () => (await inquiryFormAccess()).allowed);
  if ("error" in r) return r.error;
  if (r.data.website) return json({ ok: true }); // 허니팟
  try { await createOwnInquiry(r.data); return json({ ok: true }); }
  catch (e) { console.error("[sgl-inquiry] 저장 실패", e instanceof Error ? e.name : "error"); return fail("temporarily_unavailable", 503); }
}
