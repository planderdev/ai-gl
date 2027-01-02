import Link from "next/link";
import { notFound } from "next/navigation";
import CostTabs, { COST_KINDS, COST_LABEL, costHref, type CostKind } from "@/components/CostTabs";
import { GolfEditor, HotelEditor, SettingsEditor, VehicleEditor } from "@/components/MasterEditors";
import PageHead from "@/components/PageHead";
import { getSettingsForSave, golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { regionNames } from "@/lib/products/codes-service";

export const dynamic = "force-dynamic";

const DESC: Record<CostKind, string> = {
  hotels: "호텔의 1인 1박 요금(엔)입니다. 숙박일마다 일자별 요금 → 없으면 요일 단가를 씁니다. 여기서 고치면 이 호텔을 쓰는 모든 여행상품에 반영됩니다.",
  golf: "골프장의 1인 그린피(엔)입니다. 기간 · 스타일별 평일/주말/연휴 요금을 쓰고, 일자별 요금을 적은 날은 그 금액을 씁니다. 여기서 고치면 이 골프장을 쓰는 모든 여행상품에 반영됩니다.",
  vehicles: "차량 + 지원비의 1인 금액(원)입니다. 출발 요일별로 적습니다. 여기서 고치면 이 차량 규칙을 쓰는 모든 여행상품에 반영됩니다.",
};

/**
 * 원가표(호텔 · 골프장 · 차량) — 종류별 화면. ?region= 으로 한 지역만 본다. 항공 원가표는 `/mng/fares`, 환율 · 마진 · 공휴일은 `settings`.
 * 2026-12-28 사용자 지시로 한 화면에 있던 것을 종류별로 나눴다(예전 이름 ‘단가’ → ‘원가표’).
 */
export default async function CostSheetPage({ params, searchParams }: PageProps<"/mng/masters/[kind]">) {
  const { kind } = await params;
  if (kind === "settings") {
    const s = await getSettingsForSave(); // 읽지 못하면 화면을 열지 않는다(기본값으로 열린 폼을 저장하면 지금 값이 덮인다)
    return (
      <>
        <PageHead crumb="상품/행사 › 원가표 › 환율 · 마진 · 공휴일" title="환율 · 마진 · 공휴일" desc="새 여행상품의 기본 환율 · 마진과, 골프장 요금의 연휴를 정하는 일본 공휴일입니다. 이미 만든 여행상품은 각자 환율 · 마진을 가집니다." stats={[{ label: "기본 환율", value: s.exchangeRate }]} />
        <CostTabs current="settings" />
        <div id="settings"><SettingsEditor settings={s} /></div>
      </>
    );
  }
  if (!(COST_KINDS as readonly string[]).includes(kind)) notFound();
  const k = kind as CostKind;
  const sp = await searchParams;
  const region = typeof sp?.region === "string" ? sp.region : "";
  const [h, g, v, registered] = await Promise.all([hotels().list(), golfCourses().list(), vehicleRules().list(), regionNames().catch(() => [] as string[])]);
  const regions = [...new Set([...h, ...g, ...v].map((x) => x.region))].sort((a, b) => a.localeCompare(b, "ko"));
  // 고를 수 있는 지역 = 지역 관리에 등록한 지역 + 이미 원가표에서 쓰는 지역. 새 지역은 먼저 기초데이터 · 상품 코드에서 등록한다
  const regionOptions = [...new Set([...registered, ...regions])].sort((a, b) => a.localeCompare(b, "ko"));
  const pick = <T extends { name: string; region: string }>(a: T[]) => a.filter((x) => !region || x.region === region).sort((x, y) => x.region.localeCompare(y.region, "ko") || x.name.localeCompare(y.name, "ko"));
  const fh = pick(h), fg = pick(g), fv = pick(v);
  const count: Record<CostKind, number> = { hotels: fh.length, golf: fg.length, vehicles: fv.length };
  const label = COST_LABEL[k];
  return (
    <>
      <PageHead crumb={`상품/행사 › 원가표 › ${label}${region ? ` › ${region}` : ""}`} title={region ? `${region} ${label} 원가표` : `${label} 원가표`} desc={DESC[k]}
        stats={[{ label: k === "vehicles" ? "차량 규칙" : label, value: count[k] }, ...(region ? COST_KINDS.filter((x) => x !== k).map((x) => ({ label: `${region} ${COST_LABEL[x]}`, value: count[x] })) : [])]} />
      <CostTabs current={k} region={region || undefined} />
      <nav className="flex flex-wrap items-center gap-1.5 text-sm" aria-label="지역">
        <span className="mr-1 font-bold text-[var(--admin-text-muted)]"><i className="ri-map-pin-2-fill text-[var(--admin-primary)]" /> 지역</span>
        {["", ...regions].map((r) => (
          <Link key={r || "all"} href={costHref(k, r || undefined)} className={`rounded-xl border px-3 py-1.5 font-semibold ${r === region ? "border-[var(--admin-primary)] bg-[var(--admin-primary-soft)] text-[var(--admin-primary)]" : "border-[var(--admin-border)] bg-white text-[var(--admin-text-muted)] hover:border-[var(--admin-border-strong)]"}`}>{r || "전체"}</Link>
        ))}
      </nav>
      <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]"><i className="ri-barcode-line" /> {label === "차량" ? "차량 규칙" : label}은 <b>지역을 고른 뒤</b> 등록합니다. 고를 지역이 없으면 <Link href="/mng/products/codes" className="font-semibold text-[var(--admin-primary)] underline">기초데이터 · 상품 코드</Link>에서 국가 → 지역을 먼저 등록하세요. 이름 옆 <b>코드</b> 칸(영문 · 숫자 2자)은 상품 코드에 들어가고, 등록된 항목은 <b>두 글자를 다 적으면 코드만 바로 저장</b>됩니다(이름 · 지역 · 요금은 그 줄의 저장).{k === "vehicles" && <> 공항 송영 요금은 <Link href="/mng/vehicles" className="font-semibold text-[var(--admin-primary)] underline">차량 요금표(MK택시)</Link>를 참고하세요.</>}</p>
      {k === "hotels" && <div id="hotels" key={`h-${region}`}><HotelEditor items={fh} region={region || undefined} regions={regionOptions} /></div>}
      {k === "golf" && <div id="golf" key={`g-${region}`}><GolfEditor items={fg} region={region || undefined} regions={regionOptions} /></div>}
      {k === "vehicles" && <div id="vehicles" key={`v-${region}`}><VehicleEditor items={fv} region={region || undefined} regions={regionOptions} /></div>}
    </>
  );
}
