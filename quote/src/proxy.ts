import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session";

/**
 * 접근 보호: 로그인 세션 쿠키가 있어야 관리자 화면(/mng 아래)·API 를 쓸 수 있다. 크롤러는 x-api-key(=CRAWLER_API_KEY).
 * 주소 구성: `/` 와 `/sgl/…` = 고객 사이트, `/mng/…` = 관리자 화면, `/api/…` = API. 예전 관리자 주소(/bookings 등)는 next.config 가 /mng 아래로 넘긴다.
 * 로그인 페이지(/mng/login)와 인증 API 는 열려 있다. 세션이 없으면 관리자 화면은 /mng/login 으로, API 는 401, 그 밖의 모르는 주소는 404.
 * 고객용 화면(/sgl 고객 사이트, /sgl-vip 랜딩과 그 자산)과 공개 API(/api/public)는 matcher 에서 제외해 프록시를 거치지 않는다.
 * 첫 화면(`/`)과 robots.txt 는 여기서 통과시킨다 — 첫 화면은 스스로 공개 스위치를 확인한다(`src/app/page.tsx`).
 * matcher 의 `sgl` 은 /sgl 과 /sgl-vip 를 함께 뺀다 → 관리자 경로를 sgl 로 시작하게 만들지 않는다.
 * 관리자 화면은 /mng 아래에만 만든다. 다른 곳에 만든 화면도 세션이 없으면 열리지 않지만(404), 로그인으로 보내 주지는 않는다.
 * 문의폼 자동 접수(/api/hooks/inquiries)는 세션 없이 통과시키고 그 라우트가 자기 열쇠(`x-form-key` = INQUIRY_FORM_KEY)를 검사한다.
 * 그 열쇠는 여기서 읽지 않는다 → 다른 화면·API 는 그 열쇠로 열리지 않는다. 이렇게 통과시키는 경로를 늘릴 때는 그 라우트가 스스로 인증하는지 먼저 본다.
 */
const ADMIN = "/mng", LOGIN = "/mng/login";
const OPEN_PATHS = new Set(["/", "/robots.txt", LOGIN]);
const SELF_AUTH_PATHS = new Set(["/api/hooks/inquiries"]);
export async function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (OPEN_PATHS.has(pathname) || pathname.startsWith("/api/auth/") || SELF_AUTH_PATHS.has(pathname)) return NextResponse.next();
  const apiKey = process.env.CRAWLER_API_KEY;
  const given = req.headers.get("x-api-key") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (given && (apiKey ? given === apiKey : process.env.NODE_ENV !== "production")) return NextResponse.next(); // 로컬(키 미설정)은 헤더만 있으면 통과
  const session = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) { const res = NextResponse.next(); res.headers.set("x-user", encodeURIComponent(session.name)); return res; }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  // 관리자 화면 밖의 주소(오타 · 봇이 찔러 보는 주소)는 관리자 로그인으로 보내지 않고 없는 화면으로 끝낸다. /sgl 아래의 없는 주소로 넘겨 기본 404 화면을 쓴다
  if (pathname !== ADMIN && !pathname.startsWith(`${ADMIN}/`) && !pathname.startsWith("/_next/")) return NextResponse.rewrite(new URL("/sgl/404", req.url));
  const url = req.nextUrl.clone(); url.pathname = LOGIN; url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sgl|api/public).*)"] };
