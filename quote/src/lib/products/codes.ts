import type { Product } from "@/types";

/**
 * 상품 코드(2026-12-08 회의 결정) — 순수 함수만 둔다(화면 · 서버 공용, 저장소를 읽지 않는다).
 *
 * 규칙: **지역 → 항공 → 호텔 → 골프장 → 이동(렌터카)** 순서로, 등록해 둔 기초데이터의 코드를 이어 붙인다.
 * - 담당자가 코드를 손으로 적지 않는다: 원가표에서 고른 지역 · 항공사 · 호텔 · 골프장 · 차량의 코드로 만든다.
 * - 옵션(박수 · 홀수 · 기타 원가)은 코드에 넣지 않는다 — 구성이 같은 원가표는 코드가 같다.
 * - 지역 코드는 지역 관리의 슬러그(공항 코드처럼 적는다, 예: 다카마쓰 TAK), 항공은 원가표의 항공사 코드.
 * - 항공 미포함(현지착)과 구성에 없는 자리(호텔 · 골프장 · 이동 없음)는 설정 › 상품 코드의 표기로 채운다.
 *   회의에서 정해지지 않은 값이라 기본값(NON · 00)만 여기 두고 담당자가 설정에서 바꾼다.
 * - 코드는 저장하지 않고 읽을 때마다 이 함수로 만든다. 기초 코드를 고치면 그 코드를 쓰는 상품 코드가 함께 바뀐다.
 */
export type CodeSlot = "region" | "air" | "hotel" | "golf" | "vehicle";
export const CODE_SLOTS: CodeSlot[] = ["region", "air", "hotel", "golf", "vehicle"];
export const SLOT_LABEL: Record<CodeSlot, string> = { region: "지역", air: "항공", hotel: "호텔", golf: "골프장", vehicle: "이동(렌터카)" };
/** 회의에서 말한 길이(13자리 안팎). 넘어도 막지 않고 화면에 알리기만 한다 */
export const CODE_MAX = 13;
/** 기초 코드 한 개의 길이 */
export const CODE_MIN_LEN = 2, CODE_MAX_LEN = 4;

/** 설정 › 상품 코드 설정의 칸 이름(`cms-settings`). 저장 API 가 이 이름으로 형식을 검사한다 */
export const CODE_SETTING_PREFIX = "pcode_";
export interface CodeRule { noAir: string; noHotel: string; noGolf: string; noVehicle: string }
export const CODE_RULE_DEFAULT: CodeRule = { noAir: "NON", noHotel: "00", noGolf: "00", noVehicle: "00" };
const RULE_KEYS: Record<keyof CodeRule, string> = { noAir: "pcode_no_air", noHotel: "pcode_no_hotel", noGolf: "pcode_no_golf", noVehicle: "pcode_no_vehicle" };

/** 코드로 쓸 수 있는 글자만 남긴다(영문 대문자 · 숫자) */
export const cleanCode = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** 기초 코드(지역 · 호텔 · 골프장 · 이동)의 형식이 틀리면 이유를 돌려준다. 빈 값은 ‘아직 안 정함’이라 통과 */
export function codeProblem(v: unknown): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  if (!/^[A-Za-z0-9]+$/.test(raw)) return "코드는 영문과 숫자만 적습니다(띄어쓰기 · 기호 없이)";
  if (raw.length < CODE_MIN_LEN || raw.length > CODE_MAX_LEN) return `코드는 ${CODE_MIN_LEN}~${CODE_MAX_LEN}자로 적습니다`;
  return null;
}
/** 빈 자리 표기(설정)의 형식: 영문 · 숫자 1~4자. 빈 값은 기본값을 쓴다는 뜻이라 통과 */
export function blankProblem(v: unknown): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  return /^[A-Za-z0-9]{1,4}$/.test(raw) ? null : "빈 자리 표기는 영문 · 숫자 1~4자로 적습니다";
}
/** 설정 값에서 규칙을 읽는다. 비었거나 형식이 틀린 칸은 기본값 */
export function codeRule(settings: Record<string, unknown> | null | undefined): CodeRule {
  const pick = (k: keyof CodeRule) => { const v = settings?.[RULE_KEYS[k]]; return String(v ?? "").trim() && !blankProblem(v) ? cleanCode(v) : CODE_RULE_DEFAULT[k]; };
  return { noAir: pick("noAir"), noHotel: pick("noHotel"), noGolf: pick("noGolf"), noVehicle: pick("noVehicle") };
}

