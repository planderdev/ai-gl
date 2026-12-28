import { daysBetween, type Guide, type Urgency } from "@/lib/agent/guide";
import { krw } from "@/lib/format";
import { flowDocHref, flowHref, type FlowProgress } from "@/lib/inquiries/flow";
import type { InquiryView } from "@/lib/inquiries/parse";
import type { SettlementStage } from "@/lib/settlements/calc";
import { docHref, ledgerHref, type ProgressState } from "@/lib/trips/labels";
import type { Trip } from "@/lib/trips/service";

/**
 * 운영 흐름 — 상품 등록부터 정산서까지 한 줄로 본 일의 순서(순수 함수 · 화면과 서버가 함께 쓴다).
 * 거래(문의 한 건 · 예약 한 건)가 **지금 어느 단계에 있는가**를 정한다. 저장하지 않고 볼 때마다 계산한다.
 * - 문의에서 시작한 거래의 자리와 할 일은 업무 에이전트의 `guideOf`(걸음 · 할 일)를 그대로 쓴다 — 여기서 단계 조건을 다시 만들지 않는다.
 * - 고객 사이트 · 관리자 등록 예약(문의 없이 생긴 예약)은 예약 상태 · 출발일 · 정산 단계로 자리를 정한다.
 * 할 일 문구에는 고객 이름 · 연락처를 넣지 않는다(날짜 · 금액만).
 */
export const OPS_STAGES = ["product", "inquiry", "quote", "pay", "arrange", "confirm", "settle"] as const;
export type OpsStage = (typeof OPS_STAGES)[number];
/** 거래가 놓이는 단계(상품 등록은 거래가 아니라 여행상품을 센다) */
export type DealStage = Exclude<OpsStage, "product">;
export const DEAL_STAGES = OPS_STAGES.filter((s): s is DealStage => s !== "product");
export const isOpsStage = (v: unknown): v is OpsStage => OPS_STAGES.includes(v as OpsStage);

export const OPS_LABEL: Record<OpsStage, string> = { product: "상품 등록", inquiry: "예약 문의", quote: "견적서 발송", pay: "결제 확인", arrange: "수배", confirm: "확정서 · 일정표", settle: "정산서" };
export const OPS_ICON: Record<OpsStage, string> = { product: "ri-golf-ball-line", inquiry: "ri-customer-service-2-line", quote: "ri-file-text-line", pay: "ri-bank-card-line", arrange: "ri-send-plane-line", confirm: "ri-file-list-3-line", settle: "ri-calculator-line" };
/** 그 단계에서 하는 일 한 줄 */
export const OPS_DESC: Record<OpsStage, string> = {
  product: "여행상품(상품)를 만들고 판매가 · 출발 기간을 맞춥니다",
  inquiry: "새로 들어온 문의를 받고 첫 상담을 합니다",
  quote: "견적서(확인용 → 결제용)를 만들어 보내고 회신을 받습니다",
  pay: "결제를 요청하고 입금을 확인합니다 — 확인되면 예약 · 정산이 생깁니다",
  arrange: "항공 · 호텔 · 골프장을 수배합니다(입금 확인 뒤)",
  confirm: "확정서 · 일정표를 발행하고 잔금 · 명단 · 출발 안내를 챙깁니다",
  settle: "출발한 행사의 지급 항목 · 입금을 맞춰 정산서를 마무리합니다",
};
/** 그 단계에서 자주 여는 화면 */
export const OPS_LINKS: Record<OpsStage, { label: string; href: string; icon: string }[]> = {
  product: [{ label: "상품 구조 · 여행상품", href: "/mng/products", icon: "ri-node-tree" }, { label: "새 여행상품 만들기", href: "/mng/products/new", icon: "ri-add-line" }, { label: "원가표", href: "/mng/masters/hotels", icon: "ri-price-tag-3-line" }, { label: "포스터 상품", href: "/mng/cms/sgl-posters", icon: "ri-image-line" }],
  inquiry: [{ label: "문의관리", href: "/mng/inquiries?status=new", icon: "ri-customer-service-2-line" }, { label: "칸반 보기", href: "/mng/inquiries?view=board", icon: "ri-layout-column-line" }],
  quote: [{ label: "상담 완료 문의", href: "/mng/inquiries?status=in_progress", icon: "ri-chat-check-line" }, { label: "견적서 송부 문의", href: "/mng/inquiries?status=quoted", icon: "ri-file-text-line" }],
  pay: [{ label: "입금 현황", href: "/mng/settlements/receipts", icon: "ri-download-2-line" }, { label: "은행 입금", href: "/mng/deposits", icon: "ri-bank-line" }, { label: "미수 현황", href: "/mng/settlements/receivables", icon: "ri-error-warning-line" }],
  arrange: [{ label: "라운딩 · 숙박 현황", href: "/mng/bookings/rounds", icon: "ri-flag-2-line" }],
  confirm: [{ label: "예약 현황", href: "/mng/bookings/status", icon: "ri-table-line" }, { label: "예약 캘린더", href: "/mng/cms/bookings/calendar", icon: "ri-calendar-line" }],
  settle: [{ label: "정산 현황", href: "/mng/settlements", icon: "ri-calculator-line" }, { label: "지급 내역", href: "/mng/settlements/payables", icon: "ri-bank-card-line" }, { label: "지출결의서", href: "/mng/expenses", icon: "ri-file-paper-2-line" }],
};
export const opsHref = (stage?: OpsStage) => (stage ? `/mng/flow?stage=${stage}` : "/mng/flow");

