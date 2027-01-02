import type { Product } from "@/types";

/**
 * 상품 코드(2026-12-08 회의 결정 · 같은 날 사용자가 정한 자리별 규칙 · 2027-01-02 사용자 지시로 순서와 현지착 표기를 바꿈) — 순수 함수만 둔다(화면 · 서버 공용, 저장소를 읽지 않는다).
 *
 * 규칙: **항공(현지착) → 지역 → 호텔 → 골프장 → 이동(차량)** 순서로, 등록해 둔 기초데이터의 코드를 이어 붙인다.
 * 자리별 글자 수는 항공 2 · 지역 3 · 호텔 4 · 골프장 2 · 이동 2 = 13자(예: `RS` `TAK` `SK03` `SG` `MV`, 현지착은 `NN` `BEP` `PH02` `BT` `B3`).
 * - 담당자가 코드를 손으로 적지 않는다: 여행상품에서 고른 지역 · 항공사 · 호텔 · 골프장 · 차량의 코드로 만든다.
 * - 지역 코드는 지역 관리의 슬러그(공항 코드처럼 **영문 3자**, 예: 다카마쓰 TAK), 항공은 여행상품의 항공사 코드.
 * - 호텔 · 골프장 · 이동의 기초 코드는 **영문 · 숫자 2자**로 고정한다.
 * - 호텔 자리 = 호텔 코드 2자 + 박수 2자리(사카이데 3박 → `SK03`). 호텔을 나눠 묵으면 호텔마다 코드 앞글자 + 그 호텔 박수를
 *   숙박 순서대로 잇는다(SK 2박 + JQ 1박 → `S2J1`).
 * - 골프장 자리 = 골프장이 한 곳이면 그 코드 2자, 여러 곳이면 골프장마다 코드 앞글자를 라운드 순서대로 잇는다(SH · EH · MG → `SEM`).
 * - 박수는 호텔 자리에 들어간다. 그 밖의 옵션(홀수 · 기타 원가)은 코드에 넣지 않는다 — 구성과 박수가 같은 여행상품은 코드가 같다.
 * - 항공 자리는 항공 포함 · 현지착 모두 **2자**다. 항공 미포함(현지착)은 `NN`, 구성에 없는 자리(호텔 · 골프장 · 이동 없음)는 `00` 으로 채운다(설정 › 상품 코드의 표기 — 기본 NN · 00).
 * - 코드는 저장하지 않고 읽을 때마다 이 함수로 만든다. 기초 코드를 고치면 그 코드를 쓰는 상품 코드가 함께 바뀐다.
 */
export type CodeSlot = "region" | "air" | "hotel" | "golf" | "vehicle";
export const CODE_SLOTS: CodeSlot[] = ["air", "region", "hotel", "golf", "vehicle"];
export const SLOT_LABEL: Record<CodeSlot, string> = { air: "항공", region: "지역", hotel: "호텔", golf: "골프장", vehicle: "이동(차량)" };
/** 지역 코드는 영문 3자, 호텔 · 골프장 · 이동의 기초 코드는 영문 · 숫자 2자 */
export const REGION_LEN = 3, ITEM_LEN = 2;
/** 항공 자리(항공사 코드 · 현지착 표기)는 2자 */
export const AIR_LEN = 2;
/** 기준 길이: 항공 2 + 지역 3 + 호텔 4 + 골프장 2 + 이동 2. 넘어도 막지 않고 화면에 알리기만 한다 */
export const CODE_MAX = 13;

/** 설정 › 상품 코드 설정의 칸 이름(`cms-settings`). 저장 API 가 이 이름으로 형식을 검사한다 */
export const CODE_SETTING_PREFIX = "pcode_";
export interface CodeRule { noAir: string; noHotel: string; noGolf: string; noVehicle: string }
export const CODE_RULE_DEFAULT: CodeRule = { noAir: "NN", noHotel: "00", noGolf: "00", noVehicle: "00" };
const RULE_KEYS: Record<keyof CodeRule, string> = { noAir: "pcode_no_air", noHotel: "pcode_no_hotel", noGolf: "pcode_no_golf", noVehicle: "pcode_no_vehicle" };

