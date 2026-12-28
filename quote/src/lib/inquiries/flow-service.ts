import type { FlowArrange, FlowConfirmIssue, FlowLocalCash, FlowLog, FlowPayment, FlowQuoteKind, Inquiry, InquiryConsult, InquiryFlow, InquiryStatus, ItineraryTemplate } from "@/types";
import { assertCan, canActor, type Actor } from "@/lib/auth/roles";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { airlineName } from "@/lib/format";
import { golfCourses, hotels } from "@/lib/masters/service";
import { computeRow } from "@/lib/pricing/engine";
import { addDays } from "@/lib/pricing/date";
import { buildContext, productGroups, products } from "@/lib/products/service";
import { publicOutline, publicTitleOf } from "@/lib/sgl/catalog";
import { airportName, careFeeText } from "@/lib/sgl/config";
import { publicCourseName } from "@/lib/products/describe";
import { collection, newId, nowIso, recordCollection } from "@/lib/store/collection";
import { type FlowBody, ARRANGE_ITEM_LABEL, ARRANGE_KEYS, FLOW_ARRANGE_LABEL, PAY_KIND_LABEL, PAY_METHOD_LABEL, PAY_STATUS_LABEL, QUOTE_KIND_LABEL, altsOf, arrangeGateMessage, confirmIssued, confirmTextOf, defaultItinerary, isIsoDay, localMoney, overRequestMessage, payGateMessage, paySummary, quoteTotal, rowId, stageGate, won } from "./flow";
import { changeText, confirmHistoryOf, confirmSig, confirmVersionOf, flowChanges } from "./flow-changes";
import { syncBooking } from "./flow-booking";
import { clearPassports, prunePassports } from "./passport-store";
import { CONSULT_LABEL, STATUS_LABEL, viewOf } from "./parse";
import { getInquiry, updateInquiry } from "./service";

/**
 * 문의 진행 기록(견적 · 수배 · 결제 · 확정서 · 일정표)의 저장소.
 * - 문의 한 건에 기록 하나(`inquiry-flows`, 건별 저장). 문의 목록은 이 기록을 읽지 않는다.
 * - 단계는 `moveStage` 한 곳에서만 넘긴다(문의 목록의 상태 칸 · 진행 화면 · ‘확정서로 변환하기’ 모두). 조건이 남아 있으면 409 + reasons, `force` 면 넘기고 이력에 강제로 남긴다.
 * - 결제 요청은 `addPayment` · `setPayment` 로만 바꾼다(요청 합계가 견적 총액을 넘지 못하고, **결제용 견적서**를 발행한 뒤에만 요청한다). 화면이 보낸 저장 본문에서는 결제 · 발행 기록 · 이력 · 현지 현금 수취 · 예약 연결을 받지 않는다.
 * - 수배 체크를 ‘수배 요청 · 수배 확정’으로 바꾸는 일은 입금이 확인된 뒤에만 한다(`arrangeGateMessage` — 결제 없이는 수배하지 않는다).
 * - 입금이 확인되면 예약 · 정산을 만들고 맞춘다(`flow-booking.ts` 의 `syncBooking`). 실패해도 문의 쪽 동작은 성공시키고 이력에 적는다.
 * - 현지 현금 수취(`localCash`)는 `localfee.view` 가 있는 사람에게만 내보낸다(`forRole` — 관리자 지정 전에는 아무에게도).
 * - 여권 정보는 이 기록에 넣지 않는다(`passport-store.ts` 에 잠가서 따로). 여기서는 정리만 한다: 일행에서 빠진 사람의 여권 정보는 저장할 때, 문의를 지우면 그 문의의 여권 정보를 모두 지운다.
 * - 저장(`saveFlow`)으로 내용이 바뀌면 무엇이 바뀌었는지를 이력에 ‘수정’으로 남긴다(2026-12-19 사용자 지시 — 문구는 `flow-changes.ts` 의 `flowChanges`, 고객 이름 · 연락처 · 긴 글의 내용은 싣지 않는다).
 * - 확정서 · 일정표는 판을 센다(2026-12-19 사용자 지시): 출발 확정으로 넘기면 발행(`moveStage`), 확정 뒤에는 `reissueConfirm` 으로 다시 발행하고 판별 기록(`confirm.history`)을 남긴다.
 *   다시 발행은 **기록**이다 — 문서의 내용은 저장할 때 바로 바뀌고, 확정 뒤의 수정을 막지 않는다(잠그려면 사용자 확인).
 */
