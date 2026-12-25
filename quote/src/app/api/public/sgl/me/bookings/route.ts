import { fail, json } from "@/lib/api";
import { linkBooking } from "@/lib/members/links";
import { currentMember, sameOrigin } from "@/lib/members/service";
import { sglLookupSchema } from "@/lib/schemas";
import { memberAccess } from "@/lib/sgl/access";
import { lookupBooking } from "@/lib/sgl/bookings";
import { readPublicBody } from "@/lib/sgl/public-api";

/**
 * 예약 가져오기: 로그인한 회원이 예약번호 + 예약자 휴대폰 번호를 대면 그 예약을 마이페이지 예약 내역에 담는다.
 * 확인은 예약 조회와 같다(`lookupBooking` — 번호가 틀리면 이유를 구분하지 않고 404). 회원의 휴대폰 번호와 같은지는 보지 않는다 —
 * 회원의 번호는 본인이 적은 값이라 근거가 되지 못하고, 일행이 예약자의 번호로 담는 일도 있다.
 * 응답에는 성공 여부만 싣는다(예약 내용은 내역 화면이 다시 읽는다).
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const r = await readPublicBody(req, sglLookupSchema, "sgl-me-claim", 10, async () => (await memberAccess()).allowed);
  if ("error" in r) return r.error;
  const me = await currentMember();
  if (!me) return fail("unauthorized", 401, { message: "로그인이 풀렸어요. 다시 로그인해 주세요." });
  try {
    const b = await lookupBooking(r.data.no, r.data.phone);
    if (!b) return fail("not_found", 404);
    const result = await linkBooking(me.id, b.id, "claim");
    if (result === "full") return fail("full", 409, { message: "예약 내역에 더 담을 수 없어요. 고객센터로 문의해 주세요." });
    return json({ ok: true, added: result === "added" });
  } catch (e) {
    console.error("[sgl/member] 예약 가져오기 실패", e instanceof Error ? e.name : "error");
    return fail("temporarily_unavailable", 503);
  }
}
