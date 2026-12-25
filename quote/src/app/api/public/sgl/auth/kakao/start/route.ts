import { NextResponse } from "next/server";
import { fail } from "@/lib/api";
import { kakaoAuthorizeUrl } from "@/lib/members/kakao";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { authOrigin, callbackUrl, requestHost, returnTo, setAuthState } from "@/lib/members/service";
import { randomKey } from "@/lib/members/tokens";
import { memberAccess } from "@/lib/sgl/access";
import { rateLimited } from "@/lib/sgl/bookings";

export const dynamic = "force-dynamic";

/**
 * 카카오 로그인 시작. 진행 값(state)을 서명 쿠키에 담고 카카오 동의 화면으로 보낸다.
 * 로그인 뒤 돌아갈 곳은 주소의 `next`, 없으면 ‘로그인’을 누를 때 적어 둔 쿠키에서 읽어 진행 값과 함께 서명 쿠키에 담는다.
 * 대표 주소(`SITE_URL`)가 아닌 호스트로 들어온 요청은 대표 주소에서 한 번 다시 시작한다 — 쿠키가 호스트마다 따로라 돌아오는 곳과 같아야 한다.
 * 회원 탈퇴 확인은 여기서 시작하지 않는다(`POST …/auth/leave` — 주소만 열어서는 탈퇴가 시작되지 않게).
 */
export async function GET(req: Request) {
  if (rateLimited(req, "sgl-member-start", 30)) return fail("too_many_requests", 429);
  if (!(await memberAccess()).allowed) return fail("not_found", 404);
  const q = new URL(req.url).searchParams, next = await returnTo(q.get("next"));
  const origin = authOrigin(req);
  if (new URL(origin).host !== requestHost(req) && !q.has("via")) return NextResponse.redirect(`${origin}${MEMBER_PATHS.start}?via=1&next=${encodeURIComponent(next)}`, 307);
  const state = randomKey();
  const res = NextResponse.redirect(kakaoAuthorizeUrl({ redirectUri: callbackUrl(req), state }), 302);
  setAuthState(res, { s: state, n: next, p: "login" });
  res.headers.set("Cache-Control", "no-store");
  return res;
}