export class FlowError extends Error {
  constructor(message: string, public status = 409, public extra: Record<string, unknown> = {}) { super(message); }
}
const flows = () => recordCollection<InquiryFlow>("inquiry-flows");
const templates = () => collection<ItineraryTemplate>("itinerary-templates");
/** 이력 보관: 내용 수정(‘edit’)은 최근 200줄, 그 밖의 기록(단계 · 발행 · 결제 …)은 최근 300줄. 따로 세어, 잦은 수정이 발행 · 결제 기록을 밀어내지 않게 한다 */
const MAX_LOGS = 300, MAX_EDIT_LOGS = 200, MAX_CONFIRM_HISTORY = 50;
function trimLogs(logs: FlowLog[]): FlowLog[] {
  const edits = logs.filter((l) => l.type === "edit").length;
  let dropEdit = Math.max(0, edits - MAX_EDIT_LOGS), dropOther = Math.max(0, logs.length - edits - MAX_LOGS);
  if (!dropEdit && !dropOther) return logs;
  return logs.filter((l) => {
    if (l.type === "edit") { if (dropEdit > 0) { dropEdit--; return false; } return true; }
    if (dropOther > 0) { dropOther--; return false; }
    return true;
  });
}
const who = (a: Actor | null | undefined) => a?.name || "외부 연동";
const log = (f: InquiryFlow, a: Actor | null | undefined, type: FlowLog["type"], text: string, forced = false) => { f.logs = trimLogs([...f.logs, { at: nowIso(), by: who(a), type, text, ...(forced ? { forced: true } : {}) }]); };
/** 확정서 · 일정표 발행 기록 한 판을 더한다(처음 발행 · 다시 발행 공용). 그때 문서에 나가던 내용의 지문을 함께 적는다 */
function issuedConfirm(f: InquiryFlow, a: Actor | null | undefined, o: { forced: boolean; note?: string }): InquiryFlow["confirm"] {
  const at = nowIso(), by = who(a), version = confirmVersionOf(f) + 1, note = o.note?.trim();
  const entry: FlowConfirmIssue = { version, at, by, ...(note ? { note } : {}), ...(o.forced ? { forced: true } : {}) };
  return { issuedAt: at, issuedBy: by, ...(o.forced ? { forced: true } : {}), version, sig: confirmSig(f), history: [...confirmHistoryOf(f), entry].slice(-MAX_CONFIRM_HISTORY) };
}
/** 출발 확정을 되돌릴 때: 발행 상태(발행일 · 발행자 · 지문)는 지우고 판 · 판별 기록은 남긴다(마지막 판에 되돌린 때를 적는다) */
function revokedConfirm(f: InquiryFlow): InquiryFlow["confirm"] {
  const version = confirmVersionOf(f), history = confirmHistoryOf(f);
  if (!version) return {};
  const at = nowIso();
  return { version, history: history.map((h, i) => (i === history.length - 1 && !h.revokedAt ? { ...h, revokedAt: at } : h)) };
}

/** 아직 기록이 없는 문의의 첫 화면 값. 문의에 적힌 이름 · 연락처 · 출발일 · 인원을 옮겨 둔다(저장은 처음 저장할 때) */
export function blankFlow(q: Inquiry, today: string): InquiryFlow {
  const v = viewOf(q, today), now = nowIso();
  const departDate = v.confirmDate || v.departIso;
  const returnDate = q.returnDate && q.returnDate >= departDate ? q.returnDate : departDate && v.nights ? addDays(departDate, v.nights) : "";
  const saleType: InquiryFlow["saleType"] = v.landOnly ? "land" : "";
  return {
    id: q.id, code: "", title: q.productText, agent: q.channel === "direct" ? "직판" : "", manager: "", saleType, departDate, returnDate, people: v.confirmPeople ?? v.peopleCount ?? 0,
    bookerName: q.name, bookerPhone: q.phone ?? "", flights: [], stays: [], rounds: [], travelers: [], priceLines: [], discount: 0, discountNote: "", includes: [], excludes: [], quoteNote: "",
    quote: { version: 0 }, arrange: { air: saleType === "land" ? "na" : "none", hotel: "none", golf: "none", memo: "" }, booking: { meal: "", insurance: "", golfPack: "", option: "", remark: "" },
    payments: [], confirm: {}, itinerary: defaultItinerary({ departDate, returnDate, saleType }), assignees: { quote: "", arrange: "", confirm: "" }, logs: [], createdAt: now, updatedAt: now,
  };
}
/** 예전 기록 읽기: 현지 케어비(2026-12-07 양식)는 현지 현금 수취 한 줄로 바꿔 읽는다(받은 금액이 있을 때만) */
function normalizeFlow(f: InquiryFlow): InquiryFlow {
  if (f.localCash || !f.localCare) return f;
  const { localCare: c, ...rest } = f, at = c.updatedAt ?? f.updatedAt;
  return { ...rest, localCash: c.collected > 0 ? [{ id: "lc_legacy", date: at.slice(0, 10), item: "현지 케어비", currency: "KRW", amount: c.collected, memo: c.memo, at, by: c.updatedBy ?? "" }] : [] };
}
export const getFlow = async (id: string) => { const f = await flows().get(id); return f ? normalizeFlow(f) : null; };
/** 모든 문의의 진행 기록(업무 에이전트의 브리핑이 읽는다). 현지 현금 수취가 함께 들어 있으니 밖으로 내보낼 때는 `forRole` 을 거치거나 필요한 칸만 꺼낸다 */
export const listFlows = async () => (await flows().list()).map(normalizeFlow);
/** 화면 · 문서용: 저장된 기록, 없으면 빈 기록(saved 로 구분) */
export async function loadFlow(q: Inquiry, today: string): Promise<{ flow: InquiryFlow; saved: boolean }> {
  const cur = await getFlow(q.id);
  return cur ? { flow: cur, saved: true } : { flow: blankFlow(q, today), saved: false };
}
/** 요청한 사람에 맞게 내보낸다: 현지 현금 수취 기록과 그 이력은 권한이 있을 때만(관리자 지정 전에는 아무에게도 내보내지 않는다) */
export function forRole(f: InquiryFlow, actor: Pick<Actor, "role" | "pending"> | null | undefined): InquiryFlow {
  if (canActor(actor, "localfee.view")) return f;
  const rest = { ...f }; delete rest.localCare; delete rest.localCash;
  return { ...rest, logs: f.logs.filter((l) => l.type !== "local") };
}

