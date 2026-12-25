import type { NextResponse } from "next/server";
import { fail, json } from "@/lib/api";
import { kakaoAuthorizeUrl } from "@/lib/members/kakao";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { callbackUrl, currentMember, sameOrigin, setAuthState } from "@/lib/members/service";
import { randomKey } from "@/lib/members/tokens";
import { memberAccess } from "@/lib/sgl/access";
import { rateLimited } from "@/lib/sgl/bookings";

/**
 * 회원 탈퇴 시작. 로그인한 회원이 내 정보 화면에서 누른 요청만 받는다(주소를 여는 것만으로는 시작되지 않는다).
 * 카카오에서 다시 로그인해 본인임을 확인한 뒤(`prompt=login`), 돌아오는 곳에서 카카오 연결을 끊고 회원 기록을 지운다.
 * 카카오 토큰을 저장하지 않으므로 연결을 끊으려면 이 확인이 필요하다.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (rateLimited(req, "sgl-member-leave", 10)) return fail("too_many_requests", 429);
  if (!(await memberAccess()).allowed) return fail("not_found", 404);
  if (!(await currentMember())) return fail("unauthorized", 401, { message: "로그인이 풀렸어요. 다시 로그인해 주세요." });
  const state = randomKey();
  const res = json({ ok: true, url: kakaoAuthorizeUrl({ redirectUri: callbackUrl(req), state, reauth: true }) }) as NextResponse;
  setAuthState(res, { s: state, n: MEMBER_PATHS.profile, p: "leave" });
  return res;
}
