import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { fail, json } from "@/lib/api";
import { notifyInquiry } from "@/lib/notify/alimtalk";
import { formInquiryFields } from "@/lib/inquiries/form";
import { receiveFormInquiry } from "@/lib/inquiries/service";
import { formInquirySchema } from "@/lib/schemas";
import { rateLimited } from "@/lib/sgl/bookings";
import { todayKst } from "@/lib/crawler/airseoul";

/**
 * 문의폼 자동 접수: 문의폼 서비스가 접수 때 부르면 문의관리에 문의 한 건이 생긴다.
 * - 인증: 헤더 `x-form-key` 가 환경 변수 `INQUIRY_FORM_KEY` 와 같아야 한다. 변수가 없으면 404(닫힘).
 *   이 열쇠는 **이 경로만** 연다 — `src/proxy.ts` 가 이 경로를 세션 없이 통과시키고 여기서 열쇠를 검사한다. 다른 API 는 이 열쇠로 열리지 않는다.
 * - 같은 접수를 두 번 받으면 새로 만들지 않고 `{ duplicate: true }` 와 200 을 돌려준다(`receiveFormInquiry`).
 * - 응답에는 접수된 문의의 id 와 접수일만 싣는다. 다른 문의나 담당자가 적은 내용(상태 · 비고)은 내보내지 않는다.
 * - 고객 이름 · 전화는 서버 로그에 남기지 않는다.
 */
const MAX_BODY = 16_000; // 글자 수. 문의 내용 2,000자와 나머지 칸을 넉넉히 덮는다
const CALLS_PER_10_MIN = 120; // 주소(IP)별 · 인스턴스별. 열쇠가 틀린 호출도 함께 센다
const digest = (v: string) => createHash("sha256").update(v).digest();
/** 길이가 달라도 걸리는 시간이 같도록 해시끼리 견준다 */
const sameKey = (given: string, key: string) => timingSafeEqual(digest(given), digest(key));

export async function POST(req: Request) {
  const key = process.env.INQUIRY_FORM_KEY?.trim();
  if (!key) return fail("not_found", 404);
  if (rateLimited(req, "hook-inquiry", CALLS_PER_10_MIN)) return fail("too_many_requests", 429);
  if (!sameKey(req.headers.get("x-form-key") ?? "", key)) return fail("unauthorized", 401);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY * 4) return fail("too_large", 413);
  const text = await req.text().catch(() => null);
  if (text == null) return fail("invalid_body", 400);
  if (text.length > MAX_BODY) return fail("too_large", 413);
  let body: unknown;
  try { body = JSON.parse(text); } catch { return fail("invalid_json", 400); }
  const parsed = formInquirySchema.safeParse(body);
  if (!parsed.success) return fail("validation_error", 422, { fields: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0] ?? "body"), i.message])) });
  try {
    const { inquiry, duplicate } = await receiveFormInquiry(formInquiryFields(parsed.data, todayKst()));
    // 새로 만든 문의에만 담당자 알림을 보낸다(고객 접수 확인은 자체 문의폼에서만 — 이 주소의 폼은 안내 문구를 우리가 정하지 못한다)
    if (!duplicate) after(() => notifyInquiry({ source: "hook", region: inquiry.route, when: inquiry.departDate || inquiry.departText, people: inquiry.people, ref: inquiry.id }));
    return json({ ok: true, duplicate, id: inquiry.id, receivedDate: inquiry.receivedDate }, { status: duplicate ? 200 : 201 });
  } catch (e) {
    console.error("[hooks/inquiries] 문의를 저장하지 못했습니다:", e instanceof Error ? e.name : "error"); // 내용(이름 · 전화)은 남기지 않는다
    return fail("temporarily_unavailable", 503);
  }
}
