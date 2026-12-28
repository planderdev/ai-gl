import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { InquiryFlow } from "@/types";
import type { Actor } from "@/lib/auth/roles";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { FLOW_ARRANGE_LABEL, PAY_KIND_LABEL, PAY_METHOD_LABEL, PAY_STATUS_LABEL, confirmIssued, nightsOf, paySummary, quoteAltTotals, quoteKindOf, quoteTotal } from "@/lib/inquiries/flow";
import { confirmStale, confirmVersionOf } from "@/lib/inquiries/flow-changes";
import { productDraft, productOptions } from "@/lib/inquiries/flow-service";
import { CHANNEL_LABEL, CHANNELS, PHASES, phaseText } from "@/lib/inquiries/parse";
import { actionSchema, previewAction, refusalText, type AgentAction } from "./actions";
import { buildBriefing, loadCases, summaryOf } from "./briefing";
import { AREA_LABEL, CHECK_DOC_LABEL, URGENCIES, URGENCY_LABEL, travelerGaps, type AgentArea, type Urgency } from "./guide";
import { scrubContacts, type ActionKind, type Proposal, type RefInfo } from "./labels";

/**
 * AI 채팅이 쓰는 도구(서버 전용). 읽는 도구는 **고객 이름 · 연락처 · 일행 이름 · 담당자 · 이력 · 원가 · 현지 현금 수취 · 여권 정보를 돌려주지 않는다**
 * — 문의는 번호(`refOf`)와 지역 · 날짜 · 금액으로만 나간다. 문의 내용 · 비고는 설정(`agent_send_text`)을 켰을 때만, 전화번호 · 이메일 모양을 가려서 보낸다.
 * 도구에 칸을 더할 때는 그 값이 AI 사업자에게 나가도 되는지 먼저 본다. 바꾸는 도구(`propose_*`)는 승인 카드를 만들 뿐 실행하지 않는다(`actions.ts`).
 */
type Case = Awaited<ReturnType<typeof loadCases>>[number];
export interface ChatCtx { today: string; actor: Actor; sendText: boolean; refs: Map<string, RefInfo>; proposals: Proposal[]; cases?: Promise<Case[]> }
/** 문의 번호: id 에서 만든 짧은 값(이름 · 연락처가 섞인 id 가 그대로 나가지 않게) */
export const refOf = (id: string) => `Q${createHash("sha256").update(id).digest("hex").slice(0, 6).toUpperCase()}`;
const allCases = (ctx: ChatCtx) => (ctx.cases ??= loadCases(ctx.today, true));
function note(ctx: ChatCtx, c: Case): string {
  const ref = refOf(c.view.id);
  ctx.refs.set(ref, { id: c.view.id, name: c.view.name, summary: summaryOf(c.view, c.flow) });
  return ref;
}
async function resolve(ctx: ChatCtx, raw: string): Promise<Case> {
  const ref = raw.replace(/[[\]\s]/g, "").toUpperCase();
  const hits = (await allCases(ctx)).filter((c) => refOf(c.view.id) === ref);
  if (hits.length !== 1) throw new ToolError(hits.length ? "같은 번호의 문의가 둘 이상입니다. 지역 · 날짜로 다시 찾아 주세요." : `문의 ${ref || raw} 을(를) 찾지 못했습니다. find_inquiries 로 번호를 다시 확인하세요.`);
  return hits[0];
}
class ToolError extends Error {}
const kst = (iso?: string) => (iso ? new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10) : "");
const clip = (v: string | undefined, n: number) => { const t = scrubContacts((v ?? "").trim()); return t.length > n ? `${t.slice(0, n)}…` : t; };

