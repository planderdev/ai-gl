import { z } from "zod";
import type { FlowArrange } from "@/types";
import type { Actor } from "@/lib/auth/roles";
import { ARRANGE_ITEM_LABEL, ARRANGE_KEYS, FLOW_ARRANGE_LABEL, PAY_KIND_LABEL, PAY_METHOD_LABEL, QUOTE_KIND_LABEL, altsOf, arrangeGateMessage, bodyOf, dayShort, defaultItinerary, fitDays, flowHref, isDefaultItinerary, lineTotal, nightsOf, overRequestMessage, payGateMessage, periodText, quoteTotal, stageGate, won } from "@/lib/inquiries/flow";
import { FlowError, addPayment, issueQuote, loadFlow, moveStage, productDraft, saveFlow, setPayment } from "@/lib/inquiries/flow-service";
import { CHANNELS, CHANNEL_LABEL, CONSULT_LABEL, STATUS_LABEL, mdLabel } from "@/lib/inquiries/parse";
import { createInquiry, getInquiry, updateInquiry } from "@/lib/inquiries/service";

/**
 * 업무 에이전트가 **제안**하고 담당자가 **승인**해야 실행되는 동작(서버 전용).
 * 새 길을 만들지 않는다: 실행은 문의 진행의 서비스 함수(`moveStage` · `issueQuote` · `addPayment` · `setPayment` · `saveFlow`)를 그대로 부르므로 단계 조건 · 금액 한도 · 수배 잠금 · 이력 · 예약 연결이 화면에서 할 때와 같다.
 * 지킬 것: ① AI 는 `previewAction` 까지만 온다(승인 카드를 만든다) — `runAction` 은 담당자가 카드를 눌렀을 때 `/api/agent/act` 만 부른다. ② 강제로 넘기기 · 결제 취소 · 삭제 · 현지 현금 수취 · 여권 정보는 여기 넣지 않는다(화면에서 직접 한다). ③ 받은 값은 화면 · AI 가 만든 값이라 믿지 않고 여기서 처음부터 다시 검사한다.
 */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "날짜는 YYYY-MM-DD 로 적습니다");
const id = z.string().trim().min(1).max(200);
const arr = z.enum(["keep", "none", "requested", "confirmed", "na"]);
export const actionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("stage"), inquiryId: id, to: z.enum(["new", "in_progress", "quoted", "confirmed", "closed"]), consult: z.enum(["", "quoting", "hold"]) }),
  z.object({ kind: z.literal("quote-product"), inquiryId: id, productId: id, departDate: day, people: z.number().int().min(1).max(99) }),
  z.object({ kind: z.literal("issue-quote"), inquiryId: id, quoteKind: z.enum(["check", "pay"]) }),
  z.object({ kind: z.literal("pay-request"), inquiryId: id, payKind: z.enum(["deposit", "balance", "full"]), method: z.enum(["bank", "card"]), amount: z.number().int().positive().max(1_000_000_000), dueDate: z.union([day, z.literal("")]), memo: z.string().max(200) }),
  z.object({ kind: z.literal("pay-paid"), inquiryId: id, paymentId: id, paidDate: day }),
  z.object({ kind: z.literal("arrange"), inquiryId: id, air: arr, hotel: arr, golf: arr }),
  z.object({ kind: z.literal("memo"), inquiryId: id, text: z.string().trim().min(1).max(500) }),
  z.object({ kind: z.literal("new-inquiry"), name: z.string().trim().min(1).max(40), channel: z.enum(CHANNELS as [string, ...string[]]), route: z.string().trim().max(60), departText: z.string().trim().max(40), people: z.number().int().min(0).max(99), productText: z.string().trim().max(120), memo: z.string().trim().max(500) }),
]);
export type AgentAction = z.infer<typeof actionSchema>;
/** 제안 · 실행을 거절한 이유(그대로 담당자 · AI 에게 보인다) */
export class AgentActionError extends Error { constructor(message: string, public status = 409) { super(message); } }
export interface ActionPreview { title: string; lines: string[]; warn?: string }