async function need(id: string): Promise<Inquiry> {
  const q = await getInquiry(id);
  if (!q) throw new FlowError("문의를 찾지 못했습니다", 404);
  return q;
}
/** 진행 화면의 일정 · 인원을 문의 목록 쪽 칸에 맞춘다(목록의 출발일 · ‘여행 중’ 자동 전환이 이 값을 읽는다) */
async function syncInquiry(q: Inquiry, before: InquiryFlow | null, f: InquiryFlow) {
  const patch: Partial<Inquiry> = {};
  if (isIsoDay(f.departDate) && q.departDate !== f.departDate) patch.departDate = f.departDate;
  if (isIsoDay(f.returnDate) && q.returnDate !== f.returnDate) patch.returnDate = f.returnDate;
  if (f.people > 0 && q.people !== f.people) patch.people = f.people;
  // 출발 확정 문구를 우리가 만들어 넣었던 경우에만 새 일정으로 고친다(담당자가 직접 적은 문구는 건드리지 않는다)
  if (q.status === "confirmed" && before && q.confirmText && q.confirmText === confirmTextOf(before) && confirmTextOf(f) && confirmTextOf(f) !== q.confirmText) patch.confirmText = confirmTextOf(f);
  if (Object.keys(patch).length) await updateInquiry(q.id, patch);
}

/**
 * 예약 · 정산을 문의 진행에 맞춘다(입금이 확인된 문의만 예약이 생긴다). 맞추다 실패해도 던지지 않고 이력에 적는다 — 입금 확인 · 저장 · 단계 넘기기가 이 때문에 실패하면 안 된다.
 * 바뀐 것이 있으면(예약 생성 · 알림) 기록을 다시 저장해 돌려준다.
 */
async function withBooking(q: Inquiry, f: InquiryFlow, actor: Actor | null | undefined, today: string): Promise<InquiryFlow> {
  if (!f.bookingId && !f.payments.some((p) => p.status === "paid")) return f;
  try {
    const r = await syncBooking(q, f, today);
    if (!r.created && !r.notes.length) return f;
    if (r.created) { f.bookingId = r.bookingId; log(f, actor, "booking", `입금이 확인되어 예약 ${r.bookingId} 을 만들었습니다${r.settlementCode ? ` · 정산 ${r.settlementCode}` : ""}`); }
    for (const n of r.notes) if (f.logs.at(-1)?.text !== n) log(f, actor, "booking", n);
  } catch (e) {
    console.error("[inquiry-flow] 예약 · 정산을 맞추지 못했습니다", f.id, String((e as Error)?.message ?? e).slice(0, 160));
    const text = `예약 · 정산을 맞추지 못했습니다 — ${String((e as Error)?.message ?? "알 수 없는 오류").slice(0, 120)}`;
    if (f.logs.at(-1)?.text === text) return f;
    log(f, actor, "booking", text);
  }
  f.updatedAt = nowIso();
  return flows().upsert(f);
}

