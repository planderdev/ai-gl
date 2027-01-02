import Link from "next/link";
import ProductForm from "@/components/ProductForm";
import ImportForm from "@/components/ImportForm";
import PageHead from "@/components/PageHead";
import { getSettings, golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { productGroups } from "@/lib/products/service";
import { codeRule } from "@/lib/products/codes";
import { codeBaseOf, listRegions } from "@/lib/products/codes-service";
import { getSiteSettings } from "@/lib/cms/service";
import { listFlights } from "@/lib/fares/flights-service";

export const dynamic = "force-dynamic";
export default async function NewProduct() {
  const [h, g, v, s, groups, codeRegions, siteSettings] = await Promise.all([hotels().list(), golfCourses().list(), vehicleRules().list(), getSettings(), productGroups().list(), listRegions().catch(() => []), getSiteSettings().catch(() => ({}))]);
  const codeBase = codeBaseOf(codeRegions, h, g, v, codeRule(siteSettings));
  const flights = await listFlights().catch(() => []);
  const regionOptions = [...new Set([...codeRegions.filter((r) => r.active).map((r) => r.name), ...h.map((x) => x.region), ...g.map((x) => x.region), ...v.map((x) => x.region)])].sort((a, b) => a.localeCompare(b, "ko"));
  return (
    <>
      <PageHead crumb="상품/행사 › 새 여행상품" title="새 여행상품 만들기" desc="상품군을 고르고 항공편·박수·숙박 구성·라운드별 골프장·차량·기타 원가와 출발일 범위를 정하면 날짜별 여행상품이 자동 생성됩니다. 상품 코드는 고른 구성으로 저절로 만들어집니다. 엑셀로 한 번에 넣으려면 아래에서 입력표 양식을 받아 채워 올리거나, 쓰던 여행상품 파일을 그대로 올리세요." />
      {!h.length || !v.length ? <p className="rounded-xl bg-[var(--admin-warning-soft)] p-3 text-sm text-[var(--admin-warning-hover)]">호텔·차량 규칙이 없습니다. 먼저 <Link href="/mng/masters/hotels" className="underline">원가표</Link>(호텔 · 차량)를 등록하거나 아래에서 기존 여행상품을 가져오세요.</p> : null}
      <ProductForm groups={groups} hotels={h} courses={g} vehicles={v} defaults={{ exchangeRate: s.exchangeRate, margins: s.margins }} codeBase={codeBase} regions={regionOptions} flights={flights} />
      <div id="import"><ImportForm /></div>
    </>
  );
}