async function caseOf(inquiryId: string, today: string) {
  const q = await getInquiry(inquiryId);
  if (!q) throw new AgentActionError("문의를 찾지 못했습니다", 404);
  return { q, ...(await loadFlow(q, today)) };
}
const nextArrange = (cur: Record<"air" | "hotel" | "golf", FlowArrange>, a: { air: string; hotel: string; golf: string }) => Object.fromEntries(ARRANGE_KEYS.map((k) => [k, a[k] === "keep" ? cur[k] : (a[k] as FlowArrange)])) as Record<"air" | "hotel" | "golf", FlowArrange>;

/** 승인 카드에 적을 내용. 지금 상태로는 안 되는 일이면 이유를 던진다(실행 때 서비스가 한 번 더 막는다) */
export async function previewAction(a: AgentAction, today: string): Promise<ActionPreview> {
  if (a.kind === "new-inquiry") return { title: "새 문의 등록", lines: [`이름 ${a.name}`, `채널 ${CHANNEL_LABEL[a.channel as keyof typeof CHANNEL_LABEL]}`, a.route && `지역 ${a.route}`, a.departText && `출발 ${a.departText}`, a.people ? `인원 ${a.people}명` : "", a.productText && `상품 ${a.productText}`, a.memo && `비고 ${a.memo}`].filter((x): x is string => !!x), warn: "연락처는 등록한 뒤 문의관리에서 직접 넣으세요." };
  const { q, flow, saved } = await caseOf(a.inquiryId, today);
  if (a.kind === "memo") return { title: "비고(상담 경과)에 한 줄 더하기", lines: [a.text] };
  if (a.kind === "stage") {
    if (q.status === a.to && (a.to !== "in_progress" || (q.consult ?? "") === a.consult)) throw new AgentActionError(`이미 ‘${STATUS_LABEL[a.to]}’ 단계입니다.`);
    const reasons = q.status === a.to ? [] : stageGate(a.to, saved ? flow : null);
    if (reasons.length) throw new AgentActionError(`‘${STATUS_LABEL[a.to]}’ 단계로 넘기기 전에 남은 일이 있습니다: ${reasons.join(" / ")}. 강제로 넘기기는 문의 진행 화면에서만 합니다.`);
    const label = `${STATUS_LABEL[a.to]}${a.to === "in_progress" && a.consult ? ` · ${CONSULT_LABEL[a.consult]}` : ""}`;
    return { title: `단계를 ‘${label}’(으)로 넘기기`, lines: [`지금 ${STATUS_LABEL[q.status]}${q.status === "in_progress" && q.consult ? ` · ${CONSULT_LABEL[q.consult]}` : ""} → ${label}`], ...(a.to === "confirmed" ? { warn: "출발 확정으로 넘기면 확정서 · 일정표가 발행됩니다. 고객에게 문서를 보내는 일은 직접 합니다." } : a.to === "closed" ? { warn: "종료한 문의는 브리핑에서 빠집니다." } : {}) };
  }
  if (a.kind === "quote-product") {
    if (flow.payments.some((p) => p.status !== "cancelled")) throw new AgentActionError("결제 요청이 있는 문의입니다. 판매요금은 문의 진행 화면에서 직접 고치세요.");
    const d = await productDraft(a.productId, a.departDate, a.people);
    const total = quoteTotal({ priceLines: d.priceLines, discount: flow.discount });
    return {
      title: "여행상품의 일정 · 판매가로 견적 채우기",
      lines: [d.title, `${dayShort(a.departDate)} 출발 · ${periodText(d) || "기간 미정"} · ${a.people}명`, ...d.priceLines.slice(0, 6).map((l) => `${l.item} ${won(l.unit)} × ${l.qty} = ${won(lineTotal(l))}`), `총액 ${won(total)}${flow.discount ? ` (할인 ${won(flow.discount)} 반영)` : ""}`, ...d.notes],
      warn: [saved && (flow.priceLines.length || flow.stays.length || flow.rounds.length) ? "지금 적힌 판매요금 · 항공 · 숙박 · 골프 내용을 여행상품의 값으로 바꿉니다." : "", total <= 0 ? "이 날짜에는 여행상품에 판매가가 없습니다 — 채운 뒤 금액을 직접 넣어야 합니다." : "", "채운 뒤에는 견적서를 따로 발행해야 합니다."].filter(Boolean).join(" "),
    };
  }
  if (a.kind === "issue-quote") {
    const total = quoteTotal(flow), alts = altsOf(flow);
    if (!saved || total <= 0) throw new AgentActionError("판매요금이 비어 있습니다. 금액을 넣고 저장한 뒤 발행하세요.");
    if (a.quoteKind === "pay" && alts.length > 1) throw new AgentActionError(`선택안이 ${alts.length}개 있습니다(${alts.join(" · ")}). 고객이 고른 안만 남긴 뒤 결제용 견적서를 발행하세요.`);
    return { title: `견적서(${QUOTE_KIND_LABEL[a.quoteKind]}) 발행`, lines: [alts.length > 1 ? `선택안 ${alts.length}개: ${alts.join(" · ")}` : `총액 ${won(total)}`, `${flow.quote.version + 1}판으로 발행됩니다`], warn: "발행은 기록입니다. 견적서를 고객에게 보내는 일은 인쇄 · PDF 로 직접 합니다." };
  }
  if (a.kind === "pay-request") {
    const block = payGateMessage(flow) || overRequestMessage(flow, a.amount);
    if (block) throw new AgentActionError(block);
    return { title: `결제 요청 — ${PAY_KIND_LABEL[a.payKind]} ${won(a.amount)}`, lines: [PAY_METHOD_LABEL[a.method], a.dueDate ? `기한 ${dayShort(a.dueDate)}` : "기한 없음", `견적 총액 ${won(quoteTotal(flow))}`, a.memo].filter(Boolean), warn: "요청은 기록입니다. 고객에게 계좌 · 결제 링크를 알리는 일은 직접 합니다." };
  }
  if (a.kind === "pay-paid") {
    const p = flow.payments.find((x) => x.id === a.paymentId);
    if (!p) throw new AgentActionError("결제 요청을 찾지 못했습니다", 404);
    if (p.status !== "requested") throw new AgentActionError("결제 대기 중인 요청이 아닙니다.");
    if (a.paidDate > today) throw new AgentActionError("입금일이 오늘보다 뒤입니다.");
    return { title: `입금 확인 — ${PAY_KIND_LABEL[p.kind]} ${won(p.amount)}`, lines: [`입금일 ${dayShort(a.paidDate)}`], warn: "실제로 입금된 것을 확인한 뒤 누르세요. 처음 입금이 확인되면 예약 · 정산이 자동으로 만들어집니다(은행 입금 화면에서 같은 입금을 다시 연결하지 않습니다)." };
  }
  const next = nextArrange(flow.arrange, a);
  const changed = ARRANGE_KEYS.filter((k) => next[k] !== flow.arrange[k]);
  if (!changed.length) throw new AgentActionError("바뀌는 수배 항목이 없습니다.");
  const block = arrangeGateMessage(flow, { arrange: { ...flow.arrange, ...next }, payments: flow.payments });
  if (block) throw new AgentActionError(block);
  return { title: "수배 체크 바꾸기", lines: changed.map((k) => `${ARRANGE_ITEM_LABEL[k]}: ${FLOW_ARRANGE_LABEL[flow.arrange[k]]} → ${FLOW_ARRANGE_LABEL[next[k]]}`), warn: "현지에 수배를 요청하거나 확정을 받은 뒤에 맞게 바꾸세요." };
}