function recordOf(c: Case) {
  const f = c.flow as InquiryFlow;
  return {
    title: f.title, code: f.code, sale_type: f.saleType === "air" ? "항공 포함" : f.saleType === "land" ? "현지착(항공 불포함)" : "미정", depart: f.departDate, return: f.returnDate, nights: nightsOf(f), people: f.people,
    quote: { issued_kind: quoteKindOf(f) === "pay" ? "결제용" : quoteKindOf(f) === "check" ? "확인용" : "발행 전", version: f.quote.version, issued_on: kst(f.quote.issuedAt), total: quoteTotal(f), discount: f.discount, options: quoteAltTotals(f).map((a) => ({ option: a.alt || "(선택안 없음)", total: a.total, per_person: a.perPerson })) },
    price_lines: f.priceLines.slice(0, 20).map((l) => ({ item: l.item, unit: l.unit, qty: l.qty, option: l.alt ?? "" })),
    includes: f.includes.slice(0, 12), excludes: f.excludes.slice(0, 12),
    pay: { ...paySummary(f), requests: f.payments.map((p) => ({ payment_id: p.id, kind: PAY_KIND_LABEL[p.kind], method: PAY_METHOD_LABEL[p.method], amount: p.amount, due: p.dueDate, status: PAY_STATUS_LABEL[p.status], paid_on: p.paidDate ?? "" })) },
    arrange: { air: FLOW_ARRANGE_LABEL[f.arrange.air], hotel: FLOW_ARRANGE_LABEL[f.arrange.hotel], golf: FLOW_ARRANGE_LABEL[f.arrange.golf] },
    flights: f.flights.map((x) => ({ way: x.label === "out" ? "출발" : "귀국", airline: x.airline, no: x.flightNo, date: x.date, dep: x.dep, arr: x.arr, from: x.from, to: x.to })),
    stays: f.stays.map((x) => ({ hotel: x.hotel, room: x.roomType, check_in: x.checkIn, nights: x.nights, rooms: x.rooms, has_reservation_no: !!x.reservationNo.trim() })),
    rounds: f.rounds.map((x) => ({ course: x.course, date: x.date, tee_off: x.teeOff, holes: x.holes })),
    travelers: travelerGaps(f), itinerary_days: f.itinerary.days.length,
    confirm: { issued: confirmIssued(c.view, f), version: confirmVersionOf(f), changed_after_issue: confirmStale(c.view, f) },
    booking_created: !!f.bookingId,
  };
}
function detailOf(ctx: ChatCtx, c: Case) {
  const v = c.view;
  return {
    ref: note(ctx, c), stage: phaseText(v), channel: CHANNEL_LABEL[v.channel], received: v.receivedDate, about: summaryOf(v, c.flow), revisit: !!v.revisit,
    asked: { product: clip(v.productText, 120), region: clip(v.route, 60), depart: clip(v.departText, 40), people: v.peopleCount, confirmed: clip(v.confirmText, 60) },
    ...(ctx.sendText ? { customer_message: clip(v.message, 800), staff_memo: clip(v.memo, 800) } : { text_note: "문의 내용 · 비고는 설정에서 꺼 두어 이 채팅으로 오지 않습니다(문의 진행 화면에서 봅니다)." }),
    record: c.flow ? recordOf(c) : null,
    record_note: c.flow ? "" : "아직 진행 기록(견적 · 결제 · 수배)이 없습니다.",
    next_tasks: c.guide.tasks.map((t) => ({ urgency: URGENCY_LABEL[t.urgency], area: AREA_LABEL[t.area], todo: t.title, why: t.why })),
    steps: c.guide.steps.map((s) => `${s.label}=${s.state === "done" ? "완료" : s.state === "now" ? "지금" : "아직"}`),
    missing: c.guide.checks.filter((k) => !k.ok).map((k) => `${CHECK_DOC_LABEL[k.doc]} — ${k.label}`),
    days_to_departure: c.guide.dday,
  };
}

/* ── 도구 정의: JSON 스키마(모델에게) + zod(서버 검사)를 한 벌로 만든다. 스키마에는 JSON Schema 의 기본 낱말만 쓴다(strict) ── */
interface Spec { json: Record<string, unknown>; zod: z.ZodType }
const str = (description: string, max = 300): Spec => ({ json: { type: "string", description }, zod: z.string().max(max) });
const int = (description: string): Spec => ({ json: { type: "integer", description }, zod: z.number().int() });
const pick = (values: readonly string[], description: string): Spec => ({ json: { type: "string", enum: values, description }, zod: z.enum(values as [string, ...string[]]) });
type In = Record<string, string | number>;
interface ToolDef { name: string; label: string; description: string; props: Record<string, Spec>; run: (i: In, ctx: ChatCtx) => Promise<unknown> }
const REF = str("문의 번호(예: Q3FA2C1). find_inquiries · get_briefing 이 돌려준 값");
const ARR = ["keep", "none", "requested", "confirmed", "na"] as const;
const STAGE_FILTER = ["any", ...PHASES] as const;

