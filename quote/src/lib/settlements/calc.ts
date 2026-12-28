import type { PayStatus, PayTiming, Product, QuoteRow, Settlement, SettlementCategory, SettlementLine } from "@/types";
import { airlineName } from "@/lib/format";
import { whoCan } from "@/lib/auth/roles";

/**
 * 정산 계산(순수 함수) — 화면·엑셀·API 공용.
 * 원화 합계 = 직접 정한 값(amountKrw)이 있으면 그 값, 없으면 단가 × 수량 × 환율.
 * 수익 = 판매금액 + 기타수익 − 지급 합계.
 */
export const CATEGORY_LABEL: Record<SettlementCategory, string> = { air: "항공비", hotel: "호텔비", golf: "골프비", vehicle: "차량·이동비", meal: "식비", insurance: "보험료", etc: "기타경비", income: "기타수익" };
export const CATEGORIES: SettlementCategory[] = ["air", "hotel", "golf", "vehicle", "meal", "insurance", "etc", "income"];
export const COST_CATEGORIES = CATEGORIES.filter((c) => c !== "income");
export const TIMING_LABEL: Record<PayTiming, string> = { direct: "직불", deferred: "후불", prepaid: "선급" };
export const PAY_LABEL: Record<PayStatus, string> = { unpaid: "미지급", requested: "지급요청", paid: "지급완료" };
export const PAY_STATUSES: PayStatus[] = ["unpaid", "requested", "paid"];
/** `line.pay` 권한이 없는 계정(담당자)에게 잠기는 지급완료 줄의 이유 문구(서버·화면 공용) */
export const paidLockMessage = (lines = 1) => `지급완료된 ${lines > 1 ? `${lines}줄` : "줄"}입니다. ${whoCan("line.pay")}`;
/**
 * `line.pay` 권한 없이 지급완료된 줄을 없애려 할 때의 앞 문장(줄 지우기 · 원가 가져오기 · 정산 삭제). 지급완료된 줄을 지우는 것은 지급완료를 되돌리는 것과 같다.
 * 뒤에 `whoCan("line.pay")`(화면) 또는 `denyMessage(actor, "line.pay")`(서버)를 붙여 쓴다.
 */
export const paidRemoveNote = (what: "line" | "reload" | "settlement" = "line") => (
  what === "settlement" ? "지급완료된 줄이 있는 정산은 지울 수 없습니다."
    : what === "reload" ? "지급완료된 줄이 새 원가에는 없어(구분·거래처·내역이 달라짐) 원가를 다시 가져올 수 없습니다."
    : "지급완료된 줄은 지울 수 없습니다."
);
export const paidRemoveMessage = (what: "line" | "reload" | "settlement" = "line") => `${paidRemoveNote(what)} ${whoCan("line.pay")}`;
/** 줄의 내용: 지급 정보(상태·요청일·지급일)·직후불·비고를 뺀 칸. 확정된 정산에서 잠기는 칸과 같다 */
const LINE_BODY = ["category", "supplier", "item", "currency", "unitAmount", "qty", "exchangeRate", "amountKrw", "source"] as const;
/** 저장 스키마가 글자 칸의 앞뒤 공백을 떼므로(여행상품에서 온 이름에 공백이 있으면 저장된 값과 화면이 보낸 값이 달라진다) 글자는 공백을 떼고 견준다 */
const bodyValue = (v: unknown) => (typeof v === "string" ? v.trim() : v ?? null);
/** 두 줄의 내용(구분·거래처·내역·화폐·단가·수량·환율·원화합계)이 같은가. 비어 있는 원화합계(null · undefined)는 같은 값으로 보고, 글자 칸은 앞뒤 공백을 떼고 견준다 */
export const sameLineBody = (a: SettlementLine, b: SettlementLine) => LINE_BODY.every((k) => bodyValue(a[k]) === bodyValue(b[k]));
/**
 * `line.pay` 권한 없이 지급완료된 줄의 내용을 고치려 할 때의 앞 문장(저장 · 원가 가져오기). 나간 돈의 기록이 바뀌므로 지급완료 되돌리기와 같은 권한을 본다.
 * 뒤에 `whoCan("line.pay")`(화면) 또는 `denyMessage(actor, "line.pay")`(서버)를 붙여 쓴다.
 */