export async function saveFlow(id: string, body: FlowBody, opts: { expect?: string; actor: Actor | null; today: string }): Promise<InquiryFlow> {
  const q = await need(id);
  const stored = await getFlow(id);
  if (stored && opts.expect && opts.expect !== stored.updatedAt) throw new FlowError("다른 화면에서 먼저 저장했습니다. 새로 고친 뒤 다시 고쳐 주세요.", 409, { stale: true });
  const cur = stored ?? blankFlow(q, opts.today);
  const { productId, ...rest } = body;
  const next: InquiryFlow = { ...cur, ...rest, updatedAt: nowIso() };
  if (productId) next.productId = productId; else if (productId === null) delete next.productId;
  const pay = paySummary(next);
  if (pay.requested > pay.total) throw new FlowError(`견적 총액(${won(pay.total)})이 이미 요청한 결제 금액(${won(pay.requested)})보다 적습니다. 결제 요청을 먼저 취소하거나 금액을 다시 확인하세요.`);
  if (pay.requested > 0 && altsOf(next).length > 1) throw new FlowError("결제를 요청한 견적에는 선택안을 둘 이상 둘 수 없습니다. 고객이 고른 안만 남기세요.");
  const arrangeBlock = arrangeGateMessage(cur, next);
  if (arrangeBlock) throw new FlowError(arrangeBlock);
  const moved = ARRANGE_KEYS.filter((k) => cur.arrange[k] !== next.arrange[k]);
  if (moved.length) log(next, opts.actor, "arrange", `수배 체크 — ${moved.map((k) => `${ARRANGE_ITEM_LABEL[k]}: ${FLOW_ARRANGE_LABEL[cur.arrange[k]]} → ${FLOW_ARRANGE_LABEL[next.arrange[k]]}`).join(" · ")}`);
  // 내용 수정 이력: 무엇이 바뀌었는지(수배 체크의 상태는 위에서 따로 남긴다). 처음 저장은 빈 기록과 견준다
  const changes = flowChanges(cur, next);
  if (changes.length) {
    const issued = confirmIssued(q, cur);
    // 지문 없이 발행된 예전 확정서: 이 저장 직전의 내용을 기준으로 적어 둔다(그 뒤로 ‘발행 뒤 바뀜’을 가릴 수 있게)
    if (issued && !next.confirm.sig) next.confirm = { ...next.confirm, sig: confirmSig(cur) };
    const touched = issued && confirmSig(cur) !== confirmSig(next);
    log(next, opts.actor, "edit", `${stored ? "" : "처음 저장 — "}${changeText(changes)}${touched ? ` · 확정서 · 일정표 발행(${confirmVersionOf(cur)}판) 뒤 수정` : ""}`);
  }
  let saved = await flows().upsert(next);
  // 일행에서 빠진 사람의 여권 정보는 닿을 화면이 없어지므로 함께 지운다(실패해도 저장은 성공 — 보관 현황 화면에서 다시 지울 수 있다)
  const keep = new Set(next.travelers.map((t) => t.id));
  if (cur.travelers.some((t) => !keep.has(t.id))) {
    const dropped = await prunePassports(id, [...keep]).catch((e) => { console.error("[inquiry-flow] 빠진 일행의 여권 정보를 지우지 못했습니다", id, String((e as Error)?.message ?? e).slice(0, 120)); return 0; });
    if (dropped) { log(saved, opts.actor, "passport", `일행에서 빠진 ${dropped}명의 여권 정보를 지웠습니다`); saved = await flows().upsert(saved); }
  }
  await syncInquiry(q, stored, saved);
  return withBooking((await getInquiry(id)) ?? q, saved, opts.actor, opts.today);
}
/**
 * 이력 한 줄만 더한다(여권 정보처럼 진행 기록 밖에 저장하는 일의 기록). `updatedAt` 을 바꾸지 않아 열어 둔 화면의 저장(`expect`)을 막지 않는다.
 * 저장된 진행 기록이 없으면 아무것도 하지 않는다.
 */
export async function noteFlow(id: string, actor: Actor | null | undefined, type: FlowLog["type"], text: string): Promise<InquiryFlow | null> {
  const f = await getFlow(id);
  if (!f) return null;
  log(f, actor, type, text);
  return flows().upsert(f);
}
/**
 * 고유식별정보(여권번호) 처리 동의를 받은 날짜를 적거나(date) 지운다(빈 값). 저장 본문(`flowBodySchema`)으로 받지 않고 여권 API 의 동작으로만 바꾼다.
 * `noteFlow` 처럼 `updatedAt` 을 바꾸지 않는다(열어 둔 화면의 저장을 막지 않는다 — 저장은 본문에 없는 칸을 저장된 값에서 이어받는다).
 * 날짜 검사 · ‘여권 정보가 남아 있으면 지우지 못함’은 `passports.ts` 가 한다. 저장된 진행 기록이 없으면 null.
 */
export async function setPassportConsent(id: string, date: string, actor: Actor | null | undefined): Promise<InquiryFlow | null> {
  const f = await getFlow(id);
  if (!f) return null;
  const before = f.passportConsent?.date ?? "";
  if (before === date) return f;
  if (date) f.passportConsent = { date, by: who(actor), at: nowIso() }; else delete f.passportConsent;
  log(f, actor, "passport", date ? (before ? `고유식별정보 처리 동의일 변경 — ${before} → ${date}` : `고유식별정보 처리 동의일 기록 — ${date}`) : `고유식별정보 처리 동의일 지움 — ${before}`);
  return flows().upsert(f);
}

/**
 * 견적서 발행(다시 발행하면 판이 오른다). 확인용 → (고객 확인) → 결제용 두 단계로 발행한다. 그때의 총액을 적어 두어, 그 뒤에 금액을 고치면 화면이 ‘다시 발행’을 알린다.
 * 결제용은 선택안이 하나로 정해진 뒤에만 발행한다(결제 요청의 기준 금액이 하나여야 한다).
 */