/** 승인된 동작을 실행한다. 이력에는 ‘이름 · 에이전트’로 남는다(화면에서 직접 한 일과 구분된다) */
export async function runAction(a: AgentAction, actor: Actor, today: string): Promise<{ message: string; href: string }> {
  await previewAction(a, today); // 카드를 만든 뒤 상태가 바뀌었을 수 있다 — 실행 직전에 다시 본다
  const via: Actor = { ...actor, name: `${actor.name} · 에이전트` };
  if (a.kind === "new-inquiry") {
    const q = await createInquiry({ name: a.name, channel: a.channel as (typeof CHANNELS)[number], route: a.route, departText: a.departText, productText: a.productText, people: a.people || null, memo: a.memo, receivedDate: today, status: "new", source: "manual" });
    return { message: "문의를 등록했습니다.", href: flowHref(q.id) };
  }
  const href = flowHref(a.inquiryId);
  if (a.kind === "memo") {
    const q = await getInquiry(a.inquiryId);
    if (!q) throw new AgentActionError("문의를 찾지 못했습니다", 404);
    await updateInquiry(a.inquiryId, { memo: [q.memo, `[${mdLabel(today)} ${actor.name}] ${a.text}`].filter(Boolean).join("\n") });
    return { message: "비고에 적었습니다.", href };
  }
  if (a.kind === "stage") { await moveStage(a.inquiryId, { to: a.to, ...(a.to === "in_progress" ? { consult: a.consult } : {}) }, via, today); return { message: `‘${STATUS_LABEL[a.to]}’ 단계로 넘겼습니다.`, href }; }
  if (a.kind === "issue-quote") { await issueQuote(a.inquiryId, a.quoteKind, via, today); return { message: `견적서(${QUOTE_KIND_LABEL[a.quoteKind]})를 발행했습니다.`, href: `${href}?tab=quote` }; }
  if (a.kind === "pay-request") { await addPayment(a.inquiryId, { kind: a.payKind, method: a.method, amount: a.amount, dueDate: a.dueDate, link: "", memo: a.memo }, via, today); return { message: "결제 요청을 기록했습니다.", href: `${href}?tab=pay` }; }
  if (a.kind === "pay-paid") { await setPayment(a.inquiryId, a.paymentId, { status: "paid", paidDate: a.paidDate }, via, today); return { message: "입금을 확인했습니다.", href: `${href}?tab=pay` }; }
  const { flow, saved } = await caseOf(a.inquiryId, today);
  const body = bodyOf(flow);
  if (a.kind === "arrange") {
    await saveFlow(a.inquiryId, { ...body, arrange: { ...body.arrange, ...nextArrange(flow.arrange, a) } }, { expect: saved ? flow.updatedAt : undefined, actor: via, today });
    return { message: "수배 체크를 바꿨습니다.", href: `${href}?tab=arrange` };
  }
  // 여행상품으로 견적 채우기: 문의 진행 화면의 ‘출발일 기준으로 불러오기’와 같은 방식으로 합친다
  const d = await productDraft(a.productId, a.departDate, a.people);
  const itinerary = isDefaultItinerary(body.itinerary) ? defaultItinerary({ departDate: a.departDate, returnDate: d.returnDate, saleType: d.saleType }) : { ...body.itinerary, days: fitDays(body.itinerary.days, Math.max(1, nightsOf({ departDate: a.departDate, returnDate: d.returnDate }) + 1)) };
  await saveFlow(a.inquiryId, { ...body, productId: d.productId, title: d.title, saleType: d.saleType, departDate: a.departDate, returnDate: d.returnDate, people: a.people, flights: d.flights, stays: d.stays, rounds: d.rounds, priceLines: d.priceLines, includes: d.includes, excludes: d.excludes, arrange: { ...body.arrange, air: d.arrangeAir === "na" ? "na" : body.arrange.air === "na" ? "none" : body.arrange.air }, itinerary }, { expect: saved ? flow.updatedAt : undefined, actor: via, today });
  return { message: "여행상품의 일정과 판매가로 견적을 채웠습니다. 확인한 뒤 견적서를 발행하세요.", href: `${href}?tab=quote` };
}
/** 서비스가 던진 거절(FlowError) · 여기서 던진 거절 → 사람에게 보일 한 줄. 그 밖의 오류는 그대로 던진다 */
export function refusalText(e: unknown): string | null {
  if (e instanceof AgentActionError) return e.message;
  if (e instanceof FlowError) { const r = (e.extra as { reasons?: string[] }).reasons; return r?.length ? `${e.message} ${r.join(" / ")}` : e.message; }
  if (e instanceof z.ZodError) return `값이 맞지 않습니다: ${e.issues.slice(0, 3).map((i) => i.message).join(", ")}`;
  return null;
}
