import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "AIGL 대시보드", description: "AI GOLF 관리자 — 상품·예약·고객·콘텐츠 관리와 골프투어 여행상품 견적" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-scroll-behavior: 고객 화면의 부드러운 스크롤(sgl.css)이 화면을 넘어갈 때까지 걸려 새 화면이 중간부터 올라가 보이는 것을 막는다
    <html lang="ko" className="h-full antialiased" data-scroll-behavior="smooth">
      <head>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/remixicon@4.3.0/fonts/remixicon.css" />
      </head>
      <body className="admin-body">{children}</body>
    </html>
  );
}