export async function issueQuote(id: string, kind: FlowQuoteKind, actor: Actor | null, today: string): Promise<InquiryFlow> {
  const q = await need(id);
  const f = (await getFlow(id)) ?? blankFlow(q, today);
  const total = quoteTotal(f), alts = altsOf(f);
  if (total <= 0) throw new FlowError("판매요금이 비어 있습니다. 금액을 넣고 저장한 뒤 발행하세요.");
  if (kind === "pay" && alts.length > 1) throw new FlowError(`선택안이 ${alts.length}개 있습니다(${alts.join(" · ")}). 고객이 고른 안만 남기고 결제용 견적서를 발행하세요.`);
  f.quote = { version: f.quote.version + 1, issuedAt: nowIso(), issuedBy: who(actor), total, kind };
  log(f, actor, "quote", `견적서(${QUOTE_KIND_LABEL[kind]}) ${f.quote.version > 1 ? `다시 발행(${f.quote.version}판)` : "발행"} · ${alts.length > 1 ? `선택안 ${alts.length}개` : `총액 ${won(total)}`}`);
  f.updatedAt = nowIso();
  return flows().upsert(f);
}

export interface PaymentInput { kind: FlowPayment["kind"]; method: FlowPayment["method"]; amount: number; dueDate: string; link: string; memo: string }
export async function addPayment(id: string, input: PaymentInput, actor: Actor | null, today: string): Promise<InquiryFlow> {
  const q = await need(id);
  const f = (await getFlow(id)) ?? blankFlow(q, today);
  const over = payGateMessage(f) || overRequestMessage(f, input.amount);
  if (over) throw new FlowError(over);
  f.payments = [...f.payments, { id: rowId("pay"), ...input, status: "requested", requestedAt: nowIso(), requestedBy: who(actor) }];
  log(f, actor, "payment", `결제 요청 — ${PAY_KIND_LABEL[input.kind]} ${won(input.amount)} (${PAY_METHOD_LABEL[input.method]})`);
  f.updatedAt = nowIso();
  // 예약이 이미 있으면 진행 체크(잔금 요청)와 결제 예정 금액을 맞춘다
  return withBooking(q, await flows().upsert(f), actor, today);
}
export interface PaymentPatch { status?: FlowPayment["status"]; paidDate?: string; dueDate?: string; link?: string; memo?: string }
/** 결제 요청 한 건의 상태(결제 대기 ↔ 결제 완료, 요청 취소 ↔ 되살리기)와 기한 · 링크 · 메모. 금액은 고치지 않는다(취소하고 다시 요청한다) */
export async function setPayment(id: string, payId: string, patch: PaymentPatch, actor: Actor | null, today: string): Promise<InquiryFlow> {
  const q = await need(id);
  const f = await getFlow(id);
  const p = f?.payments.find((x) => x.id === payId);
  if (!f || !p) throw new FlowError("결제 요청을 찾지 못했습니다", 404);
  const edits: string[] = [];
  if (patch.status && patch.status !== p.status) {
    if (p.status === "cancelled") { const over = overRequestMessage(f, p.amount); if (over) throw new FlowError(over); }
    const from = p.status;
    p.status = patch.status;
    if (patch.status === "paid") { p.paidDate = isIsoDay(patch.paidDate) ? patch.paidDate : today; p.paidBy = who(actor); } else { delete p.paidDate; delete p.paidBy; }
    log(f, actor, "payment", `${PAY_KIND_LABEL[p.kind]} ${won(p.amount)} — ${PAY_STATUS_LABEL[from]} → ${PAY_STATUS_LABEL[p.status]}${p.paidDate ? ` (입금일 ${p.paidDate})` : ""}`);
  } else if (patch.paidDate && p.status === "paid" && isIsoDay(patch.paidDate) && patch.paidDate !== p.paidDate) { edits.push(`입금일 ${p.paidDate || "없음"} → ${patch.paidDate}`); p.paidDate = patch.paidDate; }
  if (patch.dueDate !== undefined && patch.dueDate !== p.dueDate) { edits.push(`기한 ${p.dueDate || "없음"} → ${patch.dueDate || "없음"}`); p.dueDate = patch.dueDate; }
  if (patch.link !== undefined && patch.link !== p.link) { edits.push("결제 링크 수정"); p.link = patch.link; }
  if (patch.memo !== undefined && patch.memo !== p.memo) { edits.push("메모 수정"); p.memo = patch.memo; }
  // 결제 요청의 기한 · 링크 · 메모 · 입금일을 고친 것도 이력에 남긴다(링크 주소 · 메모의 내용은 적지 않는다)
  if (edits.length) log(f, actor, "edit", `결제 요청 수정(${PAY_KIND_LABEL[p.kind]} ${won(p.amount)}) — ${edits.join(" · ")}`);
  f.updatedAt = nowIso();
  // 입금 확인 · 되돌리기는 예약 · 정산의 입금 내역으로 이어진다
  return withBooking(q, await flows().upsert(f), actor, today);
}

