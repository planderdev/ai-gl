import Link from "next/link";

/**
 * 원가표 화면의 종류 탭(2026-12-28 사용자 지시 “원가표는 각 개별의 호텔, 골프장, 차량, 항공으로 구분”).
 * 호텔 · 골프장 · 차량은 `/mng/masters/<종류>`, 항공은 운임 화면(`/mng/fares`)이다. 지역을 고른 채 탭을 옮기면 그 지역이 따라간다(항공 · 공통 값에는 지역이 없다).
 * 종류를 더하거나 주소를 바꾸면 메뉴(`AdminNav`) · 운영 흐름의 바로가기(`ops/flow.ts`) · 사용 가이드도 함께 고친다.
 */
export const COST_KINDS = ["hotels", "golf", "vehicles"] as const;
export type CostKind = (typeof COST_KINDS)[number];
export type CostTab = CostKind | "air" | "settings" | "convert";
export const COST_LABEL: Record<CostTab, string> = { hotels: "호텔", golf: "골프장", vehicles: "차량", air: "항공", settings: "환율 · 마진 · 공휴일", convert: "요금표 변환기" };
const ICON: Record<CostTab, string> = { hotels: "ri-hotel-line", golf: "ri-golf-ball-line", vehicles: "ri-taxi-line", air: "ri-plane-line", settings: "ri-settings-4-line", convert: "ri-magic-line" };
/** 그 종류의 원가표 화면 주소. 지역은 호텔 · 골프장 · 차량에만 붙는다 */
export const costHref = (tab: CostTab, region?: string) =>
  tab === "air" ? "/mng/fares" : `/mng/masters/${tab}${region && tab !== "settings" && tab !== "convert" ? `?region=${encodeURIComponent(region)}` : ""}`;

export default function CostTabs({ current, region }: { current: CostTab; region?: string }) {
  const tabs: CostTab[] = [...COST_KINDS, "air", "settings", "convert"];
  return (
    <nav className="flex flex-wrap items-center gap-1.5 text-sm" aria-label="원가표 종류">
      <span className="mr-1 font-bold text-[var(--admin-text-muted)]"><i className="ri-price-tag-3-fill text-[var(--admin-primary)]" /> 원가표</span>
      {tabs.map((t) => (
        <Link key={t} href={costHref(t, region)} aria-current={t === current ? "page" : undefined}
          className={`rounded-xl border px-3 py-1.5 font-semibold ${t === current ? "border-[var(--admin-primary)] bg-[var(--admin-primary)] text-white" : "border-[var(--admin-border)] bg-white text-[var(--admin-text-muted)] hover:border-[var(--admin-border-strong)]"}`}>
          <i className={ICON[t]} aria-hidden /> {COST_LABEL[t]}
        </Link>
      ))}
    </nav>
  );
}
