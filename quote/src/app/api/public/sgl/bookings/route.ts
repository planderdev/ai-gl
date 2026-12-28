import { fail, json } from "@/lib/api";
import { rememberForMember } from "@/lib/members/mypage";
import { sglBookingSchema } from "@/lib/schemas";
import { BookingError, bookingPath, createBooking } from "@/lib/sgl/bookings";
import { readPublicBody } from "@/lib/sgl/public-api";

/** 예약 접수(로그인 불필요 — 로그인한 회원의 예약은 그 회원의 예약 내역에 담긴다). 금액은 서버가 여행상품(포스터 상품은 포스터에 적은 1인 요금)에서 다시 계산하고, 응답으로 결제 화면 주소를 준다 */
export async function POST(req: Request) {
  const r = await readPublicBody(req, sglBookingSchema, "sgl-booking", 12);
  if ("error" in r) return r.error;
  if (r.data.website) return json({ ok: true, url: "/" }); // 허니팟
  try {
    const b = await createBooking(r.data);
    // 로그인한 회원이 접수한 예약은 마이페이지 예약 내역에 담는다(실패해도 접수는 성공 — 예약번호로 다시 가져올 수 있다)
    await rememberForMember(req, "booking", b.id);
    return json({ ok: true, url: bookingPath(b.id) }, { status: 201 });
  } catch (e) {
    if (e instanceof BookingError) return fail(e.code, 409, { message: e.message });
    console.error("[sgl/bookings] 저장 실패", e);
    return fail("temporarily_unavailable", 503);
  }
}
