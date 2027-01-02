import type { Metadata } from "next";
// 글꼴(Pretendard 정적 9굵기) · 아이콘(Remix Icon)은 npm 패키지의 CSS 를 그대로 묶어 자체 서버(/_next/static)에서 낸다.
// 예전에는 <head> 에서 jsDelivr 의 같은 버전 · 같은 파일을 불렀다 — 방문자의 브라우저가 제3자 서버에 닿지 않게 옮겼다.
// 버전은 package.json 에 정확한 값으로 고정한다(라이선스 사본: public/sgl-licenses/).
import "pretendard/dist/web/static/pretendard.css";
import "remixicon/fonts/remixicon.css";
import "./globals.css";

export const metadata: Metadata = { title: "AIGL 대시보드", description: "AI GOLF 관리자 — 상품·예약·고객·콘텐츠 관리와 골프투어 여행상품 견적" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // data-scroll-behavior: 고객 화면의 부드러운 스크롤(sgl.css)이 화면을 넘어갈 때까지 걸려 새 화면이 중간부터 올라가 보이는 것을 막는다
    <html lang="ko" className="h-full antialiased" data-scroll-behavior="smooth">
      <body className="admin-body">{children}</body>
    </html>
  );
}
