import { after } from "next/server";
import { fail, json } from "@/lib/api";
import { rememberForMember } from "@/lib/members/mypage";
import { notifyInquiry } from "@/lib/notify/alimtalk";
import { ownInquirySchema } from "@/lib/schemas";
import { inquiryFormAccess } from "@/lib/sgl/access";
import { createOwnInquiry } from "@/lib/sgl/bookings";
import { readPublicBody } from "@/lib/sgl/public-api";

/**
 * 자체 문의폼(/sgl-inquiry) 접수(로그인 불필요). 문의관리에 ‘문의폼’ 표시가 붙은 문의 한 건이 생긴다.
 * - 문의폼 공개 스위치(설정 › 고객 사이트 › 문의폼 공개)가 꺼져 있으면 404(로그인한 관리자의 미리보기 접수만 받는다).
 * - 응답에는 성공 여부만 싣는다(접수 내용 · 다른 문의 · 내부 오류는 내보내지 않는다). 이름 · 전화는 서버 로그에 남기지 않는다.
 * - 접수 뒤 알림톡(담당자 알림 · 고객 접수 확인)을 보낸다 — 설정 › 알림 설정에서 켠 것만(`lib/notify/alimtalk.ts`). 알림이 실패해도 접수는 성공이다.
 */
export async function POST(req: Request) {
  const r = await readPublicBody(req, ownInquirySchema, "own-inquiry", 20, async () => (await inquiryFormAccess()).allowed);
  if ("error" in r) return r.error;
  if (r.data.website) return json({ ok: true }); // 허니팟
  try {
    const d = r.data, { id, duplicate } = await createOwnInquiry(d, (await inquiryFormAccess()).config.inquiryRetention);
    // 로그인한 회원이 남긴 문의는 마이페이지 문의 내역에 담는다(같은 내용을 다시 보낸 접수도 같은 문의라 한 번만 담긴다)
    await rememberForMember(req, "form", id, { title: d.destination ? `${d.destination} 골프여행 문의` : "", region: [d.departure, d.destination].filter(Boolean).join(" → "), when: d.date || d.when, people: d.people ?? null, contact: d.contact, plan: d.plan });
    // 같은 내용을 다시 보낸 접수에는 알림을 또 보내지 않는다. 알림은 응답 뒤에 돌고 실패해도 접수에는 영향이 없다
    if (!duplicate) after(() => notifyInquiry({ source: "own-form", channel: d.channel, region: [d.departure, d.destination].filter(Boolean).join("-"), when: d.date || d.when, people: d.people, phone: d.phone, confirm: d.alimtalkNotice, ref: id }));
    return json({ ok: true });
  }
  catch (e) { console.error("[sgl-inquiry] 저장 실패", e instanceof Error ? e.name : "error"); return fail("temporarily_unavailable", 503); }
}