/** 지역 관리(`taxonomy-regions`)의 슬러그가 지역 코드다. 코드 형식이 아닌 슬러그(예: hokkaido)는 코드로 치지 않는다 */
export const regionCode = (slug: unknown) => (String(slug ?? "").trim() && !codeProblem(slug) ? cleanCode(slug) : "");

export interface CodeItem { id: string; name: string; region: string; code?: string }
export interface CodeRegion { name: string; code: string }
/** 상품 코드를 만드는 데 쓰는 기초데이터(이름 · 코드만) */
export interface CodeBase { regions: CodeRegion[]; hotels: CodeItem[]; courses: CodeItem[]; vehicles: CodeItem[]; rule: CodeRule }

/** ok = 코드 있음, none = 구성에 없는 자리(설정의 표기로 채움), missing = 기초데이터에 코드가 아직 없음 */
export type SlotState = "ok" | "none" | "missing";
export interface CodePart { slot: CodeSlot; label: string; text: string; state: SlotState; from: string; note?: string }
export interface ProductCode { code: string; complete: boolean; parts: CodePart[]; missing: string[]; over: boolean }

export type CodeInput = Pick<Product, "region" | "airline" | "hotelId" | "golfCourseIds" | "vehicleRuleId"> & Partial<Pick<Product, "saleType" | "stays">>;
const HOLE = "??";

/**
 * 원가표 한 장의 상품 코드.
 * 호텔을 나눠 묵거나 골프장이 여러 곳이면 **첫 호텔 · 첫 라운드의 골프장**을 대표로 쓴다(회의에서 정해지지 않아 정한 기준 — 바꾸려면 사용자 확인).
 * 빠진 코드가 있으면 그 자리를 `??` 로 두고 complete 를 false 로 돌려준다 — 미완성 코드를 완성된 것처럼 내보내지 않는다.
 */
export function productCode(p: CodeInput, base: CodeBase): ProductCode {
  const parts: CodePart[] = [];
  const push = (slot: CodeSlot, text: string, state: SlotState, from: string, note?: string) => parts.push({ slot, label: SLOT_LABEL[slot], text, state, from, ...(note ? { note } : {}) });
  const item = (slot: "hotel" | "golf" | "vehicle", id: string, list: CodeItem[], blank: string, noneLabel: string, more: number) => {
    if (!id) return push(slot, blank, "none", noneLabel);
    const it = list.find((x) => x.id === id);
    const code = cleanCode(it?.code);
    const note = more > 0 ? `${more + 1}곳 가운데 첫 번째 기준` : undefined;
    if (!it) return push(slot, HOLE, "missing", "등록되지 않은 항목", note);
    return code && !codeProblem(code) ? push(slot, code, "ok", it.name, note) : push(slot, HOLE, "missing", it.name, note);
  };

  const regionName = (p.region ?? "").trim();
  const rc = base.regions.find((r) => r.name.trim() === regionName)?.code ?? "";
  push("region", rc || HOLE + "?", rc ? "ok" : "missing", regionName || "지역 없음");

  if ((p.saleType ?? "air") === "land") push("air", base.rule.noAir, "none", "항공 미포함(현지착)");
  else { const air = cleanCode(p.airline); push("air", air || HOLE, air ? "ok" : "missing", air ? `항공사 ${air}` : "항공사 코드 없음"); }

  const stayIds = p.stays?.length ? p.stays.map((s) => s.hotelId).filter(Boolean) : [p.hotelId].filter(Boolean);
  item("hotel", stayIds[0] ?? "", base.hotels, base.rule.noHotel, "호텔 없음", new Set(stayIds).size - 1);
  const courseIds = (p.golfCourseIds ?? []).filter(Boolean);
  item("golf", courseIds[0] ?? "", base.courses, base.rule.noGolf, "골프장 없음", new Set(courseIds).size - 1);
  item("vehicle", p.vehicleRuleId ?? "", base.vehicles, base.rule.noVehicle, "이동 없음", 0);

  const code = parts.map((x) => x.text).join("");
  const missing = parts.filter((x) => x.state === "missing").map((x) => `${x.label}: ${x.from}`);
  return { code, complete: !missing.length, parts, missing, over: code.length > CODE_MAX };
}

