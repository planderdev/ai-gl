import type { FlowArrange, FlowDay, FlowItinerary, FlowLocalCash, FlowPayKind, FlowPayMethod, FlowPayStatus, FlowPriceLine, FlowQuoteKind, FlowRound, FlowStay, Inquiry, InquiryFlow, InquiryStatus } from "@/types";
import { addDays, weekdayLabel } from "@/lib/pricing/date";

/**
 * 문의 진행(견적서 확인용 → 결제용 → 결제 → 수배서 → 확정서 · 일정표)의 라벨과 계산 — 화면 · 서버 · 문서가 함께 쓰는 순수 함수.
 * 저장소를 읽지 않는다(읽고 쓰는 일은 `flow-service.ts`). 금액 합계 · 단계 조건은 여기 한 곳에서만 계산한다.
 */
export const QUOTE_KINDS: FlowQuoteKind[] = ["check", "pay"];
export const QUOTE_KIND_LABEL: Record<FlowQuoteKind, string> = { check: "확인용", pay: "결제용" };
export const QUOTE_KIND_HELP: Record<FlowQuoteKind, string> = { check: "고객이 보고 고르는 견적", pay: "고객이 확인한 최종 금액 · 결제 요청의 기준" };
/** 발행된 견적서의 종류. 종류를 적기 전(2026-12-07)에 발행한 견적서는 확인용으로 읽는다 */
export const quoteKindOf = (f: Pick<InquiryFlow, "quote">): FlowQuoteKind | null => (f.quote.issuedAt ? (f.quote.kind === "pay" ? "pay" : "check") : null);
/** 견적서에 유효기간을 두지 않는 대신 싣는 안내(항공 포함 · 판매 유형 미정일 때). 현지착(항공 불포함)은 싣지 않는다 */
export const AIRFARE_NOTICE = "이 견적에는 유효기간을 두지 않습니다. 다만 항공 요금은 발권 전까지 달라질 수 있어, 결제 시점의 항공 요금에 따라 최종 금액이 바뀔 수 있습니다.";
/** 일정 변경 안내(쓰던 견적서 양식의 문구 그대로) */
export const SCHEDULE_TERMS = {
  head: "상기 일정은 여행 표준약관 제 8조, 제 12조의 규정인 아래 조건의 경우에 변경될 수 있습니다.",
  items: [
    "여행자의 안전과 보호를 위하여 여행자의 요청 또는 현지 사정에 의하여 부득이하다고 쌍방이 합의한 경우",
    "천재지변, 전란, 정부의 명령, 운송 · 숙박기관들의 파업 · 휴업 등으로 여행의 목적을 달성할 수 없는 경우",
    "당사의 고의 또는 과실 없이 항공기 · 기차 · 선박 등 교통기관의 연발착 또는 교통 체증 등으로 인하여 계속된 여행 일정 진행이 불가능한 경우",
  ],
};
export const LOCAL_CURRENCIES = ["JPY", "KRW"] as const;
export const LOCAL_CURRENCY_LABEL: Record<FlowLocalCash["currency"], string> = { JPY: "엔", KRW: "원" };
export const localMoney = (c: FlowLocalCash["currency"], v: number) => `${Math.round(v).toLocaleString("ko-KR")}${LOCAL_CURRENCY_LABEL[c]}`;
/** 현지 현금 수취 합계(통화별) */
export const localCashSum = (list: Pick<FlowLocalCash, "currency" | "amount">[]) => LOCAL_CURRENCIES.map((c) => ({ currency: c, amount: list.filter((x) => x.currency === c).reduce((a, x) => a + x.amount, 0) })).filter((x) => x.amount > 0);
export const ARRANGE_KEYS = ["air", "hotel", "golf"] as const;
export type ArrangeKey = (typeof ARRANGE_KEYS)[number];
export const ARRANGE_ITEM_LABEL: Record<ArrangeKey, string> = { air: "항공", hotel: "호텔", golf: "골프장" };
export const FLOW_ARRANGES: FlowArrange[] = ["none", "requested", "confirmed", "na"];
export const FLOW_ARRANGE_LABEL: Record<FlowArrange, string> = { none: "미수배", requested: "수배 요청", confirmed: "수배 확정", na: "해당 없음" };
export const FLOW_ARRANGE_CHIP: Record<FlowArrange, string> = { none: "admin-chip admin-chip--gray", requested: "admin-chip admin-chip--warning", confirmed: "admin-chip admin-chip--success", na: "admin-chip admin-chip--gray" };
export const PAY_KINDS: FlowPayKind[] = ["deposit", "balance", "full"];
export const PAY_KIND_LABEL: Record<FlowPayKind, string> = { deposit: "예약금", balance: "잔금", full: "전액" };
export const PAY_METHODS: FlowPayMethod[] = ["card", "bank"];
export const PAY_METHOD_LABEL: Record<FlowPayMethod, string> = { card: "카드 결제 링크", bank: "계좌 입금" };
export const PAY_STATUS_LABEL: Record<FlowPayStatus, string> = { requested: "결제 대기", paid: "결제 완료", cancelled: "요청 취소" };
export const PAY_STATUS_CHIP: Record<FlowPayStatus, string> = { requested: "admin-chip admin-chip--warning", paid: "admin-chip admin-chip--success", cancelled: "admin-chip admin-chip--gray" };