/** 제안 도구 공용: 값을 검사하고 승인 카드를 만든다. 거절되면 이유를 모델에게 돌려준다 */
async function propose(ctx: ChatCtx, kind: ActionKind, raw: Record<string, unknown>, c?: Case) {
  const action: AgentAction = actionSchema.parse({ kind, ...(c ? { inquiryId: c.view.id } : {}), ...raw });
  const p = await previewAction(action, ctx.today);
  ctx.proposals.push({ id: randomUUID(), kind, ...(c ? { ref: note(ctx, c) } : {}), action, ...p });
  return { shown_to_staff: true, card: p.title, note: "승인 카드를 보여 줬습니다. 담당자가 눌러야 실행됩니다 — 실행됐다고 말하지 마세요." };
}

export const TOOLS: ToolDef[] = [
  {
    name: "get_briefing", label: "오늘의 할 일을 읽는 중", description: "오늘 챙길 일 목록. 문의마다 지금 할 일을 긴급 · 오늘 · 대기로 나눠 돌려주고, 정산 · 회계의 할 일 건수도 함께 준다. 무엇부터 할지 물으면 이 도구로 시작한다. 출발일이 지났거나 오래 멈춘 ‘정리할 문의’는 건수(counts.stale)만 주고, urgency 를 stale 로 불렀을 때만 줄을 준다.",
    props: { urgency: pick(["all", ...URGENCIES], "all = 긴급 · 오늘 · 대기, urgent = 긴급, today = 오늘 할 일, wait = 대기 · 예정, stale = 정리할 문의"), area: pick(["all", ...Object.keys(AREA_LABEL)], "업무 영역: consult 상담, quote 견적, pay 결제, arrange 수배, confirm 확정서, depart 출발, settle 정산") },
    run: async (i, ctx) => {
      const b = await buildBriefing(ctx.today), cases = await allCases(ctx), byId = new Map(cases.map((c) => [c.view.id, c]));
      const items = b.items.filter((x) => (i.urgency === "all" ? x.urgency !== "stale" : x.urgency === i.urgency) && (i.area === "all" || x.area === i.area));
      return {
        today: b.today, counts: b.counts, shown: Math.min(items.length, 40), matched: items.length,
        items: items.slice(0, 40).map((x) => { const c = byId.get(x.inquiryId); return { ref: c ? note(ctx, c) : refOf(x.inquiryId), about: x.summary, stage: x.stage, urgency: URGENCY_LABEL[x.urgency as Urgency], area: AREA_LABEL[x.area as AgentArea], todo: x.title, why: x.why }; }),
        accounting: b.accounting.map((t) => ({ what: t.label, count: t.n, unit: t.unit })), ...(b.failed.length ? { could_not_read: b.failed } : {}),
      };
    },
  },
  {
    name: "find_inquiries", label: "문의를 찾는 중", description: "문의를 찾는다. text 는 담당자가 말한 이름 · 지역 · 상품 · 날짜 글 그대로 넣는다(서버가 이름으로도 찾지만 이름을 돌려주지는 않는다). 빈 글이면 그 단계의 문의를 최근 접수순으로 준다.",
    props: { text: str("찾을 글. 없으면 빈 글", 80), stage: pick(STAGE_FILTER, "any = 모든 단계, new 신규, in_progress 상담 완료, quoted 견적서 송부, confirmed 출발 확정, traveling 여행 중, closed 종료") },
    run: async (i, ctx) => {
      const words = String(i.text).toLowerCase().split(/\s+/).filter(Boolean);
      const hits = (await allCases(ctx)).filter((c) => {
        if (i.stage !== "any" && c.view.phase !== i.stage) return false;
        const hay = [c.view.name, (c.view.phone ?? "").replace(/\D/g, ""), c.view.route, c.view.productText, c.view.departText, c.view.destinations.join(" "), c.view.confirmText, c.flow?.title, c.flow?.code, c.flow?.bookerName, c.flow?.departDate].join(" ").toLowerCase();
        return words.every((w) => hay.includes(w));
      });
      return { matched: hits.length, shown: Math.min(hits.length, 12), inquiries: hits.slice(0, 12).map((c) => ({ ref: note(ctx, c), about: summaryOf(c.view, c.flow), stage: phaseText(c.view), received: c.view.receivedDate, channel: CHANNEL_LABEL[c.view.channel], next: c.guide.tasks[0]?.title ?? "챙길 일 없음" })) };
    },
  },
  { name: "get_inquiry", label: "문의 진행 상태를 읽는 중", description: "문의 한 건의 진행 상태: 단계, 견적(선택안 · 총액), 결제 요청과 입금, 수배 체크, 항공 · 숙박 · 라운딩, 일행 명단이 얼마나 찼는지, 확정서 발행 여부, 지금 할 일, 문서에 빠진 곳. 금액은 원 단위.", props: { ref: REF }, run: async (i, ctx) => detailOf(ctx, await resolve(ctx, String(i.ref))) },
  {
    name: "find_products", label: "여행상품을 찾는 중", description: "등록된 상품(여행상품)을 찾는다. 견적을 만들기 전에 지역 · 판매 유형으로 고를 상품을 찾을 때 쓴다. 판매가는 price_product 로 읽는다.",
    props: { region: str("지역 · 상품 이름의 일부(예: 다카마쓰). 없으면 빈 글", 40), sale_type: pick(["any", "air", "land"], "any = 전부, air = 항공 포함, land = 현지착(항공 불포함)") },
    run: async (i) => {
      const w = String(i.region).trim().toLowerCase();
      const hits = (await productOptions()).filter((p) => (i.sale_type === "any" || p.saleType === i.sale_type) && (!w || [p.region, p.name, p.group].join(" ").toLowerCase().includes(w)));
      return { matched: hits.length, products: hits.slice(0, 30).map((p) => ({ product_id: p.id, name: p.name, group: p.group, region: p.region, sale_type: p.saleType === "land" ? "현지착" : "항공 포함", nights: p.nights, sells_from: p.from, sells_to: p.to })) };
    },
  },
  {
    name: "price_product", label: "여행상품의 판매가를 읽는 중", description: "상품(여행상품) 하나를 출발일 · 인원으로 견적 냈을 때의 일정과 판매가(1인 판매가 × 인원). 원가 · 마진은 주지 않는다. 판매가가 0 이면 그 날짜에 판매가가 없는 것이다.",
    props: { product_id: str("find_products 가 준 product_id", 200), depart_date: str("출발일 YYYY-MM-DD", 10), people: int("인원(1 이상)") },
    run: async (i) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(i.depart_date)) || Number(i.people) < 1 || Number(i.people) > 99) throw new ToolError("출발일은 YYYY-MM-DD, 인원은 1~99 로 주세요.");
      const d = await productDraft(String(i.product_id), String(i.depart_date), Number(i.people));
      return { title: d.title, sale_type: d.saleType === "land" ? "현지착" : "항공 포함", depart: d.departDate, return: d.returnDate, people: d.people, total: quoteTotal({ priceLines: d.priceLines, discount: 0 }), price_lines: d.priceLines.map((l) => ({ item: l.item, unit: l.unit, qty: l.qty })), stays: d.stays.map((s) => ({ hotel: s.hotel, nights: s.nights })), rounds: d.rounds.map((r) => ({ course: r.course, date: r.date, holes: r.holes })), includes: d.includes, excludes: d.excludes, notes: d.notes };
    },
  },
  {
    name: "list_message_templates", label: "안내 문구 템플릿을 읽는 중", description: "회사가 쓰는 고객 안내 문구 템플릿(제목 · 분류 · 문구). 고객에게 보낼 글의 초안을 쓸 때 말투와 자리표({고객명} · {출발일} …)를 맞추려고 읽는다.", props: {},
    run: async () => {
      const def = collectionById("message-templates");
      const list = def ? (await listItems(def)).filter((x) => x.status !== "inactive") : [];
      return { templates: list.slice(0, 30).map((x) => ({ title: String(x.title ?? ""), category: String(x.category ?? ""), body: clip(String(x.body ?? ""), 600) })) };
    },
  },
  { name: "propose_stage", label: "단계 변경을 제안하는 중", description: "문의의 단계를 넘기자고 제안한다(승인 카드). 조건이 남아 있으면 거절된다 — 강제로 넘기기는 여기서 하지 않는다.", props: { ref: REF, to: pick(["new", "in_progress", "quoted", "confirmed", "closed"], "넘길 단계: in_progress 상담 완료, quoted 견적서 송부, confirmed 출발 확정(확정서로 변환), closed 종료, new 신규"), consult: pick(["", "quoting", "hold"], "in_progress 일 때의 갈래: quoting 견적 중, hold 보류. 그 밖의 단계는 빈 글") }, run: async (i, ctx) => propose(ctx, "stage", { to: i.to, consult: i.consult }, await resolve(ctx, String(i.ref))) },
  { name: "propose_quote_from_product", label: "견적 채우기를 제안하는 중", description: "문의의 견적을 상품(여행상품)의 일정과 판매가로 채우자고 제안한다. 지금 적힌 판매요금 · 항공 · 숙박 · 골프 내용이 바뀐다. 견적서 발행은 따로 한다.", props: { ref: REF, product_id: str("find_products 가 준 product_id", 200), depart_date: str("출발일 YYYY-MM-DD", 10), people: int("인원") }, run: async (i, ctx) => propose(ctx, "quote-product", { productId: i.product_id, departDate: i.depart_date, people: i.people }, await resolve(ctx, String(i.ref))) },
  { name: "propose_issue_quote", label: "견적서 발행을 제안하는 중", description: "견적서 발행을 제안한다. check = 확인용(고객이 보고 고르는 견적), pay = 결제용(고객이 확인한 최종 금액 — 선택안이 하나일 때만).", props: { ref: REF, kind: pick(["check", "pay"], "check 확인용 · pay 결제용") }, run: async (i, ctx) => propose(ctx, "issue-quote", { quoteKind: i.kind }, await resolve(ctx, String(i.ref))) },
  { name: "propose_payment_request", label: "결제 요청을 제안하는 중", description: "결제 요청 기록을 제안한다. 결제용 견적서를 발행한 뒤에만 되고, 요청 합계는 견적 총액을 넘지 못한다. 금액은 담당자가 말한 값이나 get_inquiry 의 남은 금액(remain)을 쓴다 — 예약금 비율을 지어내지 않는다.", props: { ref: REF, kind: pick(["deposit", "balance", "full"], "deposit 예약금 · balance 잔금 · full 전액"), method: pick(["bank", "card"], "bank 계좌 입금 · card 카드 결제 링크"), amount: int("요청 금액(원)"), due_date: str("결제 기한 YYYY-MM-DD. 없으면 빈 글", 10), memo: str("메모. 없으면 빈 글", 200) }, run: async (i, ctx) => propose(ctx, "pay-request", { payKind: i.kind, method: i.method, amount: i.amount, dueDate: i.due_date, memo: i.memo }, await resolve(ctx, String(i.ref))) },
  { name: "propose_payment_paid", label: "입금 확인을 제안하는 중", description: "결제 대기 중인 요청의 입금 확인을 제안한다. 담당자가 입금됐다고 말했을 때만 쓴다. payment_id 는 get_inquiry 의 pay.requests 에서 읽는다.", props: { ref: REF, payment_id: str("get_inquiry 의 pay.requests[].payment_id", 200), paid_date: str("입금일 YYYY-MM-DD(말이 없으면 오늘)", 10) }, run: async (i, ctx) => propose(ctx, "pay-paid", { paymentId: i.payment_id, paidDate: i.paid_date }, await resolve(ctx, String(i.ref))) },
  { name: "propose_arrange", label: "수배 체크 변경을 제안하는 중", description: "수배 체크(항공 · 호텔 · 골프장)를 바꾸자고 제안한다. 입금이 확인된 뒤에만 수배 요청 · 수배 확정으로 바꿀 수 있다. 바꾸지 않는 항목은 keep.", props: { ref: REF, air: pick(ARR, "항공: keep 그대로 · none 미수배 · requested 수배 요청 · confirmed 수배 확정 · na 해당 없음"), hotel: pick(ARR, "호텔(같은 값)"), golf: pick(ARR, "골프장(같은 값)") }, run: async (i, ctx) => propose(ctx, "arrange", { air: i.air, hotel: i.hotel, golf: i.golf }, await resolve(ctx, String(i.ref))) },
  { name: "propose_memo", label: "메모를 제안하는 중", description: "문의의 비고(상담 경과)에 한 줄을 더하자고 제안한다. 담당자가 남기라고 한 내용만 적는다.", props: { ref: REF, text: str("적을 내용(500자까지)", 500) }, run: async (i, ctx) => propose(ctx, "memo", { text: i.text }, await resolve(ctx, String(i.ref))) },
  { name: "propose_new_inquiry", label: "새 문의 등록을 제안하는 중", description: "담당자가 전한 새 문의를 문의관리에 등록하자고 제안한다. 연락처는 받지 않는다(등록 뒤 담당자가 직접 넣는다). 모르는 칸은 빈 글 · 0.", props: { name: str("고객 이름(담당자가 말한 그대로)", 40), channel: pick(CHANNELS, "접수 채널: instagram 인스타 · kakao 카카오 채널 · direct 직판 · web 홈페이지 · etc 기타"), region: str("희망 지역(예: 인천-다카마쓰)", 60), depart_text: str("출발 시기(예: 2월 7일 · 3월 하순)", 40), people: int("인원. 모르면 0"), product_text: str("상품 내용(예: 3박4일 54홀)", 120), memo: str("비고", 500) }, run: async (i, ctx) => propose(ctx, "new-inquiry", { name: i.name, channel: i.channel, route: i.region, departText: i.depart_text, people: i.people, productText: i.product_text, memo: i.memo }) },
];