/** 코드로 쓸 수 있는 글자만 남긴다(영문 대문자 · 숫자) */
export const cleanCode = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
/** 지역 코드로 쓸 수 있는 글자만 남긴다(영문 대문자) */
export const cleanRegionCode = (v: unknown) => String(v ?? "").toUpperCase().replace(/[^A-Z]/g, "");
/** 호텔 · 골프장 · 이동의 기초 코드 형식이 틀리면 이유를 돌려준다. 빈 값은 ‘아직 안 정함’이라 통과 */
export function codeProblem(v: unknown): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  if (!/^[A-Za-z0-9]+$/.test(raw)) return "코드는 영문과 숫자만 적습니다(띄어쓰기 · 기호 없이)";
  if (raw.length !== ITEM_LEN) return `코드는 영문 · 숫자 ${ITEM_LEN}자로 적습니다(예: SK)`;
  return null;
}
/** 지역 코드의 형식이 틀리면 이유를 돌려준다(공항 코드처럼 영문 3자). 빈 값은 ‘아직 안 정함’이라 통과 */
export function regionProblem(v: unknown): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  return new RegExp(`^[A-Za-z]{${REGION_LEN}}$`).test(raw) ? null : `지역 코드는 공항 코드처럼 영문 ${REGION_LEN}자로 적습니다(예: TAK)`;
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
  // 항공 자리는 2자로 고정(2027-01-02 사용자 지시) — 예전 표기(NON 등 2자가 아닌 값)가 설정에 남아 있으면 기본값 NN 으로 읽는다
  const noAir = pick("noAir").length === AIR_LEN ? pick("noAir") : CODE_RULE_DEFAULT.noAir;
  return { noAir, noHotel: pick("noHotel"), noGolf: pick("noGolf"), noVehicle: pick("noVehicle") };
}

/** 지역 관리(`taxonomy-regions`)의 슬러그가 지역 코드다. 영문 3자가 아닌 슬러그(예: jeju · hokkaido)는 코드로 치지 않는다 */
export const regionCode = (slug: unknown) => (String(slug ?? "").trim() && !regionProblem(slug) ? cleanRegionCode(slug) : "");
/** 저장돼 있는 기초 코드가 지금 규칙(2자)에 맞는가. 맞지 않는 코드는 상품 코드에 넣지 않고 ‘코드 없음’으로 친다 */
export const validCode = (v: unknown) => { const c = cleanCode(v); return c && !codeProblem(c) ? c : ""; };

export interface CodeItem { id: string; name: string; region: string; code?: string }
export interface CodeRegion { name: string; code: string }
/** 상품 코드를 만드는 데 쓰는 기초데이터(이름 · 코드만) */
export interface CodeBase { regions: CodeRegion[]; hotels: CodeItem[]; courses: CodeItem[]; vehicles: CodeItem[]; rule: CodeRule }

/** ok = 코드 있음, none = 구성에 없는 자리(설정의 표기로 채움), missing = 기초데이터에 코드가 아직 없음 */
export type SlotState = "ok" | "none" | "missing";
export interface CodePart { slot: CodeSlot; label: string; text: string; state: SlotState; from: string; note?: string }
export interface ProductCode { code: string; complete: boolean; parts: CodePart[]; missing: string[]; over: boolean }

export type CodeInput = Pick<Product, "region" | "airline" | "hotelId" | "golfCourseIds" | "vehicleRuleId" | "nights"> & Partial<Pick<Product, "saleType" | "stays">>;
const HOLE = "?";
const count = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const two = (n: number) => String(n).padStart(2, "0");
/** 앞글자가 겹치면 이어 붙인 코드만으로는 어느 항목인지 가릴 수 없다 */
const sameInitial = (codes: string[]) => { const c = codes.filter(Boolean).map((x) => x[0]); return new Set(c).size < c.length; };

/**
 * 여행상품 한 장의 상품 코드.
 * - 호텔 한 곳: 호텔 코드 2자 + 박수 2자리. 나눠 묵기: 호텔마다 코드 앞글자 + 그 호텔 박수(이어서 묵는 같은 호텔은 한 번으로 합친다).
 * - 골프장 한 곳: 그 코드 2자. 여러 곳: 골프장마다 코드 앞글자(같은 골프장을 여러 번 쳐도 한 번만, 처음 나온 순서대로).
 * 빠진 코드가 있으면 그 자리를 `?` 로 두고 complete 를 false 로 돌려준다 — 미완성 코드를 완성된 것처럼 내보내지 않는다.
 */
