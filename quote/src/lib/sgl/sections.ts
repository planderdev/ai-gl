import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { productGroups } from "@/lib/products/service";
import { publicTitleOf } from "./catalog";
import { toRule, type SectionRule } from "./section-rules";

/**
 * 홈 주제 구역을 읽는 곳(서버 전용 — 저장소를 읽는다). 규칙 · 계산은 `section-rules.ts`(순수 함수)에 있다.
 * 고객 화면은 `listSectionRules()` → `buildSections()` 를 거친 값만 받는다.
 */
export const SECTION_COLLECTION = "sgl-sections";

/** 홈에 놓을 구역의 규칙: 상태가 ‘공개’이고 제목이 있는 것, 순서대로(같은 순서는 저장한 구역이 기본 구역보다 앞) */
export async function listSectionRules(): Promise<SectionRule[]> {
  const c = collectionById(SECTION_COLLECTION);
  if (!c) return [];
  return (await listItems(c)).filter((x) => x.status === "publish").map(toRule).filter((r): r is SectionRule => !!r);
}

/**
 * 관리자 수정 화면의 선택지: 지역(상품군에 적힌 이름)과 상품(상품군).
 * 상품 이름은 고객에게 보이는 이름으로 적고, 비공개 상품군은 표시해 둔다(골라도 고객 화면에서 건너뛴다).
 */
export async function sectionChoices(): Promise<{ regions: [string, string][]; packages: [string, string][] }> {
  const groups = (await productGroups().list()).sort((a, b) => a.region.localeCompare(b.region, "ko") || (a.sortOrder ?? 99) - (b.sortOrder ?? 99) || a.name.localeCompare(b.name, "ko"));
  const regions = [...new Set(groups.filter((g) => g.publicStatus !== "hidden").map((g) => g.region).filter(Boolean))];
  return {
    regions: regions.map((r) => [r, r]),
    packages: groups.map((g) => [g.id, `${g.region} · ${publicTitleOf(g)}${g.publicStatus === "hidden" ? " (비공개)" : ""}`]),
  };
}