/** 문의 진행의 걸음(`guideOf` 의 steps) → 운영 흐름의 단계. 잔금 · 출발은 확정서를 발행한 뒤의 일이라 같은 단계에 둔다 */
const STEP_STAGE: Record<string, DealStage> = { consult: "inquiry", quote: "quote", quotePay: "quote", payReq: "pay", paid: "pay", arrange: "arrange", confirm: "confirm", balance: "confirm", depart: "confirm" };
const settled = (st: SettlementStage | null | undefined) => st === "confirmed" || st === "closed";

/**
 * 문의에서 시작한 거래의 자리. null = 끝난 거래(종료 · 정산까지 끝남), "stale" = 정리할 문의(출발일이 지났거나 오래 멈춤 — 업무 에이전트에서 정리한다).
 * `linked` = 이 문의에서 만들어진 예약의 정산 단계(예약이 없으면 undefined, 예약은 있는데 정산이 없으면 null).
 * 확정 전: 아직 안 된 첫 걸음의 단계. 출발 확정: 출발 전에는 ‘확정서 · 일정표’, 출발한 뒤에는 정산이 끝날 때까지 ‘정산서’.
 */
export function inquiryStage(v: Pick<InquiryView, "status" | "phase" | "won">, guide: Pick<Guide, "steps" | "tasks">, linked?: SettlementStage | null): DealStage | "stale" | null {
  if (v.status === "closed") return null;
  if (guide.tasks.some((t) => t.urgency === "stale")) return "stale";
  if (v.won) {
    if (v.phase === "confirmed") return "confirm";
    if (linked === undefined) return v.phase === "traveling" ? "settle" : null; // 예약으로 이어지지 않은 예전 확정 문의: 여행 중에만 보인다
    return settled(linked) ? null : "settle";
  }
  const open = guide.steps.find((s) => s.state !== "done");
  return open ? STEP_STAGE[open.key] ?? "confirm" : "confirm";
}

/** 문의 없이 생긴 예약(고객 사이트 · 관리자 등록 · 정산 직접 등록)의 자리. "stale" = 출발일이 지난 결제대기 예약 */
export function tripStage(t: Pick<Trip, "status" | "departDate">, st: SettlementStage | null, today: string): DealStage | "stale" | null {
  if (t.status === "cancelled") return null;
  if (t.status === "pending") return t.departDate && t.departDate < today ? "stale" : "pay";
  if (!t.departDate || t.departDate > today) return "confirm";
  return settled(st) ? null : "settle";
}