export function productCode(p: CodeInput, base: CodeBase): ProductCode {
  const parts: CodePart[] = [];
  const missing: string[] = [];
  const push = (slot: CodeSlot, text: string, from: string, opt: { none?: boolean; lack?: string[]; note?: string } = {}) => {
    const lack = opt.lack ?? [];
    for (const n of lack) missing.push(`${SLOT_LABEL[slot]}: ${n}`);
    parts.push({ slot, label: SLOT_LABEL[slot], text, state: opt.none ? "none" : lack.length ? "missing" : "ok", from, ...(opt.note ? { note: opt.note } : {}) });
  };
  const find = (list: CodeItem[], id: string) => { const it = list.find((x) => x.id === id); return { name: it?.name ?? "등록되지 않은 항목", code: it ? validCode(it.code) : "" }; };

  const land = (p.saleType ?? "air") === "land";
  if (land) push("air", base.rule.noAir, "항공 미포함(현지착)", { none: true });
  else { const air = cleanCode(p.airline); push("air", air || HOLE.repeat(AIR_LEN), air ? `항공사 ${air}` : "항공사 코드 없음", air ? {} : { lack: ["항공사 코드 없음"] }); }

  const regionName = (p.region ?? "").trim();
  const rc = base.regions.find((r) => r.name.trim() === regionName)?.code ?? "";
  push("region", rc || HOLE.repeat(REGION_LEN), regionName || "지역 없음", rc ? {} : { lack: [regionName || "지역 없음"] });

  // 호텔: 숙박 순서대로, 이어서 묵는 같은 호텔은 한 번으로 합친다
  const stays: { hotelId: string; nights: number }[] = [];
  for (const s of (p.stays?.length ? p.stays : [{ hotelId: p.hotelId, nights: p.nights }]).filter((x) => x.hotelId)) {
    const last = stays[stays.length - 1];
    if (last && last.hotelId === s.hotelId) last.nights += count(s.nights); else stays.push({ hotelId: s.hotelId, nights: count(s.nights) });
  }
  if (!stays.length) push("hotel", base.rule.noHotel, "호텔 없음", { none: true });
  else if (stays.length === 1) {
    const h = find(base.hotels, stays[0].hotelId), n = stays[0].nights;
    push("hotel", (h.code || HOLE.repeat(ITEM_LEN)) + (n ? two(n) : HOLE.repeat(2)), n ? `${h.name} ${n}박` : h.name, { lack: [...(h.code ? [] : [h.name]), ...(n ? [] : ["박수 없음"])] });
  } else {
    const segs = stays.map((s) => ({ ...find(base.hotels, s.hotelId), id: s.hotelId, n: s.nights }));
    const distinct = [...new Map(segs.map((x) => [x.id, x.code])).values()];
    push("hotel", segs.map((x) => (x.code ? x.code[0] : HOLE) + (x.n ? String(x.n) : HOLE)).join(""), segs.map((x) => `${x.name} ${x.n}박`).join(" + "), {
      lack: [...new Set(segs.filter((x) => !x.code).map((x) => x.name)), ...(segs.some((x) => !x.n) ? ["박수 없음"] : [])],
      note: `나눠 묵는 숙박 — 호텔마다 코드 앞글자 + 박수${sameInitial(distinct) ? " · 앞글자가 같은 호텔이 있어 코드만으로는 구분되지 않습니다" : ""}`,
    });
  }

  // 골프장: 처음 나온 순서대로, 같은 골프장은 한 번만
  const courseIds = [...new Set((p.golfCourseIds ?? []).filter(Boolean))];
  if (!courseIds.length) push("golf", base.rule.noGolf, "골프장 없음", { none: true });
  else if (courseIds.length === 1) { const c = find(base.courses, courseIds[0]); push("golf", c.code || HOLE.repeat(ITEM_LEN), c.name, c.code ? {} : { lack: [c.name] }); }
  else {
    const segs = courseIds.map((id) => find(base.courses, id));
    push("golf", segs.map((x) => (x.code ? x.code[0] : HOLE)).join(""), segs.map((x) => x.name).join(" · "), {
      lack: segs.filter((x) => !x.code).map((x) => x.name),
      note: `골프장 ${segs.length}곳 — 골프장마다 코드 앞글자${sameInitial(segs.map((x) => x.code)) ? " · 앞글자가 같은 골프장이 있어 코드만으로는 구분되지 않습니다" : ""}`,
    });
  }

  if (!p.vehicleRuleId) push("vehicle", base.rule.noVehicle, "이동 없음", { none: true });
  else { const v = find(base.vehicles, p.vehicleRuleId); push("vehicle", v.code || HOLE.repeat(ITEM_LEN), v.name, v.code ? {} : { lack: [v.name] }); }

  const code = parts.map((x) => x.text).join("");
  return { code, complete: !missing.length, parts, missing, over: code.length > CODE_MAX };
}

