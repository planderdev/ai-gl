import type { MoneyOrLabel, Product } from "@/types";

/**
 * 유류할증료 기준 자료(부가정보 › 유류할증료)의 계산·표기. 저장소를 읽지 않는 순수 함수만 둔다.
 * 한 줄 = 항공사 + 노선 + 적용 기간 + 금액. 여행상품의 월별 유택(유류할증 + 택스, 1인 왕복)과 같은 기준으로 맞춰 본다.
 */
export interface Surcharge {
  id: string;
  airline: string; // 항공사 코드(대문자). 교통편의 코드, 여행상품의 항공사 코드와 같다
  region: string;
  origin: string; // 출발 공항. 비우면 모든 출발지
  arrive: string; // 도착 공항(인). 비우면 모든 노선
  leave: string; // 귀국 출발 공항(아웃). 비우면 도착 공항과 같다
  start: string; // 적용 시작일 YYYY-MM-DD(비우면 처음부터)
  end: string; // 적용 종료일(비우면 계속)
  basis: "round" | "oneway";
  fuelKrw: number;
  taxKrw: number;
  memo: string;
  active: boolean;
  updatedAt: string;
}
export const BASIS_LABEL: Record<Surcharge["basis"], string> = { round: "왕복", oneway: "편도" };

/** 1인 왕복 합계(여행상품의 유택과 같은 기준). 편도로 적은 줄은 두 배 */
export const roundTripKrw = (s: Pick<Surcharge, "basis" | "fuelKrw" | "taxKrw">) => (s.fuelKrw + s.taxKrw) * (s.basis === "oneway" ? 2 : 1);

/** 기준일에 그 줄이 어떤 상태인지: 적용 중 · 적용 예정 · 지난 것 · 중지 */
export type Phase = "now" | "next" | "past" | "off";
export const PHASE_LABEL: Record<Phase, string> = { now: "적용 중", next: "적용 예정", past: "지난 금액", off: "중지" };
export const PHASE_CHIP: Record<Phase, string> = { now: "admin-chip admin-chip--success", next: "admin-chip admin-chip--warning", past: "admin-chip admin-chip--gray", off: "admin-chip admin-chip--danger" };
export const phaseOf = (s: Pick<Surcharge, "active" | "start" | "end">, day: string): Phase => (!s.active ? "off" : s.start && day < s.start ? "next" : s.end && day > s.end ? "past" : "now");

const leaveOf = (s: Pick<Surcharge, "arrive" | "leave">) => s.leave || s.arrive;
/** 같은 노선끼리 묶는 열쇠(항공사 + 출발 + 인 + 아웃) */
export const routeKey = (s: Pick<Surcharge, "airline" | "origin" | "arrive" | "leave">) => [s.airline, s.origin, s.arrive, leaveOf(s)].join("|");
/** ICN → TAK (아웃이 다르면 ICN → TAK / KIX → ICN). 비운 공항은 ‘전체’ */
export function routeText(s: Pick<Surcharge, "origin" | "arrive" | "leave">) {
  const o = s.origin || "전체", a = s.arrive || "전체";
  return s.leave && s.leave !== s.arrive ? `${o} → ${a} / ${s.leave} → ${o}` : `${o} → ${a}`;
}

export interface Leg { airline: string; origin: string; arrive: string; leave: string }
/** 그 노선에 맞는 정도. 0 = 안 맞음, 클수록 더 구체적으로 맞는다(공항을 비운 줄은 그 항공사의 모든 노선에 맞는다) */
function fit(s: Surcharge, leg: Leg) {
  if (!s.airline || s.airline !== leg.airline) return 0;
  if (s.origin && s.origin !== leg.origin) return 0;
  if (s.arrive && s.arrive !== leg.arrive) return 0;
  if (s.arrive && leaveOf(s) !== leg.leave) return 0;
  return 1 + (s.origin ? 1 : 0) + (s.arrive ? 2 : 0);
}
/**
 * 그 노선 · 그 날에 적용되는 줄 하나(사용 중인 줄만). 여러 줄이 맞으면 공항까지 적은 줄, 그다음 시작일이 늦은 줄을 고른다.
 */
