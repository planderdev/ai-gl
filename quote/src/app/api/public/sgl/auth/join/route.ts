import type { NextResponse } from "next/server";
import { fail, json } from "@/lib/api";
import { clearCookie, clearReturn, JOIN_COOKIE, joinMember, readJoinPending, safeNext, sameOrigin, setMemberSession } from "@/lib/members/service";
import { memberJoinSchema } from "@/lib/schemas";
import { memberAccess } from "@/lib/sgl/access";
import { readPublicBody } from "@/lib/sgl/public-api";

/**
 * 회원 가입(카카오 로그인 뒤 한 번). 카카오 회원번호는 가입 대기 쿠키(서명)에서만 읽는다 — 요청 본문의 값으로 다른 사람의 계정을 만들 수 없다.
 * 응답에는 이동할 주소만 싣는다. 보유 기간 문장은 서버가 지금 설정에서 읽어 회원 기록에 남긴다(가입 화면이 보여 준 문장과 같다).
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const r = await readPublicBody(req, memberJoinSchema, "sgl-member-join", 10, async () => (await memberAccess()).allowed);
  if ("error" in r) return r.error;
  if (r.data.website) return json({ ok: true, url: "/" }); // 허니팟
  const pending = await readJoinPending();
  if (!pending) return fail("expired", 401, { message: "가입 시간이 지났어요. 카카오 로그인을 다시 진행해 주세요." });
  try {
    const m = await joinMember({ kakaoId: pending.k, nickname: pending.nick, name: r.data.name, phone: r.data.phone, retention: (await memberAccess()).retention });
    if (m.status === "blocked") return fail("blocked", 403, { message: "이용이 정지된 회원이에요. 고객센터로 문의해 주세요." });
    const res = json({ ok: true, url: safeNext(pending.n) }, { status: 201 }) as NextResponse;
    setMemberSession(res, m);
    clearCookie(res, JOIN_COOKIE);
    clearReturn(res);
    return res;
  } catch (e) {
    console.error("[sgl/member] 가입 저장 실패", e instanceof Error ? e.name : "error");
    return fail("temporarily_unavailable", 503);
  }
}
