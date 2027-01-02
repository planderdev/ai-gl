import type { NextConfig } from "next";

/** 관리자 화면의 첫 주소 조각. 2026-12-08 관리자 화면을 /mng 아래로 옮기기 전에는 이 이름들이 맨 앞에 있었다 */
const OLD_ADMIN_SECTIONS = ["bookings", "cms", "customers", "deposits", "expenses", "fares", "features", "guide", "inquiries", "logs", "masters", "partners", "products", "settlements", "vehicles", "login"];

/** Vercel 이 준 기본 주소. 자체 도메인을 붙인 뒤에도 그대로 열려 있다(크롤러 · 연동 키 조회가 이 주소의 API 를 쓴다) */
const VERCEL_HOST = "ai-gl.vercel.app";

/**
 * 기본 주소(`ai-gl.vercel.app`)로 들어온 **화면**을 자체 도메인의 같은 주소로 넘기는 규칙(2026-12-08 사용자 결정).
 * - 넘길 곳은 환경 변수 `SITE_URL`(공유 미리보기 · canonical 과 같은 값 — `src/lib/site-url.ts`)이다.
 *   값이 없거나 https 가 아니거나 기본 주소 그대로면 규칙을 만들지 않는다(자기 자신으로 넘기는 고리를 막는다).
 * - `/api/…` 는 넘기지 않는다 — 크롤러 · 외부 연동이 기본 주소로 POST 하고, 리디렉트를 따라가지 않는 클라이언트가 있다.
 * - 빌드할 때 한 번 정해진다. `SITE_URL` 을 바꾸면 재배포해야 바뀐다.
 */
function vercelHostRedirects() {
  const raw = process.env.SITE_URL?.trim();
  if (!raw) return [];
  let site: URL;
  try { site = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return []; }
  if (site.protocol !== "https:" || site.host === VERCEL_HOST) return [];
  return [{
    source: "/:path((?!api(?:/|$)|_next(?:/|$)).*)",
    has: [{ type: "host" as const, value: VERCEL_HOST.replaceAll(".", "\\.") }],
    destination: `${site.origin}/:path`,
    permanent: false,
  }];
}

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "exceljs"],
  experimental: { authInterrupts: true }, // 역할이 모자란 화면을 forbidden() → 403 으로 돌려준다
  // 저장소에 둔 고객 화면 사진. 기본값(max-age=0)이면 화면을 열 때마다 사진마다 재검증 요청이 간다 → 하루 캐시.
  // 파일 이름에 해시가 없어 더 길게 두지 않는다(같은 이름으로 사진을 바꾸면 이 기간만큼 옛 사진이 보일 수 있다)
  async headers() {
    return [{ source: "/sgl-photos/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }] }];
  },
  async redirects() {
    return [
      // 기본 주소(ai-gl.vercel.app)로 들어온 화면은 자체 도메인으로 — 아래 규칙보다 먼저 본다
      ...vercelHostRedirects(),
      // 예전 관리자 주소(즐겨찾기 · 주고받은 링크)를 /mng 아래의 같은 화면으로 넘긴다
      { source: `/:section(${OLD_ADMIN_SECTIONS.join("|")})/:path*`, destination: "/mng/:section/:path*", permanent: false },
      // 고객 사이트 홈은 `/` 하나로 둔다(/sgl 아래의 상품 · 상담 · 예약 화면은 그대로)
      { source: "/sgl", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
