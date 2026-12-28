import type { PublicPackage, PublicSheet } from "./config";

/**
 * 홈의 주제 구역(사이트관리 › 홈 주제 구역, `cms-sgl-sections`)의 규칙. 순수 함수라 고객 화면 · 관리자 화면 · 서버가 함께 쓴다.
 * 구역 하나 = 주제(제목 · 설명 · 그림) + 그 아래에 놓는 상품 카드. 상품은 조건(지역 · 테마)으로 저절로 고르거나 담당자가 직접 고른다.
 * 고객 화면에는 여기서 만든 `HomeSection`(주제 글 + `Public*` 상품)만 넘긴다 — 구역 기록에 칸을 더해도 고객 화면으로 새지 않게.
 * 조건(테마)의 판정 함수는 `app/sgl/_ui/themes.ts` 의 것을 부르는 쪽이 넘겨 준다(홈의 테마 줄과 같은 기준).
 */
export type SectionLayout = "rail" | "lead" | "grid";
export type SectionPlace = "above" | "below";
export type SectionSource = "auto" | "manual";
export type SectionSort = "default" | "price" | "soon";

export const SECTION_LAYOUTS: [SectionLayout, string][] = [["rail", "가로로 넘기기(큰 카드)"], ["lead", "소개 칸 + 카드"], ["grid", "격자(작은 카드 4개씩)"]];
export const SECTION_PLACES: [SectionPlace, string][] = [["above", "추천 상품 목록 바로 아래"], ["below", "출발 티켓 아래"]];
export const SECTION_SOURCES: [SectionSource, string][] = [["auto", "조건으로 자동"], ["manual", "직접 고르기"]];
export const SECTION_SORTS: [SectionSort, string][] = [["default", "상품 순서대로"], ["price", "1인 요금 낮은 순"], ["soon", "출발일 빠른 순"]];
export const SECTION_LIMIT_MAX = 12;
export const SECTION_LIMIT_DEFAULT = 8;
export const SECTION_TITLE_MAX = 40;
export const SECTION_SUB_MAX = 100;

export interface SectionRule {
  id: string; title: string; sub: string;
  /** 그림 아이콘 이름. 비면 조건 · 지역에 맞는 그림을 화면이 고른다 */
  emblem: string;
  layout: SectionLayout; place: SectionPlace; source: SectionSource;
  /** 조건으로 고를 때: 지역(비면 전체) · 테마 key(비면 조건 없음) · 정렬 */
  region: string; condition: string; sort: SectionSort;
  limit: number;
  /** 직접 고를 때: 상품(상품군) id, 고른 순서 */
  picks: string[];
}
/** 조건(테마) 하나: 여행상품(일정)가 그 조건에 드는지. price 는 견줄 1인 요금 */
export interface SectionCondition { key: string; test: (s: PublicSheet, price: number | null) => boolean }
/** sheetId 가 있으면 카드가 그 일정의 요금을 보여 주고 그 일정으로 열린다(조건에 드는 일정이 상품의 일부일 때) */
export interface SectionItem { pkg: PublicPackage; sheetId?: string }
export interface HomeSection extends Pick<SectionRule, "id" | "title" | "sub" | "emblem" | "layout" | "place" | "region" | "condition"> { items: SectionItem[] }

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const oneOf = <T extends string>(v: unknown, list: [T, string][], fallback: T): T => list.find(([k]) => k === v)?.[0] ?? fallback;
const limitOf = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 ? Math.min(n, SECTION_LIMIT_MAX) : SECTION_LIMIT_DEFAULT; };
/** 직접 고른 상품 id: 글자만, 겹치지 않게, 한도까지 */
export const picksOf = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : typeof v === "string" ? v.split("\n") : []).map(s).filter(Boolean))].slice(0, SECTION_LIMIT_MAX);

/** 저장된 구역 한 건 → 규칙. 제목이 없으면 null(고객 화면에 놓지 않는다) */
export function toRule(x: Record<string, unknown>): SectionRule | null {
  const title = s(x.title);
  if (!title) return null;
  return {
    id: String(x.id ?? ""), title, sub: s(x.subtitle), emblem: s(x.emblem),
    layout: oneOf(x.layout, SECTION_LAYOUTS, "rail"), place: oneOf(x.place, SECTION_PLACES, "below"), source: oneOf(x.source, SECTION_SOURCES, "auto"),
    region: s(x.region), condition: s(x.condition), sort: oneOf(x.sort, SECTION_SORTS, "default"), limit: limitOf(x.limit), picks: picksOf(x.picks),
  };
}

/** 저장하기 전에 보는 것. 문제가 있으면 담당자에게 보일 문장, 없으면 null */
export function sectionProblem(x: Record<string, unknown>): string | null {
  const title = s(x.title), sub = s(x.subtitle);
  if (!title) return "주제 제목을 적어 주세요";
  if (title.length > SECTION_TITLE_MAX) return `주제 제목은 ${SECTION_TITLE_MAX}자까지 적을 수 있습니다`;
  if (sub.length > SECTION_SUB_MAX) return `설명은 ${SECTION_SUB_MAX}자까지 적을 수 있습니다`;
  for (const [key, list, label] of [["layout", SECTION_LAYOUTS, "모양"], ["place", SECTION_PLACES, "자리"], ["source", SECTION_SOURCES, "상품 고르는 방법"], ["sort", SECTION_SORTS, "정렬"]] as const) {
    if (x[key] != null && x[key] !== "" && !list.some(([k]) => k === x[key])) return `${label}을(를) 목록에서 골라 주세요`;
  }
  if (x.limit != null && x.limit !== "") { const n = Number(x.limit); if (!Number.isInteger(n) || n < 1 || n > SECTION_LIMIT_MAX) return `카드 수는 1~${SECTION_LIMIT_MAX} 사이로 적어 주세요`; }
  if (x.source === "manual" && !picksOf(x.picks).length) return "‘직접 고르기’는 상품을 하나 이상 골라야 합니다";
  return null;
}