export interface StageMove { to: InquiryStatus; consult?: InquiryConsult | "" | null; force?: boolean; note?: string }
/**
 * 단계를 넘긴다. 조건(`stageGate`)이 남아 있으면 409 + reasons 로 거절하고, `force` 면 넘긴 뒤 이력에 ‘강제로 넘김’과 남은 조건을 적는다(구두로 확인한 건).
 * 출발 확정으로 넘기면 확정서 · 일정표 발행 기록(판)을 남기고, 출발 확정에서 다른 단계로 되돌리면 발행 상태를 지운다(판 · 판별 기록은 남아 다음 발행이 다음 판이 된다).
 */
export async function moveStage(id: string, move: StageMove, actor: Actor | null, today: string): Promise<{ inquiry: Inquiry; flow: InquiryFlow | null }> {
  const q = await need(id);
  const stored = await getFlow(id);
  const same = q.status === move.to;
  const consult = move.to === "in_progress" ? (move.consult === undefined ? q.consult : move.consult || undefined) : undefined;
  if (same && (q.consult ?? "") === (consult ?? "")) return { inquiry: q, flow: stored };
  const reasons = same ? [] : stageGate(move.to, stored);
  if (reasons.length && !move.force) throw new FlowError(`‘${STATUS_LABEL[move.to]}’ 단계로 넘기기 전에 남은 일이 있습니다.`, 409, { reasons, canForce: true });
  const f = stored ?? blankFlow(q, today);
  if (!same) {
    if (move.to === "confirmed") f.confirm = issuedConfirm(f, actor, { forced: reasons.length > 0, note: move.note });
    else if (q.status === "confirmed") f.confirm = revokedConfirm(f);
  }
  const issuedText = (f.confirm.version ?? 1) > 1 ? ` · 확정서 · 일정표 다시 발행(${f.confirm.version}판)` : " · 확정서 · 일정표 발행";
  const label = (s: InquiryStatus, c?: InquiryConsult) => `${STATUS_LABEL[s]}${s === "in_progress" && c ? ` · ${CONSULT_LABEL[c]}` : ""}`;
  log(f, actor, move.to === "confirmed" && !same ? "confirm" : "stage", `${label(q.status, q.consult)} → ${label(move.to, consult)}${move.to === "confirmed" && !same ? issuedText : ""}${reasons.length ? ` · 강제로 넘김(${reasons.join(" / ")})` : ""}${move.note?.trim() ? ` · ${move.note.trim()}` : ""}`, reasons.length > 0);
  f.updatedAt = nowIso();
  const flow = await flows().upsert(f);
  const patch: Partial<Inquiry> = { status: move.to, consult: (consult ?? "") as InquiryConsult };
  if (move.to === "confirmed" && !q.confirmText) { const t = confirmTextOf(f); if (t) patch.confirmText = t; }
  // 출발 확정을 되돌리면 우리가 만들어 넣은 확정 문구도 지운다(담당자가 직접 적은 문구는 남긴다)
  if (q.status === "confirmed" && move.to !== "confirmed" && q.confirmText && q.confirmText === confirmTextOf(f)) patch.confirmText = "";
  const inquiry = await updateInquiry(id, patch);
  if (!inquiry) throw new FlowError("문의를 찾지 못했습니다", 404);
  // 출발 확정 ↔ 그 밖의 단계는 예약 상태(예약확정 ↔ 결제완료)로 이어진다
  return { inquiry, flow: same ? flow : await withBooking(inquiry, flow, actor, today) };
}

/**
 * 확정서 · 일정표 다시 발행: 출발 확정된 뒤 내용을 고쳐 고객에게 다시 보낼 때의 **기록**이다(판이 오르고 판별 기록 · 이력에 남는다).
 * 문서의 내용은 저장할 때 이미 바뀌어 있다 — 이 동작이 문서를 만들거나 보내지는 않는다. 출발 확정 전에는 ‘확정서로 변환하기’(`moveStage`)로만 발행한다.
 * 단계 조건(`stageGate`)이 남은 채 발행하면 그 조건을 이력에 함께 적는다(이미 강제로 넘긴 건이라 다시 묻지 않는다).
 */
export async function reissueConfirm(id: string, note: string, actor: Actor | null, today: string): Promise<InquiryFlow> {
  const q = await need(id);
  const f = await getFlow(id);
  if (!f || !confirmIssued(q, f)) throw new FlowError("확정서 · 일정표는 ‘확정서로 변환하기’로 출발 확정한 뒤에 다시 발행할 수 있습니다.");
  const reasons = stageGate("confirmed", f), why = note.trim();
  f.confirm = issuedConfirm(f, actor, { forced: reasons.length > 0, note: why });
  log(f, actor, "confirm", `확정서 · 일정표 다시 발행(${f.confirm.version}판)${why ? ` · ${why}` : ""}${reasons.length ? ` · 남은 조건(${reasons.join(" / ")})` : ""}`, reasons.length > 0);
  f.updatedAt = nowIso();
  return withBooking(q, await flows().upsert(f), actor, today);
}