export const paidEditNote = (what: "line" | "reload" = "line") => (
  what === "reload" ? "지급완료된 줄의 금액이 새 원가와 달라 원가를 다시 가져올 수 없습니다."
    : "지급완료된 줄의 구분·거래처·내역·금액은 고칠 수 없습니다(비고·직후불은 고칠 수 있습니다)."
);
export const paidEditMessage = (what: "line" | "reload" = "line") => `${paidEditNote(what)} ${whoCan("line.pay")}`;

export const lineKrw = (l: SettlementLine) => Math.round(l.amountKrw ?? l.unitAmount * l.qty * (l.currency === "JPY" ? l.exchangeRate : 1));
/** 외화(엔) 합계 — 엔화 줄만 */
export const lineForeign = (l: SettlementLine) => (l.currency === "JPY" ? l.unitAmount * l.qty : 0);

export interface SettlementTotals {
  byCategory: Record<SettlementCategory, number>; // 원화 합계
  cost: number; // 지급 합계(기타수익 제외)
  income: number; // 기타수익
  profit: number; // 판매금액 + 기타수익 − 지급 합계
  profitRate: number | null; // 수익 ÷ 판매금액
  perPerson: number | null; // 1인당 수익
  receivable: number; // 미수금 = 판매금액 − 입금액
  paid: number; // 지급완료 원화
  unpaid: number; // 아직 안 준 원화
  unpaidJpy: number; // 아직 안 준 엔화
  payLines: number; // 지급 대상 줄 수
  paidLines: number;
}
export function totalsOf(s: Pick<Settlement, "lines" | "saleAmount" | "paidAmount" | "people">): SettlementTotals {
  const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<SettlementCategory, number>;
  let paid = 0, unpaid = 0, unpaidJpy = 0, payLines = 0, paidLines = 0;
  for (const l of s.lines) {
    const krw = lineKrw(l);
    byCategory[l.category] += krw;
    if (l.category === "income") continue;
    payLines++;
    if (l.payStatus === "paid") { paid += krw; paidLines++; } else { unpaid += krw; unpaidJpy += lineForeign(l); }
  }
  const income = byCategory.income;
  const cost = COST_CATEGORIES.reduce((a, c) => a + byCategory[c], 0);
  const profit = s.saleAmount + income - cost;
  return { byCategory, cost, income, profit, profitRate: s.saleAmount ? profit / s.saleAmount : null, perPerson: s.people ? profit / s.people : null, receivable: s.saleAmount - s.paidAmount, paid, unpaid, unpaidJpy, payLines, paidLines };
}

/** 진행 단계: 마감 > 확정 > 진행중 */
export const stageOf = (s: Pick<Settlement, "confirmed" | "closed">) => (s.closed ? "closed" : s.confirmed ? "confirmed" : "open");
export const STAGE_LABEL = { open: "정산중", confirmed: "정산확정", closed: "마감" } as const;

