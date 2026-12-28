import { redirect } from "next/navigation";

/**
 * 예전 주소(호텔 · 골프장 · 차량을 한 화면에 두던 ‘단가’ 화면). 2026-12-28 부터 원가표는 종류별 화면으로 나뉘어
 * 호텔 원가표로 넘긴다(고른 지역은 그대로). 종류별 화면은 `[kind]/page.tsx`.
 */
export default async function MastersIndex({ searchParams }: PageProps<"/mng/masters">) {
  const sp = await searchParams;
  const region = typeof sp?.region === "string" ? sp.region : "";
  redirect(`/mng/masters/hotels${region ? `?region=${encodeURIComponent(region)}` : ""}`);
}
