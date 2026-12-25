import { after } from "next/server";
import { fail, json } from "@/lib/api";
import { rememberForMember } from "@/lib/members/mypage";
import { notifyInquiry } from "@/lib/notify/alimtalk";
import { sglInquirySchema } from "@/lib/schemas";
import { siteAccess } from "@/lib/sgl/access";
import { createInquiry } from "@/lib/sgl/bookings";
import { readPublicBody } from "@/lib/sgl/public-api";

/** 상담 신청(로그인 불필요). 내부 오류 내용은 응답에 싣지 않는다 */
export async function POST(req: Request) {
  const r = await readPublicBody(req, sglInquirySchema, "sgl-inquiry", 20);
  if ("error" in r) return r.error;
  if (r.data.website) return json({ ok: true }); // 허니팟
  try {
    const item = await createInquiry(r.data, (await siteAccess()).config.inquiryRetention);
    // 로그인한 회원이 남긴 문의는 마이페이지 문의 내역에 담는다(실패해도 접수는 성공)
    // 문의 내역에는 고객이 폼에서 고른 값만 보인다(담당자가 문의관리에서 고치는 칸을 따라가지 않는다)
    await rememberForMember(req, "consult", item.id, { title: String(item.product_title ?? ""), region: String(item.region ?? ""), when: r.data.date, people: r.data.people ?? null, contact: r.data.contact, plan: "" });
    // 담당자 알림만 보낸다(고객 접수 확인은 자체 문의폼에서만). 응답 뒤에 돌고 실패해도 접수에는 영향이 없다
    after(() => notifyInquiry({ source: "consult", region: String(item.region ?? ""), when: r.data.date, people: r.data.people, ref: item.id }));
    return json({ ok: true });
  }
  catch (e) { console.error("[sgl/inquiries] 저장 실패", e); return fail("temporarily_unavailable", 503); }
}
