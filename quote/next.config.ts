import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["playwright", "exceljs"],
  experimental: { authInterrupts: true }, // 역할이 모자란 화면을 forbidden() → 403 으로 돌려준다
};

export default nextConfig;