const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
let seq = 0;
export const newLineId = () => `ln_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const MEAL = /식|조식|중식|석식|바베큐|뷔페|구이|도시락|meal|dinner|lunch/i;

/**
 * 여행상품의 그 출발일 계산 결과 → 정산 항목.
 * 호텔은 호텔별로, 골프는 라운드별로, 차량·기타 원가는 항목별로 한 줄씩 만든다. 금액은 1인 단가, 수량은 인원.
 * 여행상품에서 합계를 수동으로 고친 날은 박·라운드별 값이 합계와 맞지 않으므로 한 줄로 묶는다.
 */
export function linesFromCost(product: Product, row: QuoteRow, people: number, vehicleName: string): SettlementLine[] {
  const rate = product.exchangeRate;
  const base = { qty: people, timing: "deferred" as PayTiming, payStatus: "unpaid" as PayStatus, source: "cost" as const };
  const out: SettlementLine[] = [];
  const add = (l: Omit<SettlementLine, "id" | "qty" | "timing" | "payStatus" | "source">) => out.push({ id: newLineId(), ...base, ...l });

  if (product.saleType !== "land") {
    const fare = typeof row.airIndiv === "number" ? row.airIndiv : 0;
    add({ category: "air", supplier: airlineName(product.airline), item: `${product.outbound.flightNo}/${product.inbound.flightNo} 왕복 (${md(row.date)}~${md(row.returnDate)})`, currency: "KRW", unitAmount: fare, exchangeRate: 1, ...(typeof row.airIndiv === "number" ? {} : { memo: `여행상품의 항공 운임이 ${row.airIndiv} — 금액을 넣어 주세요` }) });
    if (row.airSurchargeKrw) add({ category: "air", supplier: airlineName(product.airline), item: "항공추가금", currency: "KRW", unitAmount: row.airSurchargeKrw, exchangeRate: 1 });
  }

  const nights = row.breakdown.hotelNights;
  if (row.override.hotelJpy != null) {
    add({ category: "hotel", supplier: [...new Set(nights.map((n) => n.hotelName))].join(" + "), item: `숙박 ${nights.length}박 (${md(row.date)}~${md(row.returnDate)})`, currency: "JPY", unitAmount: row.hotelJpy, exchangeRate: rate, memo: "여행상품에 그 날짜 합계를 직접 넣은 값" });
  } else {
    // 같은 호텔에 이어서 묵는 박은 한 줄로
    for (let i = 0; i < nights.length; ) {
      let j = i;
      while (j + 1 < nights.length && nights[j + 1].hotelId === nights[i].hotelId) j++;
      const part = nights.slice(i, j + 1);
      add({ category: "hotel", supplier: part[0].hotelName, item: `숙박 ${part.length}박 (${md(part[0].date)}${part.length > 1 ? `~${md(part.at(-1)!.date)}` : ""} 체크인)`, currency: "JPY", unitAmount: part.reduce((a, n) => a + n.jpy, 0), exchangeRate: rate });
      i = j + 1;
    }
  }

  const rounds = row.breakdown.golfRounds;
  if (row.override.golfJpy != null) {
    add({ category: "golf", supplier: [...new Set(rounds.map((r) => r.courseName))].join(" + "), item: `그린피 ${rounds.length}회`, currency: "JPY", unitAmount: row.golfJpy, exchangeRate: rate, memo: "여행상품에 그 날짜 합계를 직접 넣은 값" });
  } else {
    for (const r of rounds) add({ category: "golf", supplier: r.courseName, item: `${md(r.date)} ${r.holes}H${r.style ? ` ${r.style}` : ""} 그린피`, currency: "JPY", unitAmount: r.jpy, exchangeRate: rate });
  }

  if (row.vehicleKrw) add({ category: "vehicle", supplier: vehicleName || "차량", item: "차량·이동", currency: "KRW", unitAmount: row.vehicleKrw, exchangeRate: 1 });

  if (row.override.extrasKrw != null) {
    if (row.extrasKrw) add({ category: "etc", supplier: "", item: (product.extras ?? []).map((e) => e.label).join(" + ") || "기타 원가", currency: "KRW", unitAmount: row.extrasKrw, exchangeRate: 1, memo: "여행상품에 그 날짜 합계를 직접 넣은 값" });
  } else {
    for (const e of product.extras ?? []) {
      const category: SettlementCategory = MEAL.test(e.label) ? "meal" : "etc";
      if (e.krw) add({ category, supplier: "", item: e.label, currency: "KRW", unitAmount: e.krw, exchangeRate: 1 });
      if (e.jpy) add({ category, supplier: "", item: e.label, currency: "JPY", unitAmount: e.jpy, exchangeRate: rate });
    }
  }
  return out;
}

/** 여행상품 기준 1인 판매가: 그 날짜에 넣어 둔 실제 판매가 → 없으면 첫 마진 판매가(천원 단위 반올림) */
export function salePerPersonOf(row: QuoteRow): number {
  if (row.salePriceKrw) return row.salePriceKrw;
  const first = row.salesIndiv[0];
  return typeof first === "number" ? Math.round(first / 1000) * 1000 : 0;
}

/* ---------- 여러 정산을 묶어 보는 값(현황·수익·지급 화면과 엑셀 공용) ---------- */
export type SettlementStage = keyof typeof STAGE_LABEL;
export const STAGES: SettlementStage[] = ["open", "confirmed", "closed"];
/** 단계 표시 색(정산 현황 · 정산 상세 · 예약 화면 공용 — 서버 컴포넌트에서도 쓰므로 클라이언트 컴포넌트 파일에 두지 않는다) */
export const STAGE_CHIP: Record<SettlementStage, string> = { open: "admin-chip admin-chip--warning", confirmed: "admin-chip", closed: "admin-chip admin-chip--gray" };
export const RECEIPT_METHOD_LABEL = { bank: "계좌이체", card: "카드", cash: "현금", etc: "기타" } as const;

export interface GroupSummary {
  key: string;
  count: number;
  people: number;
  sale: number;
  byCategory: Record<SettlementCategory, number>;
  cost: number;
  income: number;
  profit: number;
  profitRate: number | null;
  perPerson: number | null;
  paidIn: number; // 입금 합계
  receivable: number; // 미수금
  unpaid: number; // 거래처에 아직 안 준 금액(원)
  unpaidJpy: number;
}
type Summable = Pick<Settlement, "lines" | "saleAmount" | "paidAmount" | "people">;
export function sumOf(key: string, list: Summable[]): GroupSummary {
  const g: GroupSummary = { key, count: 0, people: 0, sale: 0, byCategory: Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<SettlementCategory, number>, cost: 0, income: 0, profit: 0, profitRate: null, perPerson: null, paidIn: 0, receivable: 0, unpaid: 0, unpaidJpy: 0 };
  for (const s of list) {
    const t = totalsOf(s);
    g.count++; g.people += s.people; g.sale += s.saleAmount; g.cost += t.cost; g.income += t.income; g.profit += t.profit; g.paidIn += s.paidAmount; g.receivable += t.receivable; g.unpaid += t.unpaid; g.unpaidJpy += t.unpaidJpy;
    for (const c of CATEGORIES) g.byCategory[c] += t.byCategory[c];
  }
  g.profitRate = g.sale ? g.profit / g.sale : null;
  g.perPerson = g.people ? g.profit / g.people : null;
  return g;
}
/** keyOf 로 묶은 합계(키 오름차순) */
export function summarize<T extends Summable>(list: T[], keyOf: (s: T) => string): GroupSummary[] {
  const by = new Map<string, T[]>();
  for (const s of list) { const k = keyOf(s); by.set(k, [...(by.get(k) ?? []), s]); }
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b, "ko")).map(([k, v]) => sumOf(k, v));
}

/** 지급 내역 한 줄 = 정산의 지급 항목 한 줄(기타수익 제외) */
export interface PayableRow {
  settlementId: string; code: string; departDate: string; productName: string; customerName: string; region: string; stage: SettlementStage;
  line: SettlementLine; krw: number; foreign: number;
}
export function payablesOf(list: Settlement[]): PayableRow[] {
  return list.flatMap((s) => s.lines.filter((l) => l.category !== "income").map((line) => ({ settlementId: s.id, code: s.code, departDate: s.departDate, productName: s.productName, customerName: s.customerName, region: s.region, stage: stageOf(s) as SettlementStage, line, krw: lineKrw(line), foreign: lineForeign(line) })));
}
