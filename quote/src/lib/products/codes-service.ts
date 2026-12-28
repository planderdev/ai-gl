import type { GolfCourse, Hotel, Product, VehicleRule } from "@/types";
import { collectionById } from "@/lib/cms/schema";
import { createItem, getSiteSettings, listItems, updateItem, type CmsItem } from "@/lib/cms/service";
import { golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { nowIso } from "@/lib/store/collection";
import { productGroups, products } from "./service";
import { cleanCode, cleanRegionCode, codeProblem, codeRule, initialClashes, nearName, productCode, regionCode, regionProblem, sharedCodes, sharedKey, validCode, type BoardItem, type BoardProduct, type BoardRegion, type CodeBase, type CodeBoardData, type CodeItem, type CodeRule, type MasterKind, type ProductCode } from "./codes";

/**
 * 상품 코드의 기초데이터를 읽고 고치는 서버 모듈(저장소를 읽으므로 클라이언트 컴포넌트에서 가져오지 않는다 — 계산은 `codes.ts`).
 * 등록 순서는 국가 → 지역 → 호텔 → 골프장 → 이동(차량)이다(2026-12-08 회의 결정).
 * - 국가 · 지역은 CMS 의 국가 관리 · 지역 관리(`taxonomy-countries` · `taxonomy-regions`)를 그대로 쓴다. 지역의 슬러그가 지역 코드다(영문 3자).
 * - 호텔 · 골프장 · 차량 규칙은 원가표 기록(`hotels` · `golf-courses` · `vehicle-rules`)의 `code` 칸에 둔다(영문 · 숫자 2자).
 * 여행상품의 지역은 글자 값이라 지역 관리의 **이름**으로 잇는다 — 등록된 지역의 이름은 `linkRegion`(표기만 다른 미사용 지역을 잇는 일) 말고는 여기서 바꾸지 않는다.
 */
export class CodeInputError extends Error {}
const REGIONS = "taxonomy-regions", COUNTRIES = "taxonomy-countries";
const s = (v: unknown) => String(v ?? "").trim();
const isActive = (it: CmsItem) => !(it.is_active === 0 || it.is_active === "0" || it.is_active === false);
const store = (kind: MasterKind) => (kind === "hotel" ? hotels() : kind === "golf" ? golfCourses() : vehicleRules()) as unknown as { get(id: string): Promise<(CodeItem & { updatedAt: string }) | null>; upsert(item: CodeItem & { updatedAt: string }): Promise<unknown> };

export interface RegionRow { id: string; name: string; country: string; slug: string; code: string; active: boolean }
export async function listRegions(): Promise<RegionRow[]> {
  const c = collectionById(REGIONS);
  if (!c) return [];
  return (await listItems(c)).map((it) => ({ id: it.id, name: s(it.name), country: s(it.country), slug: s(it.slug), code: regionCode(it.slug), active: isActive(it) })).filter((r) => r.name);
}
export async function listCountries(): Promise<{ id: string; name: string; active: boolean }[]> {
  const c = collectionById(COUNTRIES);
  if (!c) return [];
  return (await listItems(c)).map((it) => ({ id: it.id, name: s(it.name), active: isActive(it) })).filter((r) => r.name);
}
/** 등록된 지역 이름(사용 중인 것). 원가표 · 여행상품 화면의 지역 선택지로 쓴다 */
export const regionNames = async () => (await listRegions()).filter((r) => r.active).map((r) => r.name);

const slim = (x: { id: string; name: string; region: string; code?: string }): CodeItem => ({ id: x.id, name: x.name, region: x.region, ...(x.code ? { code: x.code } : {}) });
export function codeBaseOf(regions: RegionRow[], h: Hotel[], g: GolfCourse[], v: VehicleRule[], rule: CodeRule): CodeBase {
  return { regions: regions.map((r) => ({ name: r.name, code: r.code })), hotels: h.map(slim), courses: g.map(slim), vehicles: v.map(slim), rule };
}
export async function loadCodeBase(): Promise<CodeBase> {
  const [regions, h, g, v, settings] = await Promise.all([listRegions(), hotels().list(), golfCourses().list(), vehicleRules().list(), getSiteSettings()]);
  return codeBaseOf(regions, h, g, v, codeRule(settings));
}

const stayIdsOf = (p: Product) => (p.stays?.length ? p.stays.map((x) => x.hotelId) : [p.hotelId]).filter(Boolean);
/** 기초데이터 · 상품 코드 화면에 필요한 값 한 벌. 원가 · 단가 금액은 싣지 않는다(이름과 코드만) */
export async function codeBoard(): Promise<CodeBoardData> {
  const [regions, countries, h, g, v, list, groups, settings] = await Promise.all([listRegions(), listCountries(), hotels().list(), golfCourses().list(), vehicleRules().list(), products().list(), productGroups().list(), getSiteSettings()]);
  const rule = codeRule(settings);
  const base = codeBaseOf(regions, h, g, v, rule);
  const groupById = new Map(groups.map((x) => [x.id, x]));
  const countryGuess = new Map(groups.map((x) => [x.region, x.country]));
  // initials = 앞글자 겹침을 알릴 종류인가(호텔 · 골프장). 이동은 코드 2자가 통째로 들어가므로 보지 않는다
  const board = (items: CodeItem[], ids: (p: Product) => string[], initials: boolean): BoardItem[] => {
    const shared = sharedCodes(items);
    const clash = initials ? initialClashes(items) : new Map<string, string[]>();
    return items.map((it) => ({ ...it, used: list.filter((p) => ids(p).includes(it.id)).length, shared: (it.code ? shared.get(sharedKey(it)) ?? [] : []).filter((n) => n !== it.name), clash: clash.get(it.id) ?? [] }))
      .sort((a, b) => a.region.localeCompare(b.region, "ko") || a.name.localeCompare(b.name, "ko"));
  };
  const bh = board(base.hotels, stayIdsOf, true), bg = board(base.courses, (p) => p.golfCourseIds.filter(Boolean), true), bv = board(base.vehicles, (p) => [p.vehicleRuleId].filter(Boolean), false);
  const inUse = [...new Set([...h, ...g, ...v, ...list].map((x) => x.region.trim()).filter(Boolean))];
  const known = new Set(regions.map((r) => r.name));
  const count = (name: string) => {
    const its = [...bh, ...bg, ...bv].filter((x) => x.region === name);
    return { hotels: bh.filter((x) => x.region === name).length, courses: bg.filter((x) => x.region === name).length, vehicles: bv.filter((x) => x.region === name).length, products: list.filter((p) => p.region === name).length, items: its.length, coded: its.filter((x) => validCode(x.code)).length };
  };
  const rows: BoardRegion[] = [
    ...regions.map((r) => ({ id: r.id, name: r.name, country: r.country, slug: r.slug, code: r.code, registered: true, active: r.active, ...count(r.name) })),
    ...inUse.filter((n) => !known.has(n)).map((n) => {
      const twin = regions.find((r) => !inUse.includes(r.name) && nearName(r.name, n));
      return { id: null, name: n, country: countryGuess.get(n) ?? twin?.country ?? "", slug: "", code: "", registered: false, active: true, ...count(n), ...(twin ? { near: { id: twin.id, name: twin.name, code: twin.code } } : {}) };
    }),
  ].sort((a, b) => Number(b.registered) - Number(a.registered) || a.country.localeCompare(b.country, "ko") || a.name.localeCompare(b.name, "ko"));
  const prods: BoardProduct[] = list.map((p) => ({ id: p.id, name: p.name, region: p.region, group: (p.groupId && groupById.get(p.groupId)?.name) || "미분류", land: (p.saleType ?? "air") === "land", code: productCode(p, base) }))
    .sort((a, b) => a.region.localeCompare(b.region, "ko") || a.group.localeCompare(b.group, "ko") || a.name.localeCompare(b.name, "ko"));
  return { rule, countries: countries.map((c) => ({ name: c.name, active: c.active })), regions: rows, hotels: bh, courses: bg, vehicles: bv, products: prods };
}

/** 여행상품 id → 상품 코드. 상품 구조 화면 · 조회 API 가 쓴다 */
export async function productCodes(list?: Product[]): Promise<Map<string, ProductCode>> {
  const [base, all] = await Promise.all([loadCodeBase(), list ? Promise.resolve(list) : products().list()]);
  return new Map(all.map((p) => [p.id, productCode(p, base)]));
}

/**
 * 지역을 등록하거나(이름 · 국가 · 코드) 등록된 지역의 국가 · 코드를 고친다.
 * 이름과 코드는 지역끼리 겹칠 수 없다. 등록된 지역의 이름은 바꾸지 않는다(원가표 · 여행상품이 이름으로 이어져 있다).
 * 코드는 영문 3자다. 코드를 비운 채 저장하면 코드 형식이 아닌 예전 슬러그(예: hokkaido)는 건드리지 않는다.
 */
export async function saveRegion(input: { id?: string; name?: string; country: string; code: string }): Promise<RegionRow> {
  const c = collectionById(REGIONS);
  if (!c) throw new CodeInputError("지역 관리를 찾을 수 없습니다");
  const [regions, countries] = await Promise.all([listRegions(), listCountries()]);
  const cur = input.id ? regions.find((r) => r.id === input.id) : null;
  if (input.id && !cur) throw new CodeInputError("없는 지역입니다. 화면을 새로 고친 뒤 다시 해 주세요.");
  const name = cur ? cur.name : s(input.name);
  if (!name) throw new CodeInputError("지역 이름을 적어 주세요");
  if (name.length > 40) throw new CodeInputError("지역 이름은 40자까지 적습니다");
  const country = s(input.country);
  if (!country) throw new CodeInputError("국가를 골라 주세요(국가 → 지역 순서로 등록합니다)");
  if (!countries.some((x) => x.name === country)) throw new CodeInputError(`‘${country}’는 등록된 국가가 아닙니다. 국가 관리에서 먼저 등록해 주세요.`);
  const problem = regionProblem(input.code);
  if (problem) throw new CodeInputError(problem);
  const code = cleanRegionCode(input.code);
  if (!cur && regions.some((r) => r.name === name)) throw new CodeInputError(`‘${name}’ 지역이 이미 있습니다`);
  const clash = code ? regions.find((r) => r.id !== cur?.id && r.code === code) : null;
  if (clash) throw new CodeInputError(`지역 코드 ${code} 는 ‘${clash.name}’ 지역이 쓰고 있습니다${nearName(clash.name, name) ? " — 같은 지역이면 ‘잇기’를 누르세요" : ""}`);
  const patch: Record<string, unknown> = { country };
  if (code || !cur || cur.code) patch.slug = code; // 코드 형식이 아닌 예전 슬러그는 빈 값으로 덮지 않는다
  const saved = cur ? await updateItem(REGIONS, cur.id, patch) : await createItem(REGIONS, { name, ...patch, sort_order: regions.length + 1, is_active: 1 });
  if (!saved) throw new CodeInputError("지역을 저장하지 못했습니다");
  return { id: saved.id, name: s(saved.name), country: s(saved.country), slug: s(saved.slug), code: regionCode(saved.slug), active: isActive(saved) };
}

/**
 * 표기만 다르게 등록된 지역을 원가표 · 여행상품이 쓰는 이름에 잇는다(예: 지역 관리 ‘다카마츠’ → 원가표의 ‘다카마쓰’).
 * 등록된 지역의 이름을 바꾸는 유일한 길이라 좁게 연다: 등록된 이름은 아무 데도 쓰이지 않아야 하고, 새 이름은 원가표 · 여행상품이 쓰는
 * 미등록 이름이어야 하며, 두 이름은 한 글자만 달라야 한다. 국가 · 코드는 그대로 둔다.
 */
export async function linkRegion(input: { id: string; name: string }): Promise<RegionRow> {
  const [regions, h, g, v, list] = await Promise.all([listRegions(), hotels().list(), golfCourses().list(), vehicleRules().list(), products().list()]);
  const cur = regions.find((r) => r.id === input.id);
  if (!cur) throw new CodeInputError("없는 지역입니다. 화면을 새로 고친 뒤 다시 해 주세요.");
  const name = s(input.name);
  const inUse = new Set([...h, ...g, ...v, ...list].map((x) => x.region.trim()).filter(Boolean));
  if (!inUse.has(name)) throw new CodeInputError(`‘${name}’는 원가표 · 여행상품이 쓰는 지역 이름이 아닙니다`);
  if (regions.some((r) => r.name === name)) throw new CodeInputError(`‘${name}’ 지역이 이미 있습니다`);
  if (inUse.has(cur.name)) throw new CodeInputError(`‘${cur.name}’ 지역은 원가표 · 여행상품이 쓰고 있어 이름을 바꿀 수 없습니다`);
  if (!nearName(cur.name, name)) throw new CodeInputError(`‘${cur.name}’와 ‘${name}’는 이름이 많이 달라 여기서 잇지 않습니다. 같은 지역이면 지역 관리에서 이름을 고쳐 주세요.`);
  const saved = await updateItem(REGIONS, cur.id, { name });
  if (!saved) throw new CodeInputError("지역을 저장하지 못했습니다");
  return { id: saved.id, name: s(saved.name), country: s(saved.country), slug: s(saved.slug), code: regionCode(saved.slug), active: isActive(saved) };
}

/** 호텔 · 골프장 · 차량 규칙의 코드만 고친다(단가는 건드리지 않는다). 빈 값이면 코드를 지운다 */
export async function setMasterCode(kind: MasterKind, id: string, value: string): Promise<CodeItem | null> {
  const cur = await store(kind).get(id);
  if (!cur) return null;
  const problem = codeProblem(value);
  if (problem) throw new CodeInputError(problem);
  const next = { ...cur, updatedAt: nowIso() };
  const code = cleanCode(value);
  if (code) next.code = code; else delete next.code;
  await store(kind).upsert(next);
  return slim(next);
}

/**
 * 원가표 저장 API(호텔 · 골프장 · 차량)가 받은 코드를 정리한다.
 * 요청에 code 가 없으면(undefined) 지금 값을 지킨다 — 코드를 모르는 화면 · 오래 열어 둔 화면의 저장이 코드를 지우지 않게. 빈 문자열이면 지운다.
 */
export async function resolveCode(kind: MasterKind, id: string | undefined, given: string | undefined): Promise<string | undefined> {
  if (given === undefined) return id ? (await store(kind).get(id))?.code || undefined : undefined;
  const problem = codeProblem(given);
  if (problem) throw new CodeInputError(problem);
  return cleanCode(given) || undefined;
}
/** 엑셀 가져오기처럼 기록을 통째로 다시 만드는 저장에서, 새 기록에 코드가 없으면 지금 코드를 지킨다 */
export { keepCodes } from "./codes";
