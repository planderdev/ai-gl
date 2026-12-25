import { NextResponse } from "next/server";
import { fail } from "@/lib/api";
import { KakaoError, kakaoToken, kakaoUnlink, kakaoUser } from "@/lib/members/kakao";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { authOrigin, callbackUrl, clearCookie, clearReturn, currentMember, getMemberByKakao, JOIN_COOKIE, MEMBER_COOKIE, readAuthState, removeMember, safeNext, setJoinPending, setMemberSession, STATE_COOKIE, touchLogin } from "@/lib/members/service";
import { sameText } from "@/lib/members/tokens";
import { memberAccess } from "@/lib/sgl/access";
import { rateLimited } from "@/lib/sgl/bookings";

export const dynamic = "force-dynamic";

/**
 * 카카오에서 돌아오는 곳(카카오 앱의 Redirect URI). 진행 값(state)이 쿠키와 같을 때만 인가 코드를 토큰으로 바꾼다.
 * - 로그인: 가입된 회원이면 로그인 쿠키를 주고 원래 가려던 곳으로, 처음이면 가입 대기 쿠키를 주고 가입 화면으로 보낸다(회원 기록은 가입 화면을 마쳐야 생긴다).
 * - 탈퇴 확인: 로그인한 회원과 같은 카카오 계정일 때만 카카오 연결을 끊고 회원 기록을 지운다.
 * 카카오 토큰은 이 요청 안에서만 쓰고 저장하지 않는다. 기록에는 단계와 오류 코드만 남긴다.
 */
export async function GET(req: Request) {
  if (rateLimited(req, "sgl-member-callback", 30)) return fail("too_many_requests", 429);
  if (!(await memberAccess()).allowed) return fail("not_found", 404);
  const q = new URL(req.url).searchParams, origin = authOrigin(req);
  const saved = await readAuthState();
  const leaving = saved?.p === "leave";
  const go = (path: string, set?: (res: NextResponse) => void) => {
    const res = NextResponse.redirect(`${origin}${path}`, 302);
    clearCookie(res, STATE_COOKIE); // 진행 값은 한 번만 쓴다
    set?.(res);
    res.headers.set("Cache-Control", "no-store");
    return res;
  };
  const back = (e: string) => go(`${leaving ? MEMBER_PATHS.profile : MEMBER_PATHS.login}?e=${e}`);

  const state = q.get("state") ?? "", code = q.get("code") ?? "";
  if (!saved || !state || !sameText(saved.s, state)) return go(`${MEMBER_PATHS.login}?e=state`);
  if (q.get("error")) return back(q.get("error") === "access_denied" ? "cancel" : "fail");
  if (!code || code.length > 1000) return back("fail");

  try {
    const token = await kakaoToken(code, callbackUrl(req));
    const user = await kakaoUser(token);
    if (leaving) {
      const me = await currentMember();
      if (!me) return go(MEMBER_PATHS.login);
      if (me.kakao_id !== user.id) return back("account");
      await kakaoUnlink(token);
      await removeMember(me.id);
      return go(`${MEMBER_PATHS.login}?left=1`, (res) => { clearCookie(res, MEMBER_COOKIE); clearCookie(res, JOIN_COOKIE); clearReturn(res); });
    }
    const member = await getMemberByKakao(user.id);
    if (!member) return go(MEMBER_PATHS.join, (res) => { clearCookie(res, MEMBER_COOKIE); setJoinPending(res, { k: user.id, nick: user.nickname, n: safeNext(saved.n) }); });
    if (member.status === "blocked") return go(`${MEMBER_PATHS.login}?e=blocked`, (res) => clearCookie(res, MEMBER_COOKIE));
    const fresh = await touchLogin(member, user.nickname);
    return go(safeNext(saved.n), (res) => { setMemberSession(res, fresh); clearCookie(res, JOIN_COOKIE); clearReturn(res); });
  } catch (e) {
    console.error("[sgl/member] 카카오 로그인 실패", e instanceof KakaoError ? e.message : e instanceof Error ? e.name : "error");
    return back("fail");
  }
}
