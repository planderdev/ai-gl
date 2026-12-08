import type { NextConfig } from "next";

/** 관리자 화면의 첫 주소 조각. 2026-12-08 관리자 화면을 /mng 아래로 옮기기 전에는 이 이름들이 맨 앞에 있었다 */
const OLD_ADMIN_SECTIONS = ["bookings", "cms", "customers", "deposits", "expenses", "fares", "features", "guide", "inquiries", "logs", "masters", "partners", "products", "settlements", "vehicles", "login"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "exceljs"],
  experimental: { authInterrupts: true }, // 역할이 모자란 화면을 forbidden() → 403 으로 돌려준다
  async redirects() {
    return [
      // 예전 관리자 주소(즐겨찾기 · 주고받은 링크)를 /mng 아래의 같은 화면으로 넘긴다
      { source: `/:section(${OLD_ADMIN_SECTIONS.join("|")})/:path*`, destination: "/mng/:section/:path*", permanent: false },
      // 고객 사이트 홈은 `/` 하나로 둔다(/sgl 아래의 상품 · 상담 · 예약 화면은 그대로)
      { source: "/sgl", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
