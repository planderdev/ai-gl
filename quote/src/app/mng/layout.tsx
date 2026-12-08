import type { Metadata } from "next";

/** 관리자 화면(/mng 아래 — 로그인 포함)은 검색에 잡히지 않게 한다. 틀(헤더 · 사이드바)은 `(admin)/layout.tsx` 에 있다 */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function MngLayout({ children }: LayoutProps<"/mng">) {
  return children;
}