const dLabel = (d: number) => (d === 0 ? "오늘 출발" : d > 0 ? `출발 ${d}일 전` : `출발 ${-d}일 지남`);
export interface DealTask { action: string; why: string; urgency: Urgency }
/** 문의 없이 생긴 예약의 지금 할 일(자리는 `tripStage`). 기준 날짜는 구현하면서 정한 값이다: 출발 3일 전부터 출발 안내, 14일 전부터 미수 확인 */
export function tripTask(t: Pick<Trip, "status" | "departDate" | "returnDate" | "receivable" | "saleAmount" | "bookedAt">, st: SettlementStage | null, today: string): DealTask {
  const d = t.departDate ? daysBetween(today, t.departDate) : null;
  const when = d == null ? "출발일 미정" : dLabel(d);
  const due = t.receivable > 0 ? ` · 미수 ${krw(t.receivable)}원` : "";
  if (t.status === "pending") return { action: "입금 확인하기", why: `결제대기 · ${krw(t.saleAmount)}원 · ${when}`, urgency: "today" };
  if (!t.departDate || t.departDate > today) {
    if (t.status === "paid") return { action: "예약확정으로 바꾸고 확정서 · 일정표 보내기", why: `결제완료 · ${when}`, urgency: "today" };
    if (d != null && d <= 3) return { action: "출발 전 안내 — 확정서 · 일정표 확인", why: `${when}${due}`, urgency: "today" };
    if (t.receivable > 0 && d != null && d <= 14) return { action: "미수(잔금) 확인하기", why: `${when}${due}`, urgency: "today" };
    return { action: "출발 준비 중", why: `${when}${due}`, urgency: "wait" };
  }
  const back = t.returnDate && t.returnDate < today;
  if (!st) return { action: "정산 시작하기", why: back ? `귀국 ${daysBetween(t.returnDate, today)}일 지남 · 정산 없음` : "여행 중 · 정산 없음", urgency: back ? "today" : "wait" };
  return back ? { action: "정산 마무리하기 — 지급 항목 · 입금 확인", why: `귀국 ${daysBetween(t.returnDate, today)}일 지남${due}`, urgency: "today" } : { action: "여행 중", why: `귀국 ${t.returnDate || "미정"}${due}`, urgency: "wait" };
}

/* ── 거래 한 건의 진행 띠(예약 한 건 · 정산 상세 화면 맨 위) ── */
/** open = 열 수 있는 문서(보냈는지는 기록하지 않는다) */
export type DealStepState = ProgressState | "open";
export interface DealStep { key: string; label: string; state: DealStepState; text: string; href?: string; icon: string; noPrefetch?: boolean }
export const DEAL_STEP_CHIP: Record<DealStepState, string> = { done: "admin-chip admin-chip--success", doing: "admin-chip admin-chip--warning", none: "admin-chip admin-chip--gray", na: "admin-chip admin-chip--gray", open: "admin-chip" };
export interface DealBarInput {
  key: string; // 예약번호 또는 정산 id
  bookingId?: string;
  inquiryId?: string;
  status: Trip["status"];
  saleAmount: number;
  receivable: number;
  progress: FlowProgress | null;
  settlement: { id: string; stage: SettlementStage } | null;
}
const SETTLE_TEXT: Record<SettlementStage, [DealStepState, string]> = { open: ["doing", "정산중"], confirmed: ["done", "정산확정"], closed: ["done", "마감"] };
/**
 * 거래 한 건이 어디까지 왔는가: 문의 · 견적서 → 결제 → 수배 → 확정서 → 일정표 → 정산서. 걸음을 누르면 그 일을 하는 화면이 열린다.
 * 문의에서 만든 예약은 문의 진행이 적어 둔 진행 체크(`flow_progress`)로, 그 밖의 예약은 예약 상태로 읽는다(여기서 새로 판단하지 않는다).
 * 문의 진행 · 문의 문서로 가는 걸음은 `noPrefetch`(수배서의 여권 열람 기록과 얽히지 않게 미리 읽지 않는다).
 */