/** 문서 4종 + 확정서 · 일정표 묶음. 수배서(= 예약서 = 컨펌 요청서)만 내부 문서다 */
export const FLOW_DOCS = ["quote", "booking", "confirm", "itinerary", "pack"] as const;
export type FlowDocKind = (typeof FLOW_DOCS)[number];
export const FLOW_DOC_LABEL: Record<FlowDocKind, string> = { quote: "견적서", booking: "수배서", confirm: "확정서", itinerary: "일정표", pack: "확정서 + 일정표" };
export const FLOW_DOC_ICON: Record<FlowDocKind, string> = { quote: "ri-file-text-line", booking: "ri-send-plane-line", confirm: "ri-file-list-3-line", itinerary: "ri-route-line", pack: "ri-file-copy-2-line" };
export const isInternalDoc = (k: FlowDocKind) => k === "booking";
/** 확정서 · 일정표는 ‘확정서로 변환하기’를 거쳐 출발 확정된 뒤에만 정식 문서로 나간다 */
export const needsConfirm = (k: FlowDocKind) => k === "confirm" || k === "itinerary" || k === "pack";
export const flowHref = (id: string) => `/mng/inquiries/${encodeURIComponent(id)}`;
export const flowDocHref = (id: string, doc: FlowDocKind) => `${flowHref(id)}/docs?doc=${doc}`;
export const flowExcelHref = (id: string, doc: FlowDocKind) => `/api/inquiries/${encodeURIComponent(id)}/docs?doc=${doc}`;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v);
export const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
export const dayText = (iso: string) => (isIsoDay(iso) ? `${Number(iso.slice(0, 4))}년 ${Number(iso.slice(5, 7))}월 ${Number(iso.slice(8, 10))}일(${weekdayLabel(iso)})` : "");
export const dayShort = (iso: string) => (isIsoDay(iso) ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}(${weekdayLabel(iso)})` : "");
let seq = 0;
/** 줄 id(화면에서 줄을 더할 때도 쓴다) */
export const rowId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** 박수: 출발일 ~ 귀국일. 날짜가 비었거나 뒤집혔으면 0 */
export function nightsOf(f: Pick<InquiryFlow, "departDate" | "returnDate">): number {
  if (!isIsoDay(f.departDate) || !isIsoDay(f.returnDate) || f.returnDate < f.departDate) return 0;
  return Math.round((Date.parse(`${f.returnDate}T00:00:00Z`) - Date.parse(`${f.departDate}T00:00:00Z`)) / 86_400_000);
}
export const periodText = (f: Pick<InquiryFlow, "departDate" | "returnDate">) => { const n = nightsOf(f); return isIsoDay(f.departDate) && isIsoDay(f.returnDate) && f.returnDate >= f.departDate ? `${n}박 ${n + 1}일` : ""; };
export const checkOutOf = (s: Pick<FlowStay, "checkIn" | "nights">) => (isIsoDay(s.checkIn) && s.nights > 0 ? addDays(s.checkIn, s.nights) : "");

/* ── 금액 ── */
export const lineTotal = (l: Pick<FlowPriceLine, "unit" | "qty">) => Math.round((Number(l.unit) || 0) * (Number(l.qty) || 0));
const altOf = (l: Pick<FlowPriceLine, "alt">) => (l.alt ?? "").trim();
/** 선택안 이름(적힌 순서, 겹치지 않게). 둘 이상이면 ‘확인용’ 견적이다 — 결제용 견적서 · 결제 요청은 하나만 남긴 뒤에 한다 */
export const altsOf = (f: Pick<InquiryFlow, "priceLines">) => [...new Set(f.priceLines.map(altOf).filter(Boolean))];
/** 합계에 넣는 줄: 공통 줄(선택안 없음) + 첫 선택안의 줄. 선택안이 하나 이하면 모든 줄이다 */
const countedLines = (f: Pick<InquiryFlow, "priceLines">) => { const first = altsOf(f)[0]; return f.priceLines.filter((l) => !altOf(l) || altOf(l) === first); };
export const quoteSubtotal = (f: Pick<InquiryFlow, "priceLines">) => countedLines(f).reduce((a, l) => a + lineTotal(l), 0);
/** 견적 총액 = 판매요금 합계 − 총금액 할인. 선택안이 둘 이상이면 첫 선택안의 금액이다(선택안별 금액은 `quoteAltTotals`) */
export const quoteTotal = (f: Pick<InquiryFlow, "priceLines" | "discount">) => Math.max(0, quoteSubtotal(f) - Math.max(0, Math.round(Number(f.discount) || 0)));
export interface AltTotal { alt: string; subtotal: number; total: number; perPerson: number | null }
/**
 * 선택안별 총합계(공통 줄 + 그 선택안의 줄 − 할인). 선택안이 없으면 한 줄(alt = "").
 * perPerson = 1인 금액(그 안의 줄이 모두 같은 인원일 때만 — 인원이 섞이면 null).
 */
export function quoteAltTotals(f: Pick<InquiryFlow, "priceLines" | "discount">): AltTotal[] {
  const alts = altsOf(f), discount = Math.max(0, Math.round(Number(f.discount) || 0));
  return (alts.length ? alts : [""]).map((alt) => {
    const lines = f.priceLines.filter((l) => !altOf(l) || altOf(l) === alt);
    const subtotal = lines.reduce((a, l) => a + lineTotal(l), 0), total = Math.max(0, subtotal - discount);
    const qtys = [...new Set(lines.filter((l) => l.unit > 0).map((l) => l.qty))];
    return { alt, subtotal, total, perPerson: qtys.length === 1 && qtys[0] > 0 ? Math.round(total / qtys[0]) : null };
  });
}
export interface PaySummary { total: number; requested: number; paid: number; waiting: number; remain: number; unpaid: number }
/**
 * 결제 요약. requested = 취소하지 않은 요청의 합(결제 완료 포함), remain = 아직 요청하지 않은 금액(‘남은 금액 요청하기’의 금액), unpaid = 아직 받지 못한 금액.
 */
export function paySummary(f: Pick<InquiryFlow, "priceLines" | "discount" | "payments">): PaySummary {
  const total = quoteTotal(f);
  const live = f.payments.filter((p) => p.status !== "cancelled");
  const requested = live.reduce((a, p) => a + p.amount, 0), paid = live.filter((p) => p.status === "paid").reduce((a, p) => a + p.amount, 0);
  return { total, requested, paid, waiting: requested - paid, remain: Math.max(0, total - requested), unpaid: Math.max(0, total - paid) };
}
/** 요청 금액이 총액을 넘는가(넘으면 이유 문구). 화면과 서버가 같은 함수로 막는다 */
export function overRequestMessage(f: Pick<InquiryFlow, "priceLines" | "discount" | "payments">, amount: number): string {
  const s = paySummary(f);
  if (s.total <= 0) return "견적 총액이 없습니다. 판매요금을 먼저 넣으세요.";
  if (amount > s.remain) return `요청할 수 있는 금액은 ${won(s.remain)}까지입니다 (총액 ${won(s.total)} · 이미 요청한 금액 ${won(s.requested)}).`;
  return "";
}

/**
 * 결제를 요청해도 되는가(안 되면 이유 문구). 결제 요청은 **결제용 견적서**를 발행한 뒤에만 한다 — 확인용 견적(선택안이 둘 이상일 수 있다)의 금액으로는 요청하지 않는다.
 * 화면과 서버(`addPayment`)가 같은 함수로 막는다.
 */
export function payGateMessage(f: Pick<InquiryFlow, "priceLines" | "quote">): string {
  const alts = altsOf(f);
  if (alts.length > 1) return `견적에 선택안이 ${alts.length}개 있습니다(${alts.join(" · ")}). 고객이 고른 안만 남기고 결제용 견적서를 발행한 뒤 요청하세요.`;
  if (quoteKindOf(f) !== "pay") return quoteKindOf(f) ? "지금 발행된 견적서는 확인용입니다. 고객이 확인한 금액으로 결제용 견적서를 발행한 뒤 요청하세요." : "결제용 견적서를 먼저 발행하세요.";
  return "";
}
/** 입금이 확인된 결제(선금 또는 전액)가 있는가 — 수배를 시작해도 되는 기준 */
export const hasPaid = (f: Pick<InquiryFlow, "payments">) => f.payments.some((p) => p.status === "paid");
export const ARRANGE_START_MESSAGE = "수배는 결제(선금 또는 전액)가 확인된 뒤에 시작합니다. 결제 탭에서 입금을 먼저 확인하세요.";
/** 수배 체크를 ‘수배 요청 · 수배 확정’으로 바꾸려는데 아직 입금이 확인되지 않았으면 이유 문구(화면과 서버 `saveFlow` 가 같은 함수로 막는다). 미수배 · 해당 없음으로 바꾸는 일은 막지 않는다 */
export function arrangeGateMessage(before: Pick<InquiryFlow, "arrange">, next: Pick<InquiryFlow, "arrange" | "payments">): string {
  if (hasPaid(next)) return "";
  return ARRANGE_KEYS.some((k) => before.arrange[k] !== next.arrange[k] && (next.arrange[k] === "requested" || next.arrange[k] === "confirmed")) ? ARRANGE_START_MESSAGE : "";
}

/* ── 단계 조건 ── */
/** 수배 체크가 끝났는가: 해당 없음이 아닌 항목이 모두 수배 확정이고, 확정된 항목이 하나는 있다 */
export const arrangeDone = (f: Pick<InquiryFlow, "arrange">) => ARRANGE_KEYS.every((k) => f.arrange[k] === "confirmed" || f.arrange[k] === "na") && ARRANGE_KEYS.some((k) => f.arrange[k] === "confirmed");
export const arrangeLeft = (f: Pick<InquiryFlow, "arrange">) => ARRANGE_KEYS.filter((k) => f.arrange[k] === "none" || f.arrange[k] === "requested");
/**
 * 그 단계로 넘기기 전에 채워져 있어야 하는 것(빈 배열이면 바로 넘긴다). 조건이 남아 있어도 ‘강제로 넘기기’로 넘길 수 있고, 그때는 이력에 강제로 넘겼다고 남는다.
 * - 견적서 송부: 견적서를 발행했다.
 * - 출발 확정(= 확정서로 변환): 수배 체크(항공 · 호텔 · 골프장)가 모두 확정이고, 결제 완료된 요청(예약금)이 하나는 있다.
 */
export function stageGate(to: InquiryStatus, f: InquiryFlow | null): string[] {
  if (to === "quoted") return f?.quote.issuedAt ? [] : ["견적서를 아직 발행하지 않았습니다"];
  if (to !== "confirmed") return [];
  if (!f) return ["견적 · 수배 · 결제 기록이 없습니다"];
  const out: string[] = [];
  const left = arrangeLeft(f);
  if (left.length) out.push(`수배 확정 전: ${left.map((k) => `${ARRANGE_ITEM_LABEL[k]}(${FLOW_ARRANGE_LABEL[f.arrange[k]]})`).join(" · ")}`);
  else if (!arrangeDone(f)) out.push("수배 확정된 항목이 없습니다");
  if (!f.payments.some((p) => p.status === "paid")) out.push("입금이 확인된 결제 요청(예약금)이 없습니다");
  return out;
}
/** 확정서 · 일정표가 정식 문서로 나가도 되는가 */
export const confirmIssued = (q: Pick<Inquiry, "status">, f: Pick<InquiryFlow, "confirm"> | null) => q.status === "confirmed" && !!f?.confirm.issuedAt;

/* ── 일정표 ── */
export const TOKENS = ["{출발편}", "{귀국편}", "{호텔}", "{골프}"] as const;
export const TOKEN_HELP = "{출발편} · {귀국편} · {호텔} · {골프} 를 적으면 문서를 만들 때 그날의 항공편 · 숙소 · 라운딩으로 바뀝니다.";
const flightText = (f: InquiryFlow, label: "out" | "in") => {
  const x = f.flights.find((v) => v.label === label);
  if (!x || !(x.flightNo || x.dep)) return "";
  return [x.flightNo, x.dep && `${x.dep} ${x.from || ""} 출발`.trim(), x.arr && `${x.arr} ${x.to || ""} 도착`.trim()].filter(Boolean).join(" · ");
};
const roundText = (r: FlowRound) => [r.course || "골프장 미정", r.holes ? `${r.holes}H` : "", r.teeOff ? `티업 ${r.teeOff}` : ""].filter(Boolean).join(" ");
/** 그날 묵는 호텔(체크인 ≤ 날짜 < 체크아웃). 마지막 날은 묵지 않으므로 빈 값 */
export const stayOn = (f: Pick<InquiryFlow, "stays">, date: string) => f.stays.find((s) => isIsoDay(s.checkIn) && s.checkIn <= date && date < checkOutOf(s));
/** 일정 한 줄의 자리표를 그날의 값으로 바꾼다. 값이 없는 자리표만 있던 줄은 빈 줄이 되어 문서에서 빠진다 */
export function fillLine(line: string, f: InquiryFlow, date: string): string {
  const stay = stayOn(f, date);
  const golf = f.rounds.filter((r) => r.date === date).sort((a, b) => (a.teeOff || "99").localeCompare(b.teeOff || "99")).map(roundText).join(" / ");
  return line.replaceAll("{출발편}", flightText(f, "out")).replaceAll("{귀국편}", flightText(f, "in")).replaceAll("{호텔}", stay ? [stay.hotel, stay.tel && `TEL) ${stay.tel}`].filter(Boolean).join(" ") : "").replaceAll("{골프}", golf).trim();
}
export interface ItineraryDay { n: number; date: string; lines: string[]; meals: string[] }
/** 일정표의 하루하루(자리표를 채운 결과). 날짜는 출발일부터 하루씩 */
export function itineraryDays(f: InquiryFlow): ItineraryDay[] {
  return f.itinerary.days.map((d, i) => {
    const date = isIsoDay(f.departDate) ? addDays(f.departDate, i) : "";
    const hadToken = (l: string) => TOKENS.some((t) => l.includes(t));
    const lines = d.lines.map((l) => ({ raw: l, text: date ? fillLine(l, f, date) : l.trim() })).filter((x) => x.text && !(hadToken(x.raw) && /^[\s:·\-–HTL]*$/.test(x.text))).map((x) => x.text);
    const meals = [d.breakfast && `조식 : ${d.breakfast}`, d.lunch && `중식 : ${d.lunch}`, d.dinner && `석식 : ${d.dinner}`].filter(Boolean) as string[];
    return { n: i + 1, date, lines, meals };
  });
}
const emptyDay = (): FlowDay => ({ lines: [], breakfast: "", lunch: "", dinner: "" });
/**
 * 불러온 일정의 날 수를 이 문의의 일정(박수 + 1일)에 맞춘다. 첫날 · 마지막 날은 그대로 두고 가운데 날을 줄이거나(뒤에서부터) 마지막 가운데 날을 되풀이한다 — 3박 4일 양식에서 하루를 빼면 2박 3일.
 */
export function fitDays(days: FlowDay[], want: number): FlowDay[] {
  const src = days.map((d) => ({ ...d, lines: [...d.lines] }));
  if (want <= 0 || src.length === want) return src;
  if (!src.length) return Array.from({ length: want }, emptyDay);
  if (want === 1) return [src[0]];
  const first = src[0], last = src.length > 1 ? src[src.length - 1] : emptyDay(), mid = src.slice(1, -1);
  const need = want - 2;
  const out = mid.slice(0, need);
  while (out.length < need) { const base = mid[mid.length - 1] ?? emptyDay(); out.push({ ...base, lines: [...base.lines] }); }
  return [first, ...out, last];
}
/** 처음 만드는 일정표(양식을 불러오기 전의 기본 줄). 항공 포함이면 첫날 · 마지막 날에 항공편 자리표를 넣는다. {골프} 는 날마다 넣는다 — 라운딩이 없는 날은 그 줄이 문서에서 빠진다 */
export const defaultItinerary = (f: Pick<InquiryFlow, "departDate" | "returnDate" | "saleType">): FlowItinerary => defaultItineraryOf(Math.max(1, nightsOf(f) + 1), f.saleType !== "land");
/** 아직 손대지 않은 일정표인가(기본 줄 그대로). 여행상품을 불러올 때 판매 유형 · 박수에 맞는 기본 줄로 다시 만들어도 되는지 가린다 */
export const isDefaultItinerary = (it: FlowItinerary) => [true, false].some((air) => JSON.stringify(it) === JSON.stringify(defaultItineraryOf(it.days.length, air)));
function defaultItineraryOf(n: number, air: boolean): FlowItinerary {
  const days: FlowDay[] = Array.from({ length: n }, (_, i) => {
    if (i === 0) return { lines: [...(air ? ["공항 도착 및 탑승 수속", "{출발편}"] : ["현지 공항 도착"]), "현지 스텝 미팅 후 이동", "{골프}", "HTL : {호텔}"], breakfast: "", lunch: "", dinner: "" };
    if (i === n - 1) return { lines: ["호텔 조식 후 체크아웃", "{골프}", ...(air ? ["공항으로 이동", "{귀국편}"] : ["공항으로 이동 · 귀국"])], breakfast: "호텔식", lunch: "", dinner: "" };
    return { lines: ["호텔 조식 후 골프장으로 이동", "{골프}", "HTL : {호텔}"], breakfast: "호텔식", lunch: "", dinner: "" };
  });
  return {
    head: "현지 공항 미팅 시 예약자 성함으로 미팅합니다.",
    days,
    notes: [{ label: "호텔정보", text: "" }, { label: "입국심사등록", text: "일본 입국 전 Visit Japan Web 에서 입국심사 · 세관신고를 미리 등록해 주세요." }, { label: "일본현지안내문의처", text: "" }, { label: "현지 수금 안내", text: "" }, { label: "유의사항", text: "" }],
  };
}

/** 출발 확정 문구(문의 목록의 ‘출발 확정’ 칸): 2월25일 출발 4명 확정 */
export const confirmTextOf = (f: Pick<InquiryFlow, "departDate" | "people">) => (isIsoDay(f.departDate) ? `${Number(f.departDate.slice(5, 7))}월${Number(f.departDate.slice(8, 10))}일 출발${f.people > 0 ? ` ${f.people}명` : ""} 확정` : "");

/** 진행 체크(예약 현황의 ‘진행’ 칸): 선금 · 항공 · 현지 수배(호텔 + 골프장) · 확정서 · 잔금. 예약 기록(`flow_progress`)에 적어 두고 예약 현황이 그대로 읽는다 */
export interface FlowProgress { deposit: "none" | "requested" | "paid"; air: FlowArrange; land: FlowArrange; confirm: boolean; balance: "none" | "requested" | "paid" }
export function progressOf(q: Pick<Inquiry, "status">, f: InquiryFlow): FlowProgress {
  const s = paySummary(f);
  const land: FlowArrange = f.arrange.hotel === "na" && f.arrange.golf === "na" ? "na" : [f.arrange.hotel, f.arrange.golf].every((x) => x === "confirmed" || x === "na") ? "confirmed" : [f.arrange.hotel, f.arrange.golf].some((x) => x === "requested" || x === "confirmed") ? "requested" : "none";
  return { deposit: s.paid > 0 ? "paid" : s.requested > 0 ? "requested" : "none", air: f.arrange.air, land, confirm: confirmIssued(q, f), balance: s.total > 0 && s.unpaid === 0 ? "paid" : s.paid > 0 && s.waiting > 0 ? "requested" : "none" };
}

/** 화면이 저장하는 칸(결제 요청 · 발행 기록 · 이력 · 현지 현금 수취 · 예약 연결은 여기 없다 — 서버가 동작으로만 바꾼다) */
export const FLOW_BODY_KEYS = ["code", "title", "agent", "manager", "saleType", "departDate", "returnDate", "people", "bookerName", "bookerPhone", "flights", "stays", "rounds", "travelers", "priceLines", "discount", "discountNote", "includes", "excludes", "quoteNote", "arrange", "booking", "itinerary", "assignees"] as const;
export type FlowBody = Pick<InquiryFlow, (typeof FLOW_BODY_KEYS)[number]> & { productId?: string | null };
export function bodyOf(f: InquiryFlow): FlowBody {
  const o = {} as Record<string, unknown>;
  for (const k of FLOW_BODY_KEYS) o[k] = f[k];
  return { ...(o as FlowBody), productId: f.productId ?? null };
}