export type LocalCashInput = Pick<FlowLocalCash, "date" | "item" | "currency" | "amount" | "memo">;
/**
 * 현지 현금 수취 한 건을 적는다(골프장 점심비처럼 현지에서 현금으로 받은 금액 — 공식 결제금액에 더해지는 ‘알파’). 권한이 있는 역할만 적고 지운다.
 * 매출 · 결제 요청 · 정산에는 넣지 않는다(어느 건에서 생긴 금액인지 따라가기 위한 기록).
 */
export async function addLocalCash(id: string, input: LocalCashInput, actor: Actor | null, today: string): Promise<InquiryFlow> {
  assertCan(actor, "localfee.view");
  const q = await need(id);
  const f = (await getFlow(id)) ?? blankFlow(q, today);
  f.localCash = [...(f.localCash ?? []), { id: rowId("lc"), ...input, at: nowIso(), by: who(actor) }].slice(-200);
  delete f.localCare;
  log(f, actor, "local", `현지 현금 수취 — ${input.item} ${localMoney(input.currency, input.amount)} (${input.date})`);
  f.updatedAt = nowIso();
  return flows().upsert(f);
}
export async function removeLocalCash(id: string, entryId: string, actor: Actor | null): Promise<InquiryFlow> {
  assertCan(actor, "localfee.view");
  await need(id);
  const f = await getFlow(id);
  const hit = f?.localCash?.find((x) => x.id === entryId);
  if (!f || !hit) throw new FlowError("현지 현금 수취 기록을 찾지 못했습니다", 404);
  f.localCash = (f.localCash ?? []).filter((x) => x.id !== entryId);
  delete f.localCare;
  log(f, actor, "local", `현지 현금 수취 기록을 지웠습니다 — ${hit.item} ${localMoney(hit.currency, hit.amount)}`);
  f.updatedAt = nowIso();
  return flows().upsert(f);
}
export interface LocalCashRow extends FlowLocalCash { inquiryId: string; bookerName: string; title: string; departDate: string; bookingId: string; total: number; paid: number }
/** 히든 메뉴(현지 현금 수취 현황)용: 모든 문의의 수취 기록을 건별로 편다. 공식 결제금액(견적 총액 · 입금 확인액)을 함께 준다. 권한 검사는 부르는 쪽(`requirePage`)이 한다 */
export async function listLocalCash(): Promise<LocalCashRow[]> {
  const all = (await flows().list()).map(normalizeFlow);
  return all.flatMap((f) => { const s = paySummary(f); return (f.localCash ?? []).map((x) => ({ ...x, inquiryId: f.id, bookerName: f.bookerName, title: f.title, departDate: f.departDate, bookingId: f.bookingId ?? "", total: s.total, paid: s.paid })); }).sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
}
/** 문의를 지울 때: 진행 기록과 그 문의의 여권 정보(번호 · 사본 파일)를 함께 지운다 */
export async function removeFlow(id: string) {
  // 여권 정보를 지우다 실패해도 진행 기록은 지우고, 실패는 부른 쪽에 알린다(남은 여권 정보는 보관 현황 화면에 ‘지워진 문의’로 보여 다시 지울 수 있다)
  const failed: unknown[] = [];
  await clearPassports(id).catch((e) => failed.push(e));
  if (await getFlow(id)) await flows().remove(id);
  if (failed.length) throw failed[0];
}

/* ── 여행상품에서 불러오기 ── */
export type ProductDraft = Pick<InquiryFlow, "title" | "saleType" | "departDate" | "returnDate" | "people" | "flights" | "stays" | "rounds" | "priceLines" | "includes" | "excludes"> & { productId: string; arrangeAir: FlowArrange; notes: string[] };
/**
 * 여행상품(시트) + 출발일 + 인원 → 견적에 넣을 값(저장하지 않는다 — 화면이 받아서 채운 뒤 담당자가 저장한다).
 * 금액은 여행상품에 적은 판매가(1인)만 쓴다. 판매가가 없는 날짜는 0으로 두고 알린다(원가 · 마진으로 값을 지어내지 않는다). 원가 · 운임은 내보내지 않는다.
 */
