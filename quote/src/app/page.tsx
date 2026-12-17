import type { Viewport } from "next";
import { redirect } from "next/navigation";
import { siteAccess } from "@/lib/sgl/access";
import SglLayout from "./sgl/layout";
import SglHome from "./sgl/page";

export { generateMetadata } from "./sgl/layout";
/** 홈은 어두운 바탕(로고 남색)이라 브라우저 테두리 색도 맞춘다 */
export const viewport: Viewport = { themeColor: "#050a33" };
/** 관리자에서 고친 상품·요금·설정과 공개 스위치가 곧바로 반영되도록 요청마다 그린다 */
export const dynamic = "force-dynamic";

/**
 * 사이트의 첫 화면(`/`) = 고객 사이트 홈. 고객 사이트의 틀(`sgl/layout`)과 홈(`sgl/page`)을 그대로 그린다 — `/sgl` 은 여기로 넘어온다(next.config).
 * 관리자 화면은 `/mng` 아래에 있다.
 * 고객 사이트가 아직 열리지 않았으면(공개 스위치 꺼짐 · 비공개) 로그인하지 않은 방문자를 관리자 로그인으로 보낸다
 * — 공개 전에는 이 주소로 들어오는 사람이 직원뿐이라 막다른 404 대신 로그인 화면을 보여 준다. 로그인한 관리자에게는 미리보기로 열린다.
 * 공개한 뒤에는 누구에게나 고객 사이트가 보이고, 점검 중이면 틀이 점검 안내를 보여 준다.
 */
export default async function Home() {
  const { allowed, config } = await siteAccess();
  if (!allowed && config.status === "private") redirect("/mng");
  return <SglLayout><SglHome /></SglLayout>;
}