/** 같은 지역 · 같은 종류에서 코드가 겹치는 항목(코드 → 이름들). 겹쳐도 막지 않고 화면에 알린다(패키지 그린피 · 박수별 차량 규칙처럼 일부러 같은 코드를 쓰는 경우가 있다) */
export function sharedCodes(list: CodeItem[]): Map<string, string[]> {
  const by = new Map<string, string[]>();
  for (const it of list) { const c = cleanCode(it.code); if (!c) continue; const k = `${it.region}|${c}`; by.set(k, [...(by.get(k) ?? []), it.name]); }
  return new Map([...by].filter(([, names]) => names.length > 1));
}
export const sharedKey = (it: Pick<CodeItem, "region" | "code">) => `${it.region}|${cleanCode(it.code)}`;
/**
 * 같은 지역 · 같은 종류에서 코드의 **앞글자**가 같은(코드 자체는 다른) 항목: id → 그 항목들의 이름.
 * 나눠 묵는 호텔 · 여러 곳을 도는 골프장은 앞글자만 상품 코드에 들어가서, 앞글자가 같으면 그 자리에서 구분되지 않는다.
 * 저장은 막지 않고 기초데이터 화면의 그 줄에 알린다(2026-12-09 사용자 결정). 코드가 통째로 같은 항목은 `sharedCodes` 가 따로 알린다.
 */
export function initialClashes(list: CodeItem[]): Map<string, string[]> {
  const coded = list.map((it) => ({ it, code: validCode(it.code) })).filter((x) => x.code);
  const out = new Map<string, string[]>();
  for (const a of coded) {
    const names = coded.filter((b) => b.it.id !== a.it.id && b.it.region === a.it.region && b.code[0] === a.code[0] && b.code !== a.code).map((b) => b.it.name);
    if (names.length) out.set(a.it.id, names);
  }
  return out;
}

/** 기초데이터 · 상품 코드 화면(`/mng/products/codes`)이 받는 값. 만드는 곳은 `codes-service.ts` 의 `codeBoard` — 이름과 코드만 싣고 단가 · 원가는 싣지 않는다 */
export type MasterKind = "hotel" | "golf" | "vehicle";
export const KIND_LABEL: Record<MasterKind, string> = { hotel: "호텔", golf: "골프장", vehicle: "이동(차량 · 렌터카)" };
/** registered = 지역 관리에 등록된 지역. false 면 원가표 · 여행상품에서만 쓰이는 이름이라 먼저 등록해야 코드가 붙는다 */
/**
 * near — 원가표 · 여행상품이 쓰는 이름이 지역 관리에 없는데, 한 글자만 다른 이름으로 등록된(그리고 아무 데도 쓰이지 않는) 지역이 있을 때 그 지역.
 * 예: 원가표는 ‘다카마쓰’, 지역 관리는 ‘다카마츠’. 화면이 ‘같은 지역이면 잇기’를 권한다.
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
/**
 * used = 이 항목을 쓰는 여행상품 수(쓰는 여행상품마다 이 항목의 코드 또는 앞글자가 상품 코드에 들어간다),
 * shared = 같은 지역에서 코드가 통째로 같은 항목, clash = 코드는 다르지만 앞글자가 같은 항목(호텔 · 골프장만 — 이동은 코드 2자가 통째로 들어가 해당 없다)
 */
export interface BoardItem extends CodeItem { used: number; shared: string[]; clash: string[] }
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
