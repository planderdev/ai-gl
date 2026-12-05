import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session";

/**
 * 접근 보호: 로그인 세션 쿠키가 있어야 화면·API 를 쓸 수 있다. 크롤러는 x-api-key(=CRAWLER_API_KEY).
 * 로그인 페이지(/login)와 인증 API 는 열려 있다. 세션이 없으면 화면은 /login 으로, API 는 401.
 * 고객용 화면(/sgl 고객 사이트, /sgl-vip 랜딩과 그 자산)과 공개 API(/api/public)는 matcher 에서 제외해 프록시를 거치지 않는다.
 * matcher 의 `sgl` 은 /sgl 과 /sgl-vip 를 함께 뺀다 → 관리자 경로를 sgl 로 시작하게 만들지 않는다.
 * 문의폼 자동 접수(/api/hooks/inquiries)는 세션 없이 통과시키고 그 라우트가 자기 열쇠(`x-form-key` = INQUIRY_FORM_KEY)를 검사한다.
 * 그 열쇠는 여기서 읽지 않는다 → 다른 화면·API 는 그 열쇠로 열리지 않는다. 이렇게 통과시키는 경로를 늘릴 때는 그 라우트가 스스로 인증하는지 먼저 본다.
 */
const SELF_AUTH_PATHS = new Set(["/api/hooks/inquiries"]);
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === "/login" || pathname.startsWith("/api/auth/") || SELF_AUTH_PATHS.has(pathname)) return NextResponse.next();
  const apiKey = process.env.CRAWLER_API_KEY;
  const given = req.headers.get("x-api-key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (given && (apiKey ? given === apiKey : process.env.NODE_ENV !== "production")) return NextResponse.next(); // 로컬(키 미설정)은 헤더만 있으면 통과
  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) { const res = NextResponse.next(); res.headers.set("x-user", encodeURIComponent(session.name)); return res; }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = req.nextUrl.clone(); url.pathname = "/login"; url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sgl|api/public).*)"] };