/**
 * 조건에 드는 일정을 고른다(홈의 테마 줄과 같은 기준). 드는 일정이 없으면 null,
 * 모든 일정이 들면 일정을 정하지 않고(상품의 최저가), 일부만 들면 그 가운데 1인 요금이 가장 낮은 일정.
 */
export function sheetPick(pkg: PublicPackage, test?: SectionCondition["test"]): { sheetId?: string } | null {
  if (!test) return {};
  const sheets = pkg.sheets.filter((x) => test(x, x.minPrice));
  if (!sheets.length) return null;
  if (sheets.length === pkg.sheets.length) return {};
  return { sheetId: [...sheets].sort((a, b) => (a.minPrice ?? Infinity) - (b.minPrice ?? Infinity))[0].id };
}

const sheetOf = (it: SectionItem) => it.pkg.sheets.find((x) => x.id === it.sheetId);
const priceOf = (it: SectionItem) => (sheetOf(it) ?? it.pkg).minPrice ?? Infinity;
/** 온라인으로 예약할 수 있는 가장 이른 출발일(없으면 맨 뒤) */
const soonOf = (it: SectionItem) => { const sh = sheetOf(it); return (sh ? sh.departures.filter((d) => d.s === "o").map((d) => d.d).sort()[0] : it.pkg.nextDate) ?? "9999"; };

/**
 * 규칙 하나에 놓일 상품. `note` 는 상품이 하나도 없을 때의 이유(관리자 화면의 미리 보기용 — 고객 화면에는 내지 않는다).
 * 직접 고른 상품 가운데 지금 고객 사이트에 없는 것(비공개 · 출발일 없음)은 건너뛴다.
 */
export function resolveSection(rule: SectionRule, packages: PublicPackage[], conditions: SectionCondition[]): { items: SectionItem[]; note: string } {
  if (rule.source === "manual") {
    const byId = new Map(packages.map((p) => [p.id, p]));
    const items = rule.picks.map((id) => byId.get(id)).filter((p): p is PublicPackage => !!p).map((pkg) => ({ pkg })).slice(0, rule.limit);
    return { items, note: items.length ? "" : rule.picks.length ? "고른 상품이 지금 고객 사이트에 없습니다(비공개이거나 남은 출발일이 없습니다)" : "고른 상품이 없습니다" };
  }
  const cond = rule.condition ? conditions.find((c) => c.key === rule.condition) : undefined;
  if (rule.condition && !cond) return { items: [], note: "지금은 쓰지 않는 조건입니다. 조건을 다시 골라 주세요" };
  const items: SectionItem[] = [];
  for (const pkg of packages) {
    if (rule.region && pkg.region !== rule.region) continue;
    const pick = sheetPick(pkg, cond?.test);
    if (pick) items.push({ pkg, ...pick });
  }
  if (rule.sort === "price") items.sort((a, b) => priceOf(a) - priceOf(b));
  if (rule.sort === "soon") items.sort((a, b) => soonOf(a).localeCompare(soonOf(b)));
  return { items: items.slice(0, rule.limit), note: items.length ? "" : "조건에 맞는 상품이 지금 고객 사이트에 없습니다" };
}

/** 홈에 놓을 구역. 상품이 하나도 없는 구역은 뺀다(빈 구역을 고객에게 보이지 않는다) */
export function buildSections(rules: SectionRule[], packages: PublicPackage[], conditions: SectionCondition[]): HomeSection[] {
  return rules.map((rule) => ({ id: rule.id, title: rule.title, sub: rule.sub, emblem: rule.emblem, layout: rule.layout, place: rule.place, region: rule.region, condition: rule.condition, items: resolveSection(rule, packages, conditions).items }))
    .filter((sec) => sec.items.length > 0);
}

/**
 * 기본 구역(코드로 정의). 저장소에 없어도 관리자 목록과 홈에 보이고, 관리자에서 저장하면 저장한 값이 앞선다.
 * 지울 수는 없고 상태를 ‘숨김’으로 내린다. 조건의 key 는 `app/sgl/_ui/themes.ts` 의 테마 key 와 같아야 한다.
 */
export const SECTION_SEEDS: Record<string, unknown>[] = [
  { id: "seed-budget-50", status: "publish", sort_order: 10, title: "50만원 이하로 떠나는 여행", subtitle: "1인 요금이 50만원을 넘지 않는 출발일이 있는 상품이에요. 현지 케어비가 따로 있으면 요금 아래에 적어 두었어요", emblem: "", layout: "lead", place: "above", source: "auto", region: "", condition: "budget-50", sort: "price", limit: 10, picks: [] },
  { id: "seed-air", status: "publish", sort_order: 20, title: "항공까지 포함한 골프여행", subtitle: "왕복 항공권이 1인 요금에 들어 있어요", emblem: "", layout: "grid", place: "below", source: "auto", region: "", condition: "air", sort: "default", limit: 4, picks: [] },
  { id: "seed-free", status: "publish", sort_order: 30, title: "골프 없이 쉬는 자유여행", subtitle: "라운드 없이 숙소와 이동만 준비해 드려요", emblem: "", layout: "rail", place: "below", source: "auto", region: "", condition: "free", sort: "price", limit: 6, picks: [] },
];