export function inEffect(rows: Surcharge[], leg: Leg, day: string): Surcharge | null {
  const hit = rows.map((s) => ({ s, f: fit(s, leg) })).filter((x) => x.f > 0 && phaseOf(x.s, day) === "now");
  hit.sort((a, b) => b.f - a.f || b.s.start.localeCompare(a.s.start) || b.s.updatedAt.localeCompare(a.s.updatedAt));
  return hit[0]?.s ?? null;
}
/** 그 달에 쓸 기준: 그 달 1일에 적용되는 줄, 없으면 그 달 안에 시작하는 줄 가운데 가장 이른 것 */
export function forMonth(rows: Surcharge[], leg: Leg, month: string): Surcharge | null {
  const first = inEffect(rows, leg, `${month}-01`);
  if (first) return first;
  const later = rows.filter((s) => s.active && fit(s, leg) > 0 && s.start.slice(0, 7) === month).sort((a, b) => a.start.localeCompare(b.start));
  return later[0] ? inEffect(rows, leg, later[0].start) : null;
}

/** 여행상품의 그 달 유택과 기준 자료를 맞춰 본 한 줄 */
export type TaxCheckState = "same" | "diff" | "undecided" | "none";
export const TAX_CHECK_LABEL: Record<TaxCheckState, string> = { same: "같음", diff: "다름", undecided: "여행상품 미정", none: "기준 없음" };
export const TAX_CHECK_CHIP: Record<TaxCheckState, string> = { same: "admin-chip admin-chip--success", diff: "admin-chip admin-chip--danger", undecided: "admin-chip admin-chip--warning", none: "admin-chip admin-chip--gray" };
export interface TaxCheck {
  productId: string; productName: string; airline: string; leg: Leg; month: string;
  sheetTax: MoneyOrLabel; // 여행상품에 적힌 그 달 유택
  ref: Surcharge | null; refKrw: number | null; // 기준 자료의 왕복 합계
  diff: number | null; // 여행상품 − 기준
  state: TaxCheckState;
  applicable: boolean; // ‘여행상품에 반영’을 누를 수 있는 줄(금액이 다르거나 여행상품이 미정)
}
/** 여행상품에 적힌 값이 기준 금액으로 바꿔도 되는 값인지: 숫자이거나 ‘미정’일 때만(운항없음 · 마감은 사람이 적은 뜻이 있어 건드리지 않는다) */
export const canReplace = (sheetTax: MoneyOrLabel | undefined, refKrw: number | null): refKrw is number => refKrw != null && refKrw > 0 && (typeof sheetTax === "number" ? sheetTax !== refKrw : sheetTax === "미정");

/** ‘여행상품에 반영’ 요청 한 줄. from · expect 는 화면에서 본 값 — 그사이 바뀌었으면 서버가 건너뛴다 */
export interface TaxApplyItem { productId: string; month: string; from: MoneyOrLabel; expect: number }
export interface TaxApplyResult {
  applied: { productId: string; productName: string; month: string; before: MoneyOrLabel; after: number }[];
  skipped: { productId: string; month: string; reason: string }[];
}
export const legOf = (p: Pick<Product, "airline" | "outbound" | "inbound">): Leg => ({ airline: (p.airline || "").toUpperCase(), origin: p.outbound.origin.toUpperCase(), arrive: p.outbound.destination.toUpperCase(), leave: (p.inbound.origin || p.outbound.destination).toUpperCase() });
/**
 * 항공 포함 여행상품의 월별 유택을 기준 자료와 맞춰 본다(fromMonth 부터). 여기서는 읽기만 한다 — 반영은 `service.ts` 의 `applyTax` 가 한다.
 */
export function checkProducts(products: Product[], rows: Surcharge[], fromMonth: string): TaxCheck[] {
  const out: TaxCheck[] = [];
  for (const p of products) {
    if ((p.saleType ?? "air") !== "air") continue; // 현지착은 유택을 쓰지 않는다
    const leg = legOf(p);
    for (const month of Object.keys(p.groupTaxByMonth ?? {}).filter((m) => /^\d{4}-\d{2}$/.test(m) && m >= fromMonth).sort()) {
      const sheetTax = p.groupTaxByMonth[month];
      const ref = forMonth(rows, leg, month), refKrw = ref ? roundTripKrw(ref) : null;
      const num = typeof sheetTax === "number";
      const state: TaxCheckState = refKrw == null ? "none" : !num ? "undecided" : sheetTax === refKrw ? "same" : "diff";
      out.push({ productId: p.id, productName: p.name, airline: leg.airline, leg, month, sheetTax, ref, refKrw, diff: num && refKrw != null ? sheetTax - refKrw : null, state, applicable: canReplace(sheetTax, refKrw) });
    }
  }
  return out;
}