/** 같은 지역 · 같은 종류에서 코드가 겹치는 항목(코드 → 이름들). 겹쳐도 막지 않고 화면에 알린다(패키지 그린피 · 박수별 차량 규칙처럼 일부러 같은 코드를 쓰는 경우가 있다) */
export function sharedCodes(list: CodeItem[]): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const it of list) { const c = cleanCode(it.code); if (!c) continue; const k = `${it.region}|${c}`; by.set(k, [...(by.get(k) ?? []), it.name]); }
  return new Map([...by].filter(([, names]) => names.length > 1));
}
export const sharedKey = (it: Pick<CodeItem, "region" | "code">) => `${it.region}|${cleanCode(it.code)}`;

/** 기초데이터 · 상품 코드 화면(`/mng/products/codes`)이 받는 값. 만드는 곳은 `codes-service.ts` 의 `codeBoard` — 이름과 코드만 싣고 단가 · 원가는 싣지 않는다 */
export type MasterKind = "hotel" | "golf" | "vehicle";
export const KIND_LABEL: Record<MasterKind, string> = { hotel: "호텔", golf: "골프장", vehicle: "이동(차량 · 렌터카)" };
/** registered = 지역 관리에 등록된 지역. false 면 단가 · 원가표에서만 쓰이는 이름이라 먼저 등록해야 코드가 붙는다 */
/**
 * near — 단가 · 원가표가 쓰는 이름이 지역 관리에 없는데, 한 글자만 다른 이름으로 등록된(그리고 아무 데도 쓰이지 않는) 지역이 있을 때 그 지역.
 * 예: 단가는 ‘다카마쓰’, 지역 관리는 ‘다카마츠’. 화면이 ‘같은 지역이면 잇기’를 권한다.
 */
export interface BoardRegion { id: string | null; name: string; country: string; slug: string; code: string; registered: boolean; active: boolean; hotels: number; courses: number; vehicles: number; products: number; coded: number; items: number; near?: { id: string; name: string; code: string } }
/** 두 이름이 한 글자만 다른가(글자 하나가 바뀌었거나 하나가 더 있거나 — 세 글자 이상일 때만). 표기 차이(쓰/츠)로 갈린 같은 지역을 찾는 데만 쓴다 */
export function nearName(a: string, b: string): boolean {
  const x = [...a.trim()], y = [...b.trim()];
  if (x.join("") === y.join("") || Math.min(x.length, y.length) < 3 || Math.abs(x.length - y.length) > 1) return false; // 두 글자 이름(세부 · 벳부)은 한 글자만 달라도 다른 곳이다
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  const rest = (from: number, skip: number) => short.slice(from).join("") === long.slice(from + skip).join("");
  return short.length === long.length ? short.slice(i + 1).join("") === long.slice(i + 1).join("") : rest(i, 1);
}
/** used = 이 항목을 쓰는 원가표 수, lead = 그 가운데 이 항목의 코드가 상품 코드에 들어가는 원가표 수(첫 호텔 · 첫 골프장 · 차량) */
export interface BoardItem extends CodeItem { used: number; lead: number; shared: string[] }
export interface BoardProduct { id: string; name: string; region: string; group: string; land: boolean; code: ProductCode }
export interface CodeBoardData { rule: CodeRule; countries: { name: string; active: boolean }[]; regions: BoardRegion[]; hotels: BoardItem[]; courses: BoardItem[]; vehicles: BoardItem[]; products: BoardProduct[] }

/**
 * 호텔 · 골프장 · 차량을 여러 건 통째로 덮어쓸 때(엑셀 가져오기 · 시드 스크립트) 저장돼 있던 코드를 지우지 않게 한다.
 * 새로 들어온 쪽에 코드가 있으면 그 값을, 없으면 저장된 값을 남긴다.
 */
export function keepCodes<T extends { id: string; code?: string }>(incoming: T[], existing: T[]): T[] {
  const cur = new Map(existing.map((x) => [x.id, x.code]));
  return incoming.map((x) => (x.code || !cur.get(x.id) ? x : { ...x, code: cur.get(x.id) }));
}