/** 모델에게 보내는 도구 목록(순서를 바꾸지 않는다 — 프롬프트 캐시가 깨진다) */
export const toolParams = () => TOOLS.map((t) => ({ name: t.name, description: t.description, strict: true, input_schema: { type: "object" as const, properties: Object.fromEntries(Object.entries(t.props).map(([k, s]) => [k, s.json])), required: Object.keys(t.props), additionalProperties: false } }));
export const toolLabel = (name: string) => TOOLS.find((t) => t.name === name)?.label ?? "확인하는 중";
/** 도구 한 번 실행. 값이 틀리거나 조건이 안 맞으면 이유를 글로 돌려준다(모델이 담당자에게 설명한다). 그 밖의 오류는 로그에 종류만 남긴다 */
export async function runTool(name: string, input: unknown, ctx: ChatCtx): Promise<{ content: string; isError: boolean }> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { content: `없는 도구입니다: ${name}`, isError: true };
  const parsed = z.strictObject(Object.fromEntries(Object.entries(t.props).map(([k, s]) => [k, s.zod]))).safeParse(input);
  if (!parsed.success) return { content: `도구에 넘긴 값이 맞지 않습니다: ${parsed.error.issues.slice(0, 3).map((x) => `${x.path.join(".")} ${x.message}`).join(", ")}`, isError: true };
  try { return { content: JSON.stringify(await t.run(parsed.data as In, ctx)), isError: false }; }
  catch (e) {
    const why = e instanceof ToolError ? e.message : refusalText(e);
    if (why) return { content: why, isError: true };
    console.error(`[agent] 도구 ${name} 실패`, e instanceof Error ? e.name : "error");
    return { content: "자료를 읽는 중 오류가 났습니다. 잠시 뒤 다시 시도하거나 그 화면에서 직접 확인하세요.", isError: true };
  }
}