export function dealSteps(x: DealBarInput): DealStep[] {
  const off = x.status === "cancelled";
  const paidAll = x.saleAmount > 0 && x.receivable <= 0;
  const st = x.settlement, ledger = `${ledgerHref(x.key)}#settlement`;
  const settle: DealStep = { key: "settle", label: "정산서", icon: OPS_ICON.settle, state: st ? SETTLE_TEXT[st.stage][0] : "none", text: st ? SETTLE_TEXT[st.stage][1] : "정산 전", href: ledger };
  if (x.inquiryId) {
    const p = x.progress, tab = (t: string) => `${flowHref(x.inquiryId!)}?tab=${t}`;
    const arr = p ? [p.air, p.land].filter((a) => a !== "na") : [];
    const arrange: [DealStepState, string] = !p ? ["none", "전"] : !arr.length ? ["na", "해당 없음"] : arr.every((a) => a === "confirmed") ? ["done", "확정"] : arr.some((a) => a !== "none") ? ["doing", "진행 중"] : ["none", "전"];
    const issued = !!p?.confirm;
    return [
      { key: "quote", label: "문의 · 견적서", icon: OPS_ICON.quote, state: "done", text: "문의 진행", href: tab("quote"), noPrefetch: true },
      { key: "pay", label: "결제", icon: OPS_ICON.pay, state: off ? "na" : paidAll ? "done" : "doing", text: off ? "취소" : paidAll ? "완납" : x.receivable > 0 ? `미수 ${krw(x.receivable)}원` : "입금 확인", href: tab("pay"), noPrefetch: true },
      { key: "arrange", label: "수배", icon: OPS_ICON.arrange, state: arrange[0], text: arrange[1], href: tab("arrange"), noPrefetch: true },
      { key: "confirm", label: "확정서", icon: OPS_ICON.confirm, state: issued ? "done" : "none", text: issued ? "발행" : "전", href: issued ? flowDocHref(x.inquiryId, "confirm") : tab("confirm"), noPrefetch: true },
      { key: "itinerary", label: "일정표", icon: "ri-route-line", state: issued ? "done" : "none", text: issued ? "발행" : "전", href: issued ? flowDocHref(x.inquiryId, "itinerary") : tab("confirm"), noPrefetch: true },
      settle,
    ];
  }
  const pay: [DealStepState, string] = off ? ["na", "취소"] : x.status === "pending" ? ["doing", "결제대기"] : paidAll ? ["done", "완납"] : x.receivable > 0 ? ["doing", `미수 ${krw(x.receivable)}원`] : ["done", "결제완료"];
  const edit = x.bookingId ? `/mng/cms/bookings/${encodeURIComponent(x.bookingId)}` : undefined;
  return [
    { key: "booking", label: x.bookingId ? "예약" : "행사", icon: "ri-calendar-check-line", state: "done", text: x.bookingId ? "접수" : "정산 직접 등록", href: edit },
    { key: "pay", label: "결제", icon: OPS_ICON.pay, state: pay[0], text: pay[1], href: edit },
    { key: "confirmed", label: "예약확정", icon: "ri-check-double-line", state: off ? "na" : x.status === "confirmed" ? "done" : "none", text: off ? "취소" : x.status === "confirmed" ? "확정" : "전", href: edit },
    { key: "confirm", label: "확정서", icon: OPS_ICON.confirm, state: off ? "na" : "open", text: off ? "-" : "인쇄 · PDF", href: off ? undefined : docHref(x.key) },
    { key: "itinerary", label: "일정표", icon: "ri-route-line", state: off ? "na" : "open", text: off ? "-" : "인쇄 · PDF", href: off ? undefined : docHref(x.key, "itinerary") },
    settle,
  ];
}

/* ── 운영 흐름 화면이 받는 모양 ── */
export interface OpsItem {
  key: string; // "iq:<문의 id>" | "bk:<예약번호 · 정산 id>"
  source: "inquiry" | "booking";
  name: string; // 고객 이름 — 화면에만 쓴다(건수 API 에는 싣지 않는다)
  summary: string; // 지역 · 출발일 · 인원(이름 없음)
  action: string;
  why: string;
  urgency: Urgency;
  href: string;
  depart: string;
  chips: string[];
}
export interface OpsStageData { stage: DealStage; count: number; now: number; items: OpsItem[] }
/** 상품 등록 단계: 여행상품을 센다. selling = 출발 기간이 남은 여행상품, ending = 30일 안에 출발 기간이 끝나는 여행상품 */
export interface OpsProductData { sheets: number; groups: number; selling: number; ended: number; ending: { id: string; name: string; region: string; dateTo: string }[] }
export interface OpsFlow { today: string; product: OpsProductData | null; stages: OpsStageData[]; staleInquiries: number; staleBookings: number; failed: string[] }
/** 첫 화면의 흐름 띠가 받는 건수(이름 · 연락처 없음) */
export interface OpsCounts { today: string; product: { sheets: number; selling: number; ending: number } | null; stages: { stage: DealStage; count: number; now: number }[]; failed: string[] }
export const countsOf = (f: OpsFlow): OpsCounts => ({ today: f.today, product: f.product ? { sheets: f.product.sheets, selling: f.product.selling, ending: f.product.ending.length } : null, stages: f.stages.map((s) => ({ stage: s.stage, count: s.count, now: s.now })), failed: f.failed });
/** 지금 챙길 일인가(긴급 · 오늘) */
export const isNow = (u: Urgency) => u === "urgent" || u === "today";
const RANK: Record<Urgency, number> = { urgent: 0, today: 1, wait: 2, stale: 3 };
/** 급한 것부터, 같으면 출발일이 가까운 것부터(출발일 없는 건은 뒤로) */
export const byUrgency = (a: OpsItem, b: OpsItem) => RANK[a.urgency] - RANK[b.urgency] || (a.depart || "9999").localeCompare(b.depart || "9999") || a.key.localeCompare(b.key);