export async function productDraft(productId: string, date: string, people: number): Promise<ProductDraft> {
  const p = await products().get(productId);
  if (!p) throw new FlowError("여행상품을 찾지 못했습니다", 404);
  const [ctx, allHotels, allCourses, group] = await Promise.all([buildContext(p), hotels().list(), golfCourses().list(), p.groupId ? productGroups().get(p.groupId).catch(() => null) : null]);
  const row = computeRow(p, ctx, date);
  const o = publicOutline(p, { hotelsById: new Map(allHotels.map((h) => [h.id, h])), coursesById: new Map(allCourses.map((c) => [c.id, c])) });
  const notes: string[] = [];
  if (date < p.dateFrom || date > p.dateTo) notes.push(`여행상품 기간(${p.dateFrom} ~ ${p.dateTo}) 밖의 날짜입니다. 요금 · 일정을 확인하세요.`);
  const back = addDays(date, p.nights);
  const air = o.saleType === "air";
  const leg = (label: "out" | "in", d: string, l: typeof p.outbound) => ({ id: rowId("fl"), label, airline: airlineName(p.airline), flightNo: l.flightNo, date: d, dep: l.dep, from: airportName(l.origin), to: airportName(l.destination), arrDate: d, arr: l.arr });
  const nights = row.breakdown.hotelNights;
  const stays: InquiryFlow["stays"] = [];
  for (let i = 0; i < nights.length; ) {
    let j = i;
    while (j + 1 < nights.length && nights[j + 1].hotelId === nights[i].hotelId) j++;
    stays.push({ id: rowId("st"), hotel: nights[i].hotelName, roomType: "", checkIn: nights[i].date, nights: j - i + 1, rooms: people > 0 ? Math.ceil(people / 2) : 0, reservationNo: "", tel: "", address: "" });
    i = j + 1;
  }
  const rounds = row.breakdown.golfRounds.filter((r) => r.holes > 0).map((r) => ({ id: rowId("rd"), course: publicCourseName(p, r), date: r.date, teeOff: "", holes: r.holes, memo: "" }));
  const price = row.salePriceKrw ?? 0;
  if (!price) notes.push("이 출발일은 여행상품에 판매가가 없습니다. 판매요금의 금액을 직접 넣으세요.");
  if (o.careFee) notes.push(`${careFeeText(o.careFee)}. 판매요금에는 넣지 않았습니다.`);
  return {
    productId: p.id, title: group ? `${publicTitleOf(group)} · ${o.label}` : p.name, saleType: o.saleType, departDate: date, returnDate: back, people,
    flights: air ? [leg("out", date, p.outbound), leg("in", back, p.inbound)] : [], stays, rounds,
    priceLines: [{ id: rowId("pl"), item: "기본상품가", fareType: "", paxType: "성인", unit: price, qty: Math.max(1, people) }],
    includes: o.includes, excludes: o.excludes, arrangeAir: air ? "none" : "na", notes,
  };
}
/** 불러올 수 있는 여행상품 목록(이름 · 지역 · 기간만) */
export async function productOptions(): Promise<{ id: string; name: string; group: string; region: string; saleType: string; from: string; to: string; nights: number }[]> {
  const [list, groups] = await Promise.all([products().list(), productGroups().list()]);
  const g = new Map(groups.map((x) => [x.id, x.name]));
  return list.map((p) => ({ id: p.id, name: p.name, group: (p.groupId && g.get(p.groupId)) || "", region: p.region, saleType: p.saleType ?? "air", from: p.dateFrom, to: p.dateTo, nights: p.nights })).sort((a, b) => a.region.localeCompare(b.region, "ko") || a.group.localeCompare(b.group, "ko") || a.nights - b.nights || a.name.localeCompare(b.name, "ko"));
}

/* ── 고객 불러오기 ── */
export interface CustomerHit { id: string; name: string; nameEn: string; phone: string; gender: "" | "M" | "F" }
/** 고객 목록에서 이름 · 연락처로 찾는다(최대 8명, 일행 · 예약자 칸을 채우는 데 쓰는 칸만) */
export async function searchCustomers(text: string): Promise<CustomerHit[]> {
  const term = text.trim();
  const def = collectionById("customers");
  if (term.length < 2 || !def) return [];
  const items = await listItems(def, { search: term });
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  return items.slice(0, 8).map((c) => ({ id: c.id, name: s(c.name), nameEn: s(c.name_en), phone: s(c.phone), gender: s(c.gender) === "M" || s(c.gender) === "F" ? (s(c.gender) as "M" | "F") : "" }));
}

/* ── 일정표 양식(기존 일정 불러오기) ── */
export const listTemplates = async () => (await templates().list()).sort((a, b) => a.region.localeCompare(b.region, "ko") || a.name.localeCompare(b.name, "ko"));
export async function saveTemplate(input: Pick<ItineraryTemplate, "name" | "region" | "itinerary"> & { id?: string }): Promise<ItineraryTemplate> {
  const now = nowIso();
  const cur = input.id ? await templates().get(input.id) : null;
  return templates().upsert({ id: cur?.id ?? newId("itn"), name: input.name, region: input.region, itinerary: input.itinerary, createdAt: cur?.createdAt ?? now, updatedAt: now });
}
export const removeTemplate = (id: string) => templates().remove(id);
