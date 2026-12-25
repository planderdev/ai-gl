import type { NextResponse } from "next/server";
import { fail, json } from "@/lib/api";
import { clearCookie, clearReturn, JOIN_COOKIE, MEMBER_COOKIE, sameOrigin, STATE_COOKIE } from "@/lib/members/service";

/** 로그아웃: 이 브라우저의 회원 쿠키를 지운다. 카카오 계정의 로그인 상태는 건드리지 않는다(다음 로그인 때 카카오가 다시 묻지 않을 수 있다) */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const res = json({ ok: true }) as NextResponse;
  for (const name of [MEMBER_COOKIE, JOIN_COOKIE, STATE_COOKIE]) clearCookie(res, name);
  clearReturn(res);
  return res;
}
