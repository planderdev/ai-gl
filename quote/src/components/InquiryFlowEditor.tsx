"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { FlowArrange, FlowDay, FlowLocalCash, FlowPayKind, FlowPayMethod, FlowPayment, Inquiry, InquiryConsult, InquiryFlow, InquiryStatus, ItineraryTemplate } from "@/types";
import {
  AIRFARE_NOTICE, ARRANGE_ITEM_LABEL, ARRANGE_KEYS, ARRANGE_START_MESSAGE, FLOW_ARRANGES, FLOW_ARRANGE_CHIP, FLOW_ARRANGE_LABEL, FLOW_DOC_ICON, FLOW_DOC_LABEL, LOCAL_CURRENCIES, LOCAL_CURRENCY_LABEL, PAY_KINDS, PAY_KIND_LABEL, PAY_METHODS, PAY_METHOD_LABEL, PAY_STATUS_CHIP, PAY_STATUS_LABEL, QUOTE_KIND_LABEL, TOKEN_HELP,
  altsOf, arrangeDone, bodyOf, checkOutOf, confirmIssued, dayShort, defaultItinerary, fitDays, flowDocHref, flowExcelHref, hasPaid, isDefaultItinerary, isIsoDay, lineTotal, localCashSum, localMoney, nightsOf, overRequestMessage, payGateMessage, paySummary, periodText, quoteAltTotals, quoteKindOf, quoteTotal, rowId, stageGate, won,
  type FlowBody, type FlowDocKind,
} from "@/lib/inquiries/flow";
import { LOG_TYPE_LABEL, confirmHistoryOf, confirmStale, confirmVersionOf } from "@/lib/inquiries/flow-changes";
import type { PassportState } from "@/lib/inquiries/passport-labels";
import { guideOf, type FlowTab } from "@/lib/agent/guide";
import { fillMessage, type MessageTpl } from "@/lib/agent/messages";
import FlowGuide from "./FlowGuide";
import PassportCard from "./PassportCard";
import { CONSULTS, CONSULT_LABEL, PHASES, PHASE_CHIP, PHASE_LABEL, STATUSES, STATUS_LABEL, phaseText, viewOf } from "@/lib/inquiries/parse";

/**
 * 문의 한 건의 진행 화면: 단계 → 견적서(확인용 → 결제용) → 일정 → 결제 → 수배서 → 확정서 · 일정표.
 * 결제 요청은 결제용 견적서를 발행한 뒤에, 수배는 입금이 확인된 뒤에 시작한다(서버가 같은 함수로 막는다).
 * 금액 합계 · 단계 조건은 `flow.ts` 의 함수로만 계산하고(서버와 같은 함수), 단계 · 결제 · 발행은 서버 동작으로만 바꾼다. 화면은 미리 알리고 잠그기만 한다.
 */
type Tab = FlowTab;
const TABS: [Tab, string, string][] = [["quote", "견적서", "ri-file-text-line"], ["trip", "일정", "ri-route-line"], ["pay", "결제", "ri-bank-card-line"], ["arrange", "수배서", "ri-send-plane-line"], ["confirm", "확정서", "ri-file-list-3-line"], ["log", "이력", "ri-history-line"]];
interface ProductOption { id: string; name: string; group: string; region: string; saleType: string; from: string; to: string; nights: number }
interface CustomerHit { id: string; name: string; nameEn: string; phone: string; gender: "" | "M" | "F" }
interface Props { inquiry: Inquiry; flow: InquiryFlow; saved: boolean; products: ProductOption[]; templates: ItineraryTemplate[]; staff: string[]; today: string; canLocal: boolean; passports: PassportState; messages?: MessageTpl[]; initialTab?: FlowTab }

const num = (v: string) => { const n = Math.floor(Number(v.replace(/[^\d.-]/g, ""))); return Number.isFinite(n) && n > 0 ? n : 0; };
const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);
const F = ({ label, children, wide, hint }: { label: string; children: React.ReactNode; wide?: boolean; hint?: string }) => (
  <label className={`block text-sm ${wide ? "md:col-span-2" : ""}`}><span className="admin-label mb-1 block">{label}</span>{children}{hint && <span className="mt-1 block text-xs text-[var(--admin-text-soft)]">{hint}</span>}</label>
);
const Card = ({ title, desc, tone, actions, children }: { title: string; desc?: string; tone?: "internal"; actions?: React.ReactNode; children: React.ReactNode }) => (
  <section className={`admin-card ${tone === "internal" ? "!border-[var(--admin-warning)]" : ""}`}>
    <div className="admin-card__head flex-wrap gap-2"><h2 className="flex items-center gap-2">{title}{tone === "internal" && <span className="admin-chip admin-chip--warning"><i className="ri-lock-2-line" /> 내부용</span>}</h2>{desc && <span className="admin-card__desc">{desc}</span>}{actions && <span className="ml-auto flex flex-wrap gap-1.5">{actions}</span>}</div>
    <div className="admin-card__body space-y-3">{children}</div>
  </section>
);
const DocLinks = ({ id, kinds }: { id: string; kinds: FlowDocKind[] }) => (
  <>{kinds.map((k) => <span key={k} className="inline-flex"><Link href={flowDocHref(id, k)} prefetch={false} className="admin-btn admin-btn--light admin-btn--xs !rounded-r-none"><i className={FLOW_DOC_ICON[k]} /> {FLOW_DOC_LABEL[k]} 인쇄 · PDF</Link><a href={flowExcelHref(id, k)} download className="admin-btn admin-btn--light admin-btn--xs !rounded-l-none !border-l-0" title={`${FLOW_DOC_LABEL[k]} 엑셀 내려받기`}><i className="ri-file-excel-2-line" /> 엑셀</a></span>)}</>
);
const xs = "admin-btn admin-btn--light admin-btn--xs";
const stamp = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
type LogFilter = "all" | "edit" | "etc";
const LOG_FILTERS: [LogFilter, string][] = [["all", "전체"], ["edit", "내용 수정"], ["etc", "발행 · 결제 · 단계"]];
const cell = "w-full !h-8 !px-2 text-[13px]";

export default function InquiryFlowEditor(props: Props) {
  const router = useRouter();
  const { products, staff, today, canLocal } = props;
  const [inquiry, setInquiry] = useState(props.inquiry);
  const [flow, setFlow] = useState(props.flow);
  const [saved, setSaved] = useState(props.saved);
  const [d, setD] = useState<FlowBody>(() => bodyOf(props.flow));
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<Tab>(props.initialTab ?? "quote");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [gate, setGate] = useState<{ to: InquiryStatus; consult?: InquiryConsult | ""; reasons: string[]; note: string } | null>(null);
  const [templates, setTemplates] = useState(props.templates);
  const [pick, setPick] = useState({ productId: props.flow.productId ?? "", templateId: "", tplName: "", tplRegion: "" });
  const [pay, setPay] = useState<{ kind: FlowPayKind; method: FlowPayMethod; amount: string; dueDate: string; link: string; memo: string }>({ kind: "deposit", method: "bank", amount: "", dueDate: "", link: "", memo: "" });
  const [payPick, setPayPick] = useState<string[]>([]);
  const [cash, setCash] = useState<{ date: string; item: string; currency: FlowLocalCash["currency"]; amount: string; memo: string }>({ date: props.today, item: "", currency: "JPY", amount: "", memo: "" });
  const [cq, setCq] = useState("");
  const [reissueNote, setReissueNote] = useState("");
  const [logFilter, setLogFilter] = useState<LogFilter>("all");
  const [hits, setHits] = useState<CustomerHit[] | null>(null);

  const id = inquiry.id, api = `/api/inquiries/${encodeURIComponent(id)}/flow`;
  const view = useMemo(() => viewOf(inquiry, today), [inquiry, today]);
  /** 화면에 보이는 값 = 저장된 기록 + 아직 저장하지 않은 수정 */
  const cur = useMemo<InquiryFlow>(() => ({ ...flow, ...d, productId: d.productId ?? undefined }), [flow, d]);
  const total = quoteTotal(cur), sum = paySummary(cur);
  const alts = altsOf(cur), altTotals = quoteAltTotals(cur), quoteKind = quoteKindOf(flow);
  const payBlock = payGateMessage(cur), paidOk = hasPaid(flow);
  const issued = confirmIssued(inquiry, flow);
  const confirmLeft = stageGate("confirmed", cur);
  const quoteStale = !!flow.quote.issuedAt && flow.quote.total !== total;
  /** 확정서 · 일정표: 판 · 판별 발행 기록 · 발행한 뒤 문서에 나가는 내용이 바뀌었는가(저장하지 않은 수정 포함) */
  const confirmVersion = confirmVersionOf(flow), confirmHistory = confirmHistoryOf(flow), confirmChanged = confirmStale(inquiry, cur);
  const editsAfterIssue = issued && flow.confirm.issuedAt ? flow.logs.filter((l) => l.type === "edit" && l.at > flow.confirm.issuedAt!) : [];
  /** 업무 에이전트의 안내(저장된 기록 기준 — 브리핑과 같은 계산). 탭을 고르면 그 탭으로 내려간다 */
  const guide = useMemo(() => guideOf(view, saved ? flow : null, today), [view, flow, saved, today]);
  const openTab = (t: FlowTab) => { setTab(t); requestAnimationFrame(() => document.getElementById("flow-tabs")?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const shownLogs = flow.logs.filter((l) => logFilter === "all" || (logFilter === "edit") === (l.type === "edit"));

  const edit = (patch: Partial<FlowBody>) => { setD((p) => ({ ...p, ...patch })); setDirty(true); setMsg(null); };
  const editRow = <K extends "flights" | "stays" | "rounds" | "travelers" | "priceLines">(key: K, rid: string, patch: Partial<FlowBody[K][number]>) => edit({ [key]: d[key].map((r) => (r.id === rid ? { ...r, ...patch } : r)) } as Partial<FlowBody>);
  const dropRow = (key: "flights" | "stays" | "rounds" | "travelers" | "priceLines", rid: string) => edit({ [key]: d[key].filter((r) => r.id !== rid) } as Partial<FlowBody>);
  const editDay = (i: number, patch: Partial<FlowDay>) => edit({ itinerary: { ...d.itinerary, days: d.itinerary.days.map((x, k) => (k === i ? { ...x, ...patch } : x)) } });

  function take(j: { inquiry: Inquiry; flow: InquiryFlow; saved: boolean }, keepDraft = false) {
    setInquiry(j.inquiry); setFlow(j.flow); setSaved(j.saved);
    if (!keepDraft) { setD(bodyOf(j.flow)); setDirty(false); }
    router.refresh();
  }
  const errorText = (j: { error?: string; issues?: { message: string; path?: (string | number)[] }[] }) => (j.error === "validation_error" ? `입력값을 확인해 주세요 — ${(j.issues ?? []).slice(0, 3).map((i) => i.message).join(", ")}` : j.error || "처리하지 못했습니다");
  async function save(): Promise<boolean> {
    setBusy(true); setMsg(null);
    const res = await fetch(api, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...d, ...(saved ? { expect: flow.updatedAt } : {}) }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: errorText(j) }); return false; }
    take(j); setMsg({ ok: true, text: "저장했습니다." });
    return true;
  }
  /** 서버 동작(발행 · 단계 · 결제 · 현지 현금 수취). 고친 내용이 있으면 먼저 저장한다 */
  async function act(body: Record<string, unknown>, done?: string): Promise<boolean> {
    if (dirty && !(await save())) return false;
    setBusy(true); setMsg(null);
    const res = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.status === 409 && j.canForce && body.action === "stage") { setGate({ to: body.to as InquiryStatus, consult: body.consult as InquiryConsult | "" | undefined, reasons: j.reasons ?? [], note: "" }); return false; }
    if (!res.ok) { setMsg({ ok: false, text: errorText(j) }); return false; }
    take(j); setGate(null); if (done) setMsg({ ok: true, text: done });
    return true;
  }
  const moveTo = (to: InquiryStatus, consult?: InquiryConsult | "") => act({ action: "stage", to, ...(consult !== undefined ? { consult } : {}) }, `‘${STATUS_LABEL[to]}’ 단계로 넘겼습니다.`);

  async function loadProduct() {
    if (!pick.productId) { setMsg({ ok: false, text: "불러올 여행상품을 고르세요." }); return; }
    if (!isIsoDay(d.departDate)) { setMsg({ ok: false, text: "출발일을 먼저 넣으세요." }); return; }
    if ((d.priceLines.length || d.stays.length || d.rounds.length) && !window.confirm("지금 적힌 판매요금 · 항공 · 숙박 · 골프 내용을 여행상품의 값으로 바꿉니다. 계속할까요?")) return;
    setBusy(true);
    const res = await fetch(`${api}/product?${new URLSearchParams({ productId: pick.productId, date: d.departDate, people: String(d.people || 0) })}`);
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: errorText(j) }); return; }
    const days = Math.max(1, nightsOf(j) + 1);
    // 일정표를 아직 손대지 않았으면(기본 줄 그대로) 불러온 상품의 판매 유형 · 박수에 맞는 기본 줄로 다시 만든다. 손댄 일정은 날 수만 맞춘다
    const itinerary = isDefaultItinerary(d.itinerary) ? defaultItinerary({ departDate: d.departDate, returnDate: j.returnDate, saleType: j.saleType }) : { ...d.itinerary, days: fitDays(d.itinerary.days, days) };
    edit({ productId: j.productId, title: j.title, saleType: j.saleType, returnDate: j.returnDate, flights: j.flights, stays: j.stays, rounds: j.rounds, priceLines: j.priceLines, includes: j.includes, excludes: j.excludes, arrange: { ...d.arrange, air: j.arrangeAir === "na" ? "na" : d.arrange.air === "na" ? "none" : d.arrange.air }, itinerary });
    setMsg({ ok: true, text: ["여행상품의 일정과 판매가를 채웠습니다. 확인한 뒤 저장하세요.", ...(j.notes ?? [])].join(" ") });
  }
  async function findCustomers() {
    const res = await fetch(`/api/inquiries/customers?q=${encodeURIComponent(cq.trim())}`);
    const j = await res.json().catch(() => ({}));
    setHits(res.ok ? j.items ?? [] : []);
  }
  const addTraveler = (c?: CustomerHit) => {
    const [surname = "", ...given] = (c?.nameEn ?? "").trim().split(/\s+/).filter(Boolean);
    edit({ travelers: [...d.travelers, { id: rowId("tv"), nameKo: c?.name ?? "", surname, given: given.join(" "), gender: c?.gender ?? "", type: "ADT", phone: c?.phone ?? "" }] });
  };
  function loadTemplate() {
    const t = templates.find((x) => x.id === pick.templateId);
    if (!t) { setMsg({ ok: false, text: "불러올 일정 양식을 고르세요." }); return; }
    const want = isIsoDay(d.departDate) && isIsoDay(d.returnDate) ? nightsOf(d) + 1 : t.itinerary.days.length;
    edit({ itinerary: { head: t.itinerary.head, days: fitDays(t.itinerary.days, want), notes: t.itinerary.notes.map((n) => ({ ...n })) } });
    setMsg({ ok: true, text: `‘${t.name}’ 양식을 불러왔습니다${want !== t.itinerary.days.length ? ` (${t.itinerary.days.length}일 → ${want}일로 맞춤)` : ""}. 확인한 뒤 저장하세요.` });
  }
  async function saveTemplate() {
    if (!pick.tplName.trim()) { setMsg({ ok: false, text: "양식 이름을 적으세요." }); return; }
    const same = templates.find((x) => x.name === pick.tplName.trim());
    if (same && !window.confirm(`‘${same.name}’ 양식이 이미 있습니다. 지금 일정으로 바꿀까요?`)) return;
    setBusy(true);
    const res = await fetch("/api/inquiries/templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(same ? { id: same.id } : {}), name: pick.tplName.trim(), region: pick.tplRegion.trim(), itinerary: d.itinerary }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: errorText(j) }); return; }
    setTemplates(j.items ?? []); setPick((p) => ({ ...p, tplName: "", tplRegion: "" })); setMsg({ ok: true, text: "일정 양식으로 저장했습니다. 다른 문의에서 ‘기존 일정 불러오기’로 쓸 수 있습니다." });
  }
  async function removeTemplate() {
    const t = templates.find((x) => x.id === pick.templateId);
    if (!t || !window.confirm(`‘${t.name}’ 양식을 지울까요?`)) return;
    const res = await fetch(`/api/inquiries/templates/${encodeURIComponent(t.id)}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    if (res.ok) { setTemplates(j.items ?? []); setPick((p) => ({ ...p, templateId: "" })); }
  }
  async function requestPay() {
    const amount = num(pay.amount);
    const over = amount > 0 ? overRequestMessage(cur, amount) : "요청 금액을 넣으세요.";
    if (over) { setMsg({ ok: false, text: over }); return; }
    if (await act({ action: "pay-add", kind: pay.kind, method: pay.method, amount, dueDate: pay.dueDate, link: pay.link.trim(), memo: pay.memo.trim() }, "결제 요청을 기록했습니다.")) { setPay((p) => ({ ...p, amount: "", link: "", memo: "" })); setPayPick([]); }
  }
  /** 판매요금 줄을 골라 그 합계만 요청한다(나머지는 미수로 남는다). 아직 요청하지 않은 금액을 넘지 않게 맞춘다 */
  function togglePick(lid: string) {
    const next = payPick.includes(lid) ? payPick.filter((x) => x !== lid) : [...payPick, lid];
    const picked = cur.priceLines.filter((l) => next.includes(l.id));
    const amount = Math.min(picked.reduce((a, l) => a + lineTotal(l), 0), sum.remain);
    setPayPick(next);
    setPay((p) => ({ ...p, amount: amount ? String(amount) : "", memo: picked.map((l) => [l.item, l.fareType].filter(Boolean).join(" ")).join(", ").slice(0, 300) }));
  }
  async function addCash() {
    const amount = num(cash.amount);
    if (!cash.item.trim() || !amount || !isIsoDay(cash.date)) { setMsg({ ok: false, text: "수취일 · 내역 · 금액을 넣으세요." }); return; }
    if (await act({ action: "local-add", date: cash.date, item: cash.item.trim(), currency: cash.currency, amount, memo: cash.memo.trim() }, "현지 현금 수취를 기록했습니다.")) setCash((c) => ({ ...c, item: "", amount: "", memo: "" }));
  }
  async function reissueConfirm() {
    if (await act({ action: "issue-confirm", note: reissueNote.trim() }, "확정서 · 일정표를 다시 발행했습니다. 발행 기록과 이력에 남았습니다.")) setReissueNote("");
  }
  const setPayStatus = (p: FlowPayment, status: FlowPayment["status"]) => act({ action: "pay-set", paymentId: p.id, status, ...(status === "paid" ? { paidDate: today } : {}) });

  const stageIndex = PHASES.indexOf(view.phase);
  const nextStage: InquiryStatus | null = inquiry.status === "new" ? "in_progress" : inquiry.status === "in_progress" ? "quoted" : inquiry.status === "quoted" ? "confirmed" : null;
  const staffList = <datalist id="flow-staff">{staff.map((s) => <option key={s} value={s} />)}</datalist>;

  return (
    <>
      {staffList}
      {/* ── 단계 ── */}
      <section className="admin-card">
        <div className="admin-card__body space-y-3">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm">
            {PHASES.map((p, i) => (
              <li key={p} className="flex items-center gap-1.5">
                <span className={`${i === stageIndex ? PHASE_CHIP[p] : "admin-chip admin-chip--gray"} ${i === stageIndex ? "!min-h-8 !px-3 !text-[13px]" : i < stageIndex ? "" : "opacity-60"}`}>{i < stageIndex && view.phase !== "closed" ? <i className="ri-check-line" /> : null}{i === stageIndex ? phaseText(view) : PHASE_LABEL[p]}</span>
                {i < PHASES.length - 1 && <i className="ri-arrow-right-s-line text-[var(--admin-text-soft)]" />}
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-2">
            {inquiry.status === "in_progress" && CONSULTS.map((c) => <button key={c} type="button" disabled={busy} onClick={() => moveTo("in_progress", inquiry.consult === c ? "" : c)} className={`admin-btn admin-btn--xs ${inquiry.consult === c ? "admin-btn--primary" : "admin-btn--light"}`}>{CONSULT_LABEL[c]}</button>)}
            {nextStage && <button type="button" className="admin-btn admin-btn--primary" disabled={busy} onClick={() => moveTo(nextStage, nextStage === "in_progress" ? "quoting" : undefined)}><i className="ri-arrow-right-line" /> {nextStage === "confirmed" ? "확정서로 변환하기 (출발 확정)" : `‘${STATUS_LABEL[nextStage]}’ 단계로`}</button>}
            <label className="ml-auto flex items-center gap-2 text-sm text-[var(--admin-text-muted)]">단계 직접 바꾸기
              <select value={inquiry.status} disabled={busy} onChange={(e) => moveTo(e.target.value as InquiryStatus)} aria-label="단계 직접 바꾸기">{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
            </label>
          </div>
          {view.phase !== inquiry.status && <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 출발 확정된 문의는 출발일({dayShort(view.confirmDate || view.departIso)})이 되면 ‘여행 중’, 귀국일({dayShort(view.tripEnd)})이 지나면 ‘종료’로 자동으로 바뀌어 보입니다.</p>}
          {gate && (
            <div className="rounded-xl bg-[var(--admin-warning-soft)] p-3 text-sm">
              <p className="font-bold text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> ‘{STATUS_LABEL[gate.to]}’ 단계로 넘기기 전에 남은 일이 있습니다</p>
              <ul className="mt-1 list-disc pl-5 text-[var(--admin-text)]">{gate.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input value={gate.note} onChange={(e) => setGate({ ...gate, note: e.target.value })} placeholder="강제로 넘기는 이유 (예: 대표님 구두 확인)" className="w-72" aria-label="강제로 넘기는 이유" />
                <button type="button" className="admin-btn admin-btn--danger" disabled={busy} onClick={() => act({ action: "stage", to: gate.to, ...(gate.consult !== undefined ? { consult: gate.consult } : {}), force: true, note: gate.note.trim() }, `‘${STATUS_LABEL[gate.to]}’ 단계로 강제로 넘겼습니다. 이력에 남았습니다.`)}><i className="ri-skip-forward-line" /> 강제로 넘기기</button>
                <button type="button" className="btn-ghost" onClick={() => setGate(null)}>취소</button>
              </div>
            </div>
          )}
          <div className="grid gap-3 border-t border-[var(--admin-border)] pt-3 md:grid-cols-3">
            {([["quote", "견적서 담당"], ["arrange", "수배서 담당"], ["confirm", "확정서 담당"]] as const).map(([k, label]) => <F key={k} label={label}><input list="flow-staff" value={d.assignees[k]} onChange={(e) => edit({ assignees: { ...d.assignees, [k]: e.target.value } })} className="w-full" placeholder="담당자 이름" /></F>)}
          </div>
        </div>
      </section>

      <FlowGuide guide={guide} messages={props.messages ?? []} fill={(body) => fillMessage(body, inquiry, saved ? flow : null)} onTab={openTab} dirty={dirty} ledgerHref={flow.bookingId ? `/mng/bookings/${encodeURIComponent(flow.bookingId)}#settlement` : undefined} />

      {/* ── 기본 정보 ── */}
      <Card title="예약 정보" desc="문서 4종에 함께 쓰이는 값입니다">
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-[var(--admin-surface-muted)] p-3">
          <F label="여행상품에 등록된 상품 불러오기"><select value={pick.productId} onChange={(e) => setPick({ ...pick, productId: e.target.value })} className="w-80 max-w-full"><option value="">여행상품 고르기</option>{products.map((p) => <option key={p.id} value={p.id}>{p.region} · {p.group ? `${p.group} › ` : ""}{p.name}{p.saleType === "land" ? " (현지착)" : ""}</option>)}</select></F>
          <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={loadProduct}><i className="ri-download-2-line" /> 출발일 기준으로 불러오기</button>
          <span className="text-xs text-[var(--admin-text-muted)]">출발일의 항공편 · 숙박 · 골프 일정과 여행상품의 판매가(1인)를 채웁니다.</span>
        </div>
        <div className="grid gap-3 md:grid-cols-4">
          <F label="행사코드"><input value={d.code} onChange={(e) => edit({ code: e.target.value })} className="w-full" placeholder="문서의 행사명 칸에 나갑니다" /></F>
          <F label="상품명" wide><input value={d.title} onChange={(e) => edit({ title: e.target.value })} className="w-full" /></F>
          <F label="판매 유형"><select value={d.saleType} onChange={(e) => edit({ saleType: e.target.value as FlowBody["saleType"], arrange: { ...d.arrange, air: e.target.value === "land" ? "na" : d.arrange.air === "na" ? "none" : d.arrange.air } })} className="w-full"><option value="">미정</option><option value="air">항공 포함</option><option value="land">항공 불포함(현지착 · 손님 발권)</option></select></F>
          <F label="출발일"><input type="date" value={d.departDate} onChange={(e) => edit({ departDate: e.target.value })} className="w-full" /></F>
          <F label="도착일(귀국)" hint={periodText(d)}><input type="date" value={d.returnDate} min={d.departDate || undefined} onChange={(e) => edit({ returnDate: e.target.value })} className="w-full" /></F>
          <F label="인원"><input type="number" min={0} value={d.people || ""} onChange={(e) => edit({ people: num(e.target.value) })} className="w-full" /></F>
          <F label="대리점"><input value={d.agent} onChange={(e) => edit({ agent: e.target.value })} className="w-full" placeholder="직판" /></F>
          <F label="예약자명"><input value={d.bookerName} onChange={(e) => edit({ bookerName: e.target.value })} className="w-full" /></F>
          <F label="예약자 연락처"><input value={d.bookerPhone} onChange={(e) => edit({ bookerPhone: e.target.value })} className="w-full" /></F>
          <F label="담당(연락처)" wide><input value={d.manager} onChange={(e) => edit({ manager: e.target.value })} className="w-full" placeholder="수배서에 나가는 담당자 이름 · 연락처" /></F>
        </div>
      </Card>

      <nav id="flow-tabs" className="flex scroll-mt-20 flex-wrap gap-1.5" aria-label="진행 단계별 화면">
        {TABS.map(([k, label, icon]) => <button key={k} type="button" onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} className={`admin-btn ${tab === k ? "admin-btn--primary" : "admin-btn--light"}`}><i className={icon} /> {label}{k === "pay" && sum.waiting > 0 ? <span className="admin-chip admin-chip--warning !min-h-5 !px-1.5 !text-[11px]">결제 대기</span> : null}</button>)}
      </nav>

      {/* ── 견적서 ── */}
      {tab === "quote" && (
        <Card title="견적서" desc="고객에게 보내는 문서 · 확인용 → 결제용 두 단계로 발행합니다" actions={<DocLinks id={id} kinds={["quote"]} />}>
          <div className="overflow-auto">
            <table className="admin-table min-w-[900px]">
              <thead><tr><th>판매항목</th><th>요금구분</th><th>구분</th><th className="text-right">금액(1인)</th><th className="text-right">인원</th><th className="text-right">합계금액</th><th>선택안</th><th></th></tr></thead>
              <tbody>
                {d.priceLines.map((l) => (
                  <tr key={l.id}>
                    <td><input value={l.item} onChange={(e) => editRow("priceLines", l.id, { item: e.target.value })} className={cell} list="flow-price-items" aria-label="판매항목" /></td>
                    <td><input value={l.fareType} onChange={(e) => editRow("priceLines", l.id, { fareType: e.target.value })} className={cell} placeholder="싱글차지 · 2인 플레이 추가 등" aria-label="요금구분" /></td>
                    <td><input value={l.paxType} onChange={(e) => editRow("priceLines", l.id, { paxType: e.target.value })} className={`${cell} !w-20`} aria-label="구분" /></td>
                    <td><input inputMode="numeric" value={l.unit ? l.unit.toLocaleString("ko-KR") : ""} onChange={(e) => editRow("priceLines", l.id, { unit: num(e.target.value) })} className={`${cell} text-right tabular-nums`} aria-label="금액" /></td>
                    <td><input type="number" min={0} value={l.qty || ""} onChange={(e) => editRow("priceLines", l.id, { qty: num(e.target.value) })} className={`${cell} !w-20 text-right`} aria-label="인원" /></td>
                    <td className="whitespace-nowrap text-right font-bold tabular-nums">{won(lineTotal(l))}</td>
                    <td><input value={l.alt ?? ""} onChange={(e) => editRow("priceLines", l.id, { alt: e.target.value })} className={`${cell} !w-28`} list="flow-alts" placeholder="공통" aria-label="선택안" /></td>
                    <td><button type="button" className="btn-ghost !px-2" onClick={() => dropRow("priceLines", l.id)} aria-label="줄 지우기"><i className="ri-close-line" /></button></td>
                  </tr>
                ))}
                {!d.priceLines.length && <tr><td colSpan={8} className="py-6 text-center text-[var(--admin-text-muted)]">판매요금이 비어 있습니다. 여행상품을 불러오거나 줄을 더하세요.</td></tr>}
              </tbody>
            </table>
            <datalist id="flow-price-items"><option value="기본상품가" /><option value="추가요금" /></datalist>
            <datalist id="flow-alts">{alts.map((a) => <option key={a} value={a} />)}</datalist>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <button type="button" className={xs} onClick={() => edit({ priceLines: [...d.priceLines, { id: rowId("pl"), item: d.priceLines.length ? "추가요금" : "기본상품가", fareType: "", paxType: "성인", unit: 0, qty: d.people || 1 }] })}><i className="ri-add-line" /> 줄 더하기</button>
            <span className="ml-auto" />
            <F label="총금액 할인(원)"><input inputMode="numeric" value={d.discount ? d.discount.toLocaleString("ko-KR") : ""} onChange={(e) => edit({ discount: num(e.target.value) })} className="w-36 text-right tabular-nums" /></F>
            <F label="할인 사유"><input value={d.discountNote} onChange={(e) => edit({ discountNote: e.target.value })} className="w-44" placeholder="문서에 함께 나갑니다" /></F>
            {altTotals.map((a) => <div key={a.alt} className="rounded-xl bg-[var(--admin-primary-soft)] px-4 py-2 text-right"><span className="block text-xs font-bold text-[var(--admin-text-muted)]">총합계{a.alt ? ` · ${a.alt}` : ""}{d.discount > 0 ? ` (합계 ${won(a.subtotal)} − 할인)` : ""}</span><b className="text-lg tabular-nums text-[var(--admin-primary)]">{won(a.total)}</b>{a.perPerson != null && a.total > 0 && <span className="block text-xs text-[var(--admin-text-muted)]">1인 {won(a.perPerson)}</span>}</div>)}
          </div>
          <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 출발일 · 구성별 요금을 나란히 보여 주려면 ‘선택안’ 칸에 이름(예: 2/7 출발, 2/21 출발)을 적으세요. 확인용 견적서에 안별 총합계가 따로 나옵니다. 선택안을 비운 줄(추가요금 등)은 모든 안에 함께 들어갑니다.{alts.length > 1 ? ` 지금 선택안 ${alts.length}개 — 고객이 고른 안만 남기면 결제용 견적서를 발행할 수 있습니다.` : ""}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <F label="포함사항 (한 줄에 하나)"><textarea rows={5} value={d.includes.join("\n")} onChange={(e) => edit({ includes: e.target.value.split("\n") })} onBlur={() => edit({ includes: lines(d.includes.join("\n")) })} className="w-full" /></F>
            <F label="불포함사항 (한 줄에 하나)"><textarea rows={5} value={d.excludes.join("\n")} onChange={(e) => edit({ excludes: e.target.value.split("\n") })} onBlur={() => edit({ excludes: lines(d.excludes.join("\n")) })} className="w-full" placeholder="현지 케어비처럼 현지에서 내는 금액 안내도 여기에 적습니다" /></F>
            <F label="참고사항 (견적서 안내 문구)"><textarea rows={3} value={d.quoteNote} onChange={(e) => edit({ quoteNote: e.target.value })} className="w-full" placeholder="이용 차량 · 셀프 플레이 · 결제 방법 등 고객에게 알릴 내용" /></F>
            <div className="text-sm"><span className="admin-label mb-1 block">견적 유효기간</span><p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-[13px] text-[var(--admin-text-muted)]">유효기간은 두지 않습니다. {d.saleType === "land" ? "항공 불포함 상품이라 항공 요금 안내는 싣지 않습니다." : <>대신 견적서에 이 안내가 함께 나갑니다 — “{AIRFARE_NOTICE}”</>}</p></div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--admin-border)] pt-3">
            <button type="button" className={`admin-btn ${quoteKind ? "admin-btn--light" : "admin-btn--primary"}`} disabled={busy || total <= 0} onClick={() => act({ action: "issue-quote", kind: "check" }, "확인용 견적서를 발행했습니다. ‘견적서 인쇄 · PDF’로 열어 고객에게 보내세요.")}><i className="ri-file-search-line" /> 확인용 견적서 {quoteKind ? "다시 발행" : "발행"}</button>
            <button type="button" className={`admin-btn ${quoteKind ? "admin-btn--primary" : "admin-btn--light"}`} disabled={busy || total <= 0 || alts.length > 1} title={alts.length > 1 ? "선택안을 하나만 남기면 발행할 수 있습니다" : undefined} onClick={() => act({ action: "issue-quote", kind: "pay" }, "결제용 견적서를 발행했습니다. 결제 탭에서 결제를 요청할 수 있습니다.")}><i className="ri-file-check-line" /> 결제용 견적서(최종) {quoteKind === "pay" ? "다시 발행" : "발행"}</button>
            <span className="text-sm text-[var(--admin-text-muted)]">{quoteKind ? <><span className={`admin-chip ${quoteKind === "pay" ? "admin-chip--success" : ""} mr-1.5`}>{QUOTE_KIND_LABEL[quoteKind]}</span>{flow.quote.version}판 · {flow.quote.issuedAt?.slice(0, 10)} {flow.quote.issuedBy ?? ""} 발행 · {won(flow.quote.total ?? 0)}</> : "아직 발행하지 않았습니다. 발행해야 ‘견적서 송부’ 단계로 넘어갑니다."}</span>
            {quoteStale && <span className="admin-chip admin-chip--warning"><i className="ri-error-warning-line" /> 발행 뒤 총액이 바뀜 — 다시 발행하세요</span>}
          </div>
          <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 확인용(고객이 보고 고르는 견적) → 고객 확인 → 결제용(최종 금액) 순서로 발행합니다. 결제 요청은 결제용 견적서를 발행한 뒤에만 할 수 있습니다. 견적서에는 ‘일정’ 탭의 상세 일정이 함께 나갑니다.</p>
        </Card>
      )}

      {/* ── 일정(항공 · 숙박 · 골프 · 일정표) ── */}
      {tab === "trip" && (
        <>
          <Card title="항공 · 숙박 · 골프" desc="견적서의 상세 일정 · 수배서 · 확정서 · 일정표가 이 값을 씁니다">
            <div className="overflow-auto">
              <table className="admin-table min-w-[900px]">
                <thead><tr><th>구분</th><th>항공사</th><th>항공편</th><th>출발일자</th><th>출발시간</th><th>출발지</th><th>도착지</th><th>도착일자</th><th>도착시간</th><th></th></tr></thead>
                <tbody>
                  {d.flights.map((x) => (
                    <tr key={x.id}>
                      <td><select value={x.label} onChange={(e) => editRow("flights", x.id, { label: e.target.value as "out" | "in" })} className={cell}><option value="out">출발편</option><option value="in">도착편</option></select></td>
                      <td><input value={x.airline} onChange={(e) => editRow("flights", x.id, { airline: e.target.value })} className={cell} aria-label="항공사" /></td>
                      <td><input value={x.flightNo} onChange={(e) => editRow("flights", x.id, { flightNo: e.target.value })} className={cell} aria-label="항공편" /></td>
                      <td><input type="date" value={x.date} onChange={(e) => editRow("flights", x.id, { date: e.target.value, arrDate: x.arrDate && x.arrDate !== x.date ? x.arrDate : e.target.value })} className={cell} aria-label="출발일자" /></td>
                      <td><input value={x.dep} onChange={(e) => editRow("flights", x.id, { dep: e.target.value })} className={cell} placeholder="15:35" aria-label="출발시간" /></td>
                      <td><input value={x.from} onChange={(e) => editRow("flights", x.id, { from: e.target.value })} className={cell} aria-label="출발지" /></td>
                      <td><input value={x.to} onChange={(e) => editRow("flights", x.id, { to: e.target.value })} className={cell} aria-label="도착지" /></td>
                      <td><input type="date" value={x.arrDate} onChange={(e) => editRow("flights", x.id, { arrDate: e.target.value })} className={cell} aria-label="도착일자" /></td>
                      <td><input value={x.arr} onChange={(e) => editRow("flights", x.id, { arr: e.target.value })} className={cell} placeholder="17:15" aria-label="도착시간" /></td>
                      <td><button type="button" className="btn-ghost !px-2" onClick={() => dropRow("flights", x.id)} aria-label="줄 지우기"><i className="ri-close-line" /></button></td>
                    </tr>
                  ))}
                  {!d.flights.length && <tr><td colSpan={10} className="py-4 text-center text-[var(--admin-text-muted)]">{d.saleType === "land" ? "항공 불포함 — 고객이 직접 발권합니다." : "항공편이 없습니다."}</td></tr>}
                </tbody>
              </table>
            </div>
            <button type="button" className={xs} onClick={() => { const out = !d.flights.some((x) => x.label === "out"); const date = out ? d.departDate : d.returnDate; edit({ flights: [...d.flights, { id: rowId("fl"), label: out ? "out" : "in", airline: "", flightNo: "", date, dep: "", from: "", to: "", arrDate: date, arr: "" }] }); }}><i className="ri-add-line" /> 항공편 더하기</button>
            <div className="overflow-auto">
              <table className="admin-table min-w-[900px]">
                <thead><tr><th>호텔명</th><th>룸타입</th><th>체크인</th><th>박수</th><th>체크아웃</th><th>방수</th><th>호텔예약번호</th><th>호텔 전화</th><th></th></tr></thead>
                <tbody>
                  {d.stays.map((s) => (
                    <tr key={s.id}>
                      <td><input value={s.hotel} onChange={(e) => editRow("stays", s.id, { hotel: e.target.value })} className={cell} aria-label="호텔명" /></td>
                      <td><input value={s.roomType} onChange={(e) => editRow("stays", s.id, { roomType: e.target.value })} className={`${cell} !w-24`} placeholder="TWIN" aria-label="룸타입" /></td>
                      <td><input type="date" value={s.checkIn} onChange={(e) => editRow("stays", s.id, { checkIn: e.target.value })} className={cell} aria-label="체크인" /></td>
                      <td><input type="number" min={0} value={s.nights || ""} onChange={(e) => editRow("stays", s.id, { nights: num(e.target.value) })} className={`${cell} !w-16`} aria-label="박수" /></td>
                      <td className="whitespace-nowrap tabular-nums">{dayShort(checkOutOf(s)) || "-"}</td>
                      <td><input type="number" min={0} value={s.rooms || ""} onChange={(e) => editRow("stays", s.id, { rooms: num(e.target.value) })} className={`${cell} !w-16`} aria-label="방수" /></td>
                      <td><input value={s.reservationNo} onChange={(e) => editRow("stays", s.id, { reservationNo: e.target.value })} className={cell} aria-label="호텔예약번호" /></td>
                      <td><input value={s.tel} onChange={(e) => editRow("stays", s.id, { tel: e.target.value })} className={cell} placeholder="일정표의 {호텔} 에 함께 나갑니다" aria-label="호텔 전화" /></td>
                      <td><button type="button" className="btn-ghost !px-2" onClick={() => dropRow("stays", s.id)} aria-label="줄 지우기"><i className="ri-close-line" /></button></td>
                    </tr>
                  ))}
                  {!d.stays.length && <tr><td colSpan={9} className="py-4 text-center text-[var(--admin-text-muted)]">숙박이 없습니다.</td></tr>}
                </tbody>
              </table>
            </div>
            <button type="button" className={xs} onClick={() => edit({ stays: [...d.stays, { id: rowId("st"), hotel: "", roomType: "", checkIn: d.departDate, nights: nightsOf(d), rooms: d.people ? Math.ceil(d.people / 2) : 0, reservationNo: "", tel: "", address: "" }] })}><i className="ri-add-line" /> 숙박 더하기</button>
            <div className="overflow-auto">
              <table className="admin-table min-w-[760px]">
                <thead><tr><th>골프장명</th><th>라운딩일자</th><th>티업시간</th><th>홀수</th><th>비고</th><th></th></tr></thead>
                <tbody>
                  {d.rounds.map((g) => (
                    <tr key={g.id}>
                      <td><input value={g.course} onChange={(e) => editRow("rounds", g.id, { course: e.target.value })} className={cell} aria-label="골프장명" /></td>
                      <td><input type="date" value={g.date} onChange={(e) => editRow("rounds", g.id, { date: e.target.value })} className={cell} aria-label="라운딩일자" /></td>
                      <td><input value={g.teeOff} onChange={(e) => editRow("rounds", g.id, { teeOff: e.target.value })} className={`${cell} !w-24`} placeholder="08:30" aria-label="티업시간" /></td>
                      <td><input type="number" min={0} value={g.holes || ""} onChange={(e) => editRow("rounds", g.id, { holes: num(e.target.value) })} className={`${cell} !w-16`} aria-label="홀수" /></td>
                      <td><input value={g.memo} onChange={(e) => editRow("rounds", g.id, { memo: e.target.value })} className={cell} placeholder="문서에 나가는 비고" aria-label="비고" /></td>
                      <td><button type="button" className="btn-ghost !px-2" onClick={() => dropRow("rounds", g.id)} aria-label="줄 지우기"><i className="ri-close-line" /></button></td>
                    </tr>
                  ))}
                  {!d.rounds.length && <tr><td colSpan={6} className="py-4 text-center text-[var(--admin-text-muted)]">라운딩이 없습니다.</td></tr>}
                </tbody>
              </table>
            </div>
            <button type="button" className={xs} onClick={() => edit({ rounds: [...d.rounds, { id: rowId("rd"), course: "", date: "", teeOff: "", holes: 18, memo: "" }] })}><i className="ri-add-line" /> 라운딩 더하기</button>
          </Card>
          <Card title="일정표 (상세 일정)" desc="견적서의 상세 일정과 일정표에 함께 나갑니다 · 코스가 정해지면 대부분 같으므로 양식을 불러와 날짜 · 항공편만 확인합니다" actions={<DocLinks id={id} kinds={["itinerary"]} />}>
            <div className="flex flex-wrap items-end gap-2 rounded-xl bg-[var(--admin-surface-muted)] p-3">
              <F label="기존 일정 불러오기"><select value={pick.templateId} onChange={(e) => setPick({ ...pick, templateId: e.target.value })} className="w-72 max-w-full"><option value="">일정 양식 고르기</option>{templates.map((t) => <option key={t.id} value={t.id}>{t.region ? `${t.region} · ` : ""}{t.name} ({t.itinerary.days.length}일)</option>)}</select></F>
              <button type="button" className="admin-btn admin-btn--light" onClick={loadTemplate} disabled={!pick.templateId}><i className="ri-download-2-line" /> 불러오기</button>
              {pick.templateId && <button type="button" className="btn-ghost" onClick={removeTemplate}><i className="ri-delete-bin-line" /> 양식 지우기</button>}
              <span className="mx-2 hidden h-8 w-px bg-[var(--admin-border)] md:block" />
              <F label="지금 일정을 양식으로 저장"><input value={pick.tplName} onChange={(e) => setPick({ ...pick, tplName: e.target.value })} className="w-56" placeholder="가고시마 시내 2박 36홀" /></F>
              <F label="지역"><input value={pick.tplRegion} onChange={(e) => setPick({ ...pick, tplRegion: e.target.value })} className="w-28" placeholder="가고시마" /></F>
              <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={saveTemplate}><i className="ri-save-line" /> 양식으로 저장</button>
            </div>
            <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> {TOKEN_HELP} 박수가 다른 양식을 불러오면 가운데 날을 줄이거나 늘려 맞춥니다. 양식에는 고객 이름 · 연락처를 적지 마세요(다른 문의에서 그대로 불러옵니다).</p>
            <F label="머리 안내문"><input value={d.itinerary.head} onChange={(e) => edit({ itinerary: { ...d.itinerary, head: e.target.value } })} className="w-full" /></F>
            <div className="space-y-2">
              {d.itinerary.days.map((day, i) => (
                <div key={i} className="grid gap-2 rounded-xl border border-[var(--admin-border)] p-3 md:grid-cols-[92px_1fr_200px]">
                  <div><b className="block text-sm">{i + 1}일차</b><span className="text-xs text-[var(--admin-text-muted)]">{isIsoDay(d.departDate) ? dayShort(new Date(Date.parse(`${d.departDate}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10)) : "날짜 미정"}</span>{d.itinerary.days.length > 1 && <button type="button" className="btn-ghost mt-1 !px-1 text-xs" onClick={() => edit({ itinerary: { ...d.itinerary, days: d.itinerary.days.filter((_, k) => k !== i) } })}><i className="ri-close-line" /> 이 날 빼기</button>}</div>
                  <textarea rows={Math.max(3, day.lines.length + 1)} value={day.lines.join("\n")} onChange={(e) => editDay(i, { lines: e.target.value.split("\n") })} className="w-full text-[13px]" placeholder="한 줄에 하나씩 적습니다" aria-label={`${i + 1}일차 일정`} />
                  <div className="space-y-1.5 text-[13px]">
                    {(["breakfast", "lunch", "dinner"] as const).map((m) => <label key={m} className="flex items-center gap-2"><span className="w-8 shrink-0 font-bold text-[var(--admin-text-muted)]">{m === "breakfast" ? "조식" : m === "lunch" ? "중식" : "석식"}</span><input value={day[m]} onChange={(e) => editDay(i, { [m]: e.target.value })} className={cell} placeholder={m === "breakfast" ? "호텔식" : "불포함 · 클럽식(현지 지불)"} /></label>)}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={xs} onClick={() => edit({ itinerary: { ...d.itinerary, days: [...d.itinerary.days, { lines: [], breakfast: "", lunch: "", dinner: "" }] } })}><i className="ri-add-line" /> 하루 더하기</button>
              {isIsoDay(d.departDate) && isIsoDay(d.returnDate) && nightsOf(d) + 1 !== d.itinerary.days.length && <button type="button" className={xs} onClick={() => edit({ itinerary: { ...d.itinerary, days: fitDays(d.itinerary.days, nightsOf(d) + 1) } })}><i className="ri-scissors-cut-line" /> 여행 기간({nightsOf(d) + 1}일)에 맞추기 — 지금 {d.itinerary.days.length}일</button>}
            </div>
            <div className="space-y-2 border-t border-[var(--admin-border)] pt-3">
              {d.itinerary.notes.map((n, i) => (
                <div key={i} className="grid gap-2 md:grid-cols-[180px_1fr_auto]">
                  <input value={n.label} onChange={(e) => edit({ itinerary: { ...d.itinerary, notes: d.itinerary.notes.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)) } })} className="w-full" aria-label="안내 항목 이름" />
                  <textarea rows={2} value={n.text} onChange={(e) => edit({ itinerary: { ...d.itinerary, notes: d.itinerary.notes.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) } })} className="w-full text-[13px]" placeholder="비워 두면 문서에 나오지 않습니다" aria-label={`${n.label} 내용`} />
                  <button type="button" className="btn-ghost !px-2" onClick={() => edit({ itinerary: { ...d.itinerary, notes: d.itinerary.notes.filter((_, k) => k !== i) } })} aria-label="안내 항목 지우기"><i className="ri-close-line" /></button>
                </div>
              ))}
              <button type="button" className={xs} onClick={() => edit({ itinerary: { ...d.itinerary, notes: [...d.itinerary.notes, { label: "안내", text: "" }] } })}><i className="ri-add-line" /> 안내 항목 더하기</button>
            </div>
          </Card>
        </>
      )}

      {/* ── 결제 ── */}
      {tab === "pay" && (
        <>
          <Card title="결제 요청" desc="결제용 견적서의 금액 안에서 요청합니다 · 요청 금액의 합은 견적 총액을 넘을 수 없습니다">
            {flow.bookingId && <p className="rounded-xl bg-[var(--admin-success-soft)] px-3 py-2 text-sm text-[var(--admin-success)]"><i className="ri-checkbox-circle-line" /> 입금이 확인되어 예약 <b>{flow.bookingId}</b> 이 만들어졌습니다. 이 화면에서 금액 · 일정을 고치면 예약과 정산의 입금 내역이 함께 맞춰집니다. <Link href={`/mng/bookings/${encodeURIComponent(flow.bookingId)}`} className="font-bold underline">예약 · 정산 열기</Link></p>}
            {payBlock && sum.total > 0 && <p className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> {payBlock}</p>}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
              {([["견적 총액", sum.total, ""], ["요청한 금액", sum.requested, ""], ["결제 완료", sum.paid, "text-[var(--admin-success)]"], ["결제 대기", sum.waiting, sum.waiting > 0 ? "text-[var(--admin-warning)]" : ""], ["아직 요청하지 않은 금액", sum.remain, ""]] as const).map(([label, v, cls]) => <div key={label} className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2"><span className="block text-xs font-bold text-[var(--admin-text-muted)]">{label}</span><b className={`tabular-nums ${cls}`}>{won(v)}</b></div>)}
            </div>
            <div className="overflow-auto">
              <table className="admin-table min-w-[860px]">
                <thead><tr><th>구분</th><th>결제 수단</th><th className="text-right">요청 금액</th><th>기한</th><th>상태</th><th>요청</th><th>메모 · 링크</th><th></th></tr></thead>
                <tbody>
                  {flow.payments.map((p) => (
                    <tr key={p.id} className={p.status === "cancelled" ? "opacity-60" : ""}>
                      <td className="whitespace-nowrap font-bold">{PAY_KIND_LABEL[p.kind]}</td>
                      <td className="whitespace-nowrap">{PAY_METHOD_LABEL[p.method]}</td>
                      <td className="whitespace-nowrap text-right font-bold tabular-nums">{won(p.amount)}</td>
                      <td className="whitespace-nowrap">{p.dueDate ? dayShort(p.dueDate) : "-"}</td>
                      <td className="whitespace-nowrap"><span className={PAY_STATUS_CHIP[p.status]}>{PAY_STATUS_LABEL[p.status]}</span>{p.paidDate && <span className="mt-0.5 block text-xs text-[var(--admin-text-muted)]">입금 {dayShort(p.paidDate)} · {p.paidBy}</span>}</td>
                      <td className="whitespace-nowrap text-xs text-[var(--admin-text-muted)]">{p.requestedAt.slice(0, 10)}<span className="block">{p.requestedBy}</span></td>
                      <td className="max-w-56 text-[13px]">{p.memo}{p.link && <a href={p.link} target="_blank" rel="noopener noreferrer" className="block truncate font-bold text-[var(--admin-primary)]"><i className="ri-links-line" /> 결제 링크 열기</a>}</td>
                      <td className="whitespace-nowrap">
                        <span className="flex gap-1">
                          {p.status === "requested" && <><button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={() => setPayStatus(p, "paid")}><i className="ri-check-line" /> 입금 확인</button><button type="button" className={xs} disabled={busy} onClick={() => setPayStatus(p, "cancelled")}>요청 취소</button></>}
                          {p.status === "paid" && <button type="button" className={xs} disabled={busy} onClick={() => { if (window.confirm("입금 확인을 되돌릴까요?")) setPayStatus(p, "requested"); }}>확인 되돌리기</button>}
                          {p.status === "cancelled" && <button type="button" className={xs} disabled={busy} onClick={() => setPayStatus(p, "requested")}>다시 요청</button>}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!flow.payments.length && <tr><td colSpan={8} className="py-6 text-center text-[var(--admin-text-muted)]">아직 결제 요청이 없습니다.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="rounded-xl bg-[var(--admin-surface-muted)] p-3">
              {cur.priceLines.length > 1 && sum.remain > 0 && (
                <div className="mb-2 flex flex-wrap items-center gap-1.5 text-sm"><span className="admin-label">항목을 골라 요청</span>
                  {cur.priceLines.map((l) => <label key={l.id} className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] ${payPick.includes(l.id) ? "border-[var(--admin-primary)] bg-[var(--admin-primary-soft)] font-bold" : "border-[var(--admin-border)] bg-[var(--admin-surface)]"}`}><input type="checkbox" checked={payPick.includes(l.id)} onChange={() => togglePick(l.id)} />{[l.item, l.fareType].filter(Boolean).join(" · ") || "(이름 없음)"} <span className="tabular-nums text-[var(--admin-text-muted)]">{won(lineTotal(l))}</span></label>)}
                  <span className="text-xs text-[var(--admin-text-muted)]">고른 항목의 합계가 요청 금액에 들어갑니다. 고르지 않은 금액은 미수로 남아 ‘남은 금액 요청하기’로 다시 요청합니다.</span>
                </div>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <F label="구분"><select value={pay.kind} onChange={(e) => setPay({ ...pay, kind: e.target.value as FlowPayKind })}>{PAY_KINDS.map((k) => <option key={k} value={k}>{PAY_KIND_LABEL[k]}</option>)}</select></F>
                <F label="결제 수단"><select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as FlowPayMethod })}>{PAY_METHODS.map((k) => <option key={k} value={k}>{PAY_METHOD_LABEL[k]}</option>)}</select></F>
                <F label="요청 금액(원)"><input inputMode="numeric" value={pay.amount ? num(pay.amount).toLocaleString("ko-KR") : ""} onChange={(e) => setPay({ ...pay, amount: e.target.value })} className="w-36 text-right tabular-nums" placeholder={sum.remain ? `최대 ${sum.remain.toLocaleString("ko-KR")}` : ""} /></F>
                <F label="기한"><input type="date" value={pay.dueDate} onChange={(e) => setPay({ ...pay, dueDate: e.target.value })} /></F>
                {pay.method === "card" && <F label="결제 링크(붙여넣기)"><input value={pay.link} onChange={(e) => setPay({ ...pay, link: e.target.value })} className="w-64" placeholder="https://…" /></F>}
                <F label="메모"><input value={pay.memo} onChange={(e) => setPay({ ...pay, memo: e.target.value })} className="w-48" /></F>
                <button type="button" className="admin-btn admin-btn--primary" disabled={busy || sum.total <= 0 || !!payBlock} onClick={requestPay}><i className="ri-add-line" /> 결제 요청 기록</button>
                <button type="button" className="admin-btn admin-btn--light" disabled={busy || sum.remain <= 0 || !!payBlock} onClick={() => { setPayPick([]); setPay({ ...pay, kind: sum.requested > 0 ? "balance" : "full", amount: String(sum.remain), memo: sum.requested > 0 ? "미수금 재요청" : pay.memo }); }} title="아직 요청하지 않은 금액(미수)을 요청 금액에 채웁니다"><i className="ri-money-dollar-circle-line" /> 남은 금액 요청하기</button>
              </div>
              <p className="mt-2 text-xs text-[var(--admin-text-muted)]">{sum.total <= 0 ? "견적 탭에서 판매요금을 넣고 결제용 견적서를 발행하면 결제를 요청할 수 있습니다." : "잔금은 확정서를 보내는 시점에 ‘남은 금액 요청하기’로 요청합니다. 입금을 확인하면 예약이 자동으로 만들어집니다. 카드 결제 링크는 결제 시스템에서 만든 주소를 붙여 넣어 기록합니다(이 화면이 링크를 만들거나 결제를 받지는 않습니다). 입금을 확인하면 ‘입금 확인’을 누르세요."}</p>
            </div>
          </Card>
          {canLocal && (
            <Card title="현지 현금 수취 (공식 결제금액 + 알파)" tone="internal" desc="골프장 점심비처럼 현지에서 현금으로 받은 금액 · 관리자와 관리자가 열어 준 계정에만 보이고 문서 · 매출 · 정산에는 들어가지 않습니다" actions={<Link href="/mng/inquiries/local-cash" className={xs}><i className="ri-list-check-2" /> 전체 현황</Link>}>
              <p className="text-sm text-[var(--admin-text-muted)]">공식 결제금액 <b className="tabular-nums text-[var(--admin-text-strong)]">{won(sum.total)}</b>{(flow.localCash ?? []).length > 0 && <> + 현지 수취 <b className="tabular-nums text-[var(--admin-text-strong)]">{localCashSum(flow.localCash ?? []).map((x) => localMoney(x.currency, x.amount)).join(" + ")}</b></>}</p>
              {(flow.localCash ?? []).length > 0 && (
                <div className="overflow-auto">
                  <table className="admin-table min-w-[640px]">
                    <thead><tr><th>수취일</th><th>내역</th><th className="text-right">금액</th><th>메모</th><th>기록</th><th></th></tr></thead>
                    <tbody>{(flow.localCash ?? []).map((x) => <tr key={x.id}><td className="whitespace-nowrap tabular-nums">{dayShort(x.date)}</td><td>{x.item}</td><td className="whitespace-nowrap text-right font-bold tabular-nums">{localMoney(x.currency, x.amount)}</td><td className="text-[13px]">{x.memo}</td><td className="whitespace-nowrap text-xs text-[var(--admin-text-muted)]">{x.at.slice(0, 10)} {x.by}</td><td><button type="button" className="btn-ghost !px-2" disabled={busy} onClick={() => { if (window.confirm("이 수취 기록을 지울까요?")) act({ action: "local-remove", entryId: x.id }, "기록을 지웠습니다."); }} aria-label="기록 지우기"><i className="ri-close-line" /></button></td></tr>)}</tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-end gap-2">
                <F label="수취일"><input type="date" value={cash.date} onChange={(e) => setCash({ ...cash, date: e.target.value })} /></F>
                <F label="내역"><input value={cash.item} onChange={(e) => setCash({ ...cash, item: e.target.value })} className="w-48" placeholder="골프장 점심비" list="flow-cash-items" /></F>
                <F label="통화"><select value={cash.currency} onChange={(e) => setCash({ ...cash, currency: e.target.value as FlowLocalCash["currency"] })}>{LOCAL_CURRENCIES.map((c) => <option key={c} value={c}>{LOCAL_CURRENCY_LABEL[c]}</option>)}</select></F>
                <F label="금액"><input inputMode="numeric" value={cash.amount ? num(cash.amount).toLocaleString("ko-KR") : ""} onChange={(e) => setCash({ ...cash, amount: e.target.value })} className="w-32 text-right tabular-nums" placeholder="5,000" /></F>
                <F label="메모"><input value={cash.memo} onChange={(e) => setCash({ ...cash, memo: e.target.value })} className="w-56" /></F>
                <button type="button" className="admin-btn admin-btn--primary" disabled={busy} onClick={addCash}><i className="ri-add-line" /> 수취 기록</button>
                <datalist id="flow-cash-items"><option value="골프장 점심비" /><option value="카트비 추가" /><option value="캐디피" /><option value="현지 추가 라운드" /></datalist>
              </div>
            </Card>
          )}
        </>
      )}

      {/* ── 수배서 ── */}
      {tab === "arrange" && (
        <>
          <Card title="수배서 (예약서 · 컨펌 요청서)" tone="internal" desc="현지 수배용 내부 문서 · 결제(선금 또는 전액)가 확인된 건만 수배를 시작합니다" actions={<DocLinks id={id} kinds={["booking"]} />}>
            {!paidOk && <p className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-lock-2-line" /> {ARRANGE_START_MESSAGE} 그 전에는 ‘해당 없음’만 고를 수 있고, 수배서에는 ‘결제 확인 전’ 표시가 함께 인쇄됩니다.</p>}
            <div className="grid gap-3 md:grid-cols-3">
              {ARRANGE_KEYS.map((k) => (
                <F key={k} label={`${ARRANGE_ITEM_LABEL[k]} 수배`}>
                  <select value={d.arrange[k]} onChange={(e) => edit({ arrange: { ...d.arrange, [k]: e.target.value as FlowArrange } })} className={`w-full !rounded-full !border-0 font-bold ${FLOW_ARRANGE_CHIP[d.arrange[k]]}`}>{FLOW_ARRANGES.map((s) => <option key={s} value={s} disabled={!paidOk && (s === "requested" || s === "confirmed") && flow.arrange[k] !== s}>{FLOW_ARRANGE_LABEL[s]}{s === "na" ? (k === "air" ? " (손님 발권)" : "") : ""}</option>)}</select>
                </F>
              ))}
            </div>
            <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 해당 없음이 아닌 항목이 모두 ‘수배 확정’이면 ‘확정서로 변환하기’가 바로 됩니다. {arrangeDone(cur) ? "지금 수배 체크는 모두 끝났습니다." : ""}</p>
            <div className="grid gap-3 md:grid-cols-2">
              <F label="수배 메모 (내부)"><textarea rows={2} value={d.arrange.memo} onChange={(e) => edit({ arrange: { ...d.arrange, memo: e.target.value } })} className="w-full" /></F>
              <F label="참고사항(Remark)"><textarea rows={2} value={d.booking.remark} onChange={(e) => edit({ booking: { ...d.booking, remark: e.target.value } })} className="w-full" placeholder="항공 손님발권 등" /></F>
              <F label="보험(Insurance)"><input value={d.booking.insurance} onChange={(e) => edit({ booking: { ...d.booking, insurance: e.target.value } })} className="w-full" /></F>
              <F label="식사(Meal)"><input value={d.booking.meal} onChange={(e) => edit({ booking: { ...d.booking, meal: e.target.value } })} className="w-full" /></F>
              <F label="골프팩(Golf Pack)"><input value={d.booking.golfPack} onChange={(e) => edit({ booking: { ...d.booking, golfPack: e.target.value } })} className="w-full" placeholder="가고시마 0+18+18" /></F>
              <F label="옵션(Option)"><input value={d.booking.option} onChange={(e) => edit({ booking: { ...d.booking, option: e.target.value } })} className="w-full" /></F>
            </div>
          </Card>
          <Card title="예약 일행" desc="확정서의 예약일행 · 수배서의 Name list 에 나갑니다. 여권번호 · 만료일 · 여권 사본은 아래 ‘여권 정보’ 카드에 따로 넣습니다(생년월일은 저장하지 않습니다).">
            <div className="flex flex-wrap items-center gap-2">
              <input value={cq} onChange={(e) => setCq(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); findCustomers(); } }} placeholder="고객 목록에서 이름 · 연락처로 찾기" className="w-64" aria-label="고객 찾기" />
              <button type="button" className={xs} onClick={findCustomers} disabled={cq.trim().length < 2}><i className="ri-search-line" /> 고객 불러오기</button>
              <button type="button" className={xs} onClick={() => addTraveler()}><i className="ri-add-line" /> 빈 줄 더하기</button>
              {!d.travelers.length && d.bookerName && <button type="button" className={xs} onClick={() => edit({ travelers: [{ id: rowId("tv"), nameKo: d.bookerName, surname: "", given: "", gender: "", type: "ADT", phone: d.bookerPhone }] })}><i className="ri-user-add-line" /> 예약자를 일행에 넣기</button>}
            </div>
            {hits && <div className="flex flex-wrap gap-1.5">{hits.map((c) => <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-[var(--admin-surface-muted)] py-1 pl-3 pr-1 text-sm"><b>{c.name}</b><span className="text-[var(--admin-text-muted)]">{c.phone}</span><button type="button" className={xs} onClick={() => addTraveler(c)}>일행에 더하기</button><button type="button" className={xs} onClick={() => edit({ bookerName: c.name, bookerPhone: c.phone })}>예약자로</button></span>)}{!hits.length && <span className="text-sm text-[var(--admin-text-muted)]">찾은 고객이 없습니다.</span>}</div>}
            <div className="overflow-auto">
              <table className="admin-table min-w-[760px]">
                <thead><tr><th>NO</th><th>한글명</th><th>성(Surname)</th><th>이름(Given name)</th><th>성별</th><th>구분</th><th>연락처</th><th></th></tr></thead>
                <tbody>
                  {d.travelers.map((p, i) => (
                    <tr key={p.id}>
                      <td className="tabular-nums">{i + 1}</td>
                      <td><input value={p.nameKo} onChange={(e) => editRow("travelers", p.id, { nameKo: e.target.value })} className={cell} aria-label="한글명" /></td>
                      <td><input value={p.surname} onChange={(e) => editRow("travelers", p.id, { surname: e.target.value.toUpperCase() })} className={cell} aria-label="성" /></td>
                      <td><input value={p.given} onChange={(e) => editRow("travelers", p.id, { given: e.target.value.toUpperCase() })} className={cell} aria-label="이름" /></td>
                      <td><select value={p.gender} onChange={(e) => editRow("travelers", p.id, { gender: e.target.value as "" | "M" | "F" })} className={cell}><option value="">-</option><option value="M">남</option><option value="F">여</option></select></td>
                      <td><input value={p.type} onChange={(e) => editRow("travelers", p.id, { type: e.target.value.toUpperCase() })} className={`${cell} !w-20`} placeholder="ADT" aria-label="구분" /></td>
                      <td><input value={p.phone} onChange={(e) => editRow("travelers", p.id, { phone: e.target.value })} className={cell} aria-label="연락처" /></td>
                      <td><button type="button" className="btn-ghost !px-2" onClick={() => dropRow("travelers", p.id)} aria-label="줄 지우기"><i className="ri-close-line" /></button></td>
                    </tr>
                  ))}
                  {!d.travelers.length && <tr><td colSpan={8} className="py-4 text-center text-[var(--admin-text-muted)]">일행이 없습니다. 비워 두면 수배서에는 예약자만 나갑니다.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
          <PassportCard inquiryId={id} travelers={saved ? flow.travelers : []} unsaved={d.travelers.map((t) => t.id).join() !== (saved ? flow.travelers : []).map((t) => t.id).join()} baseDate={flow.returnDate || flow.departDate || today} today={today} initial={props.passports} onLogs={(logs) => setFlow((f) => ({ ...f, logs }))} />
        </>
      )}

      {/* ── 확정서 · 일정표 ── */}
      {tab === "confirm" && (
        <>
          <Card title="확정서 · 일정표" desc="두 문서는 함께 만들어집니다 · 고객에게 보내는 문서 · 잔금은 확정서를 보낼 때 요청합니다" actions={<DocLinks id={id} kinds={["pack", "confirm", "itinerary"]} />}>
            {issued ? (
              <>
                <p className="rounded-xl bg-[var(--admin-success-soft)] px-3 py-2 text-sm text-[var(--admin-success)]"><i className="ri-checkbox-circle-line" /> <b>{confirmVersion}판</b> · {flow.confirm.issuedAt?.slice(0, 10)} {flow.confirm.issuedBy} — 확정서 · 일정표를 발행했습니다{flow.confirm.forced ? " (조건이 남은 채 발행)" : ""}. 위의 ‘확정서 + 일정표 인쇄 · PDF’로 한 번에 받을 수 있습니다.</p>
                {confirmChanged && (
                  <div className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm">
                    <p className="font-bold text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 발행({confirmVersion}판) 뒤 확정서 · 일정표에 나가는 내용이 바뀌었습니다{dirty ? " (저장하지 않은 수정 포함)" : ""}</p>
                    <p className="mt-0.5 text-[var(--admin-text)]">문서에는 고친 내용이 바로 나갑니다. 고친 문서를 고객에게 다시 보낼 때 아래 ‘다시 발행’을 눌러 기록을 남기세요.</p>
                    {editsAfterIssue.length > 0 && <ul className="mt-1 list-disc pl-5 text-[13px] text-[var(--admin-text-muted)]">{editsAfterIssue.slice(-5).reverse().map((l, i) => <li key={i}><span className="tabular-nums">{stamp(l.at)}</span> {l.by} — {l.text}</li>)}{editsAfterIssue.length > 5 && <li>외 {editsAfterIssue.length - 5}건 — ‘이력’ 탭에서 모두 볼 수 있습니다.</li>}</ul>}
                  </div>
                )}
                <div className="flex flex-wrap items-end gap-2">
                  <F label="다시 발행하는 이유"><input value={reissueNote} onChange={(e) => setReissueNote(e.target.value)} maxLength={200} className="w-80 max-w-full" placeholder="예: 티업 시간 변경 · 일행 1명 추가" /></F>
                  <button type="button" className={`admin-btn ${confirmChanged ? "admin-btn--primary" : "admin-btn--light"}`} disabled={busy} onClick={reissueConfirm}><i className="ri-file-copy-2-line" /> 확정서 · 일정표 다시 발행 ({confirmVersion + 1}판)</button>
                  <span className="text-xs text-[var(--admin-text-muted)]">누르면 판이 오르고 발행 기록 · 이력에 남습니다(2판부터 문서 머리에 판이 찍힙니다). 문서를 보내 주지는 않습니다 — 인쇄 · PDF 나 엑셀로 받아 직접 보내세요.</span>
                </div>
              </>
            ) : (
              <div className="rounded-xl bg-[var(--admin-surface-muted)] p-3 text-sm">
                <p className="font-bold">{confirmLeft.length ? "확정서로 변환하기 전에 남은 일" : "수배 체크와 예약금 입금이 확인됐습니다. 확정서로 변환할 수 있습니다."}</p>
                {confirmLeft.length > 0 && <ul className="mt-1 list-disc pl-5 text-[var(--admin-text-muted)]">{confirmLeft.map((r) => <li key={r}>{r}</li>)}</ul>}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <button type="button" className="admin-btn admin-btn--primary" disabled={busy} onClick={() => moveTo("confirmed")}><i className="ri-file-transfer-line" /> 확정서로 변환하기</button>
                  <span className="text-xs text-[var(--admin-text-muted)]">누르면 ‘출발 확정’ 단계가 되고 확정서 · 일정표가 정식 문서로 나갑니다. 남은 일이 있으면 강제로 넘길지 묻습니다. 그 전에는 문서에 ‘미리 보기 · 미확정’이 찍힙니다.</span>
                </div>
              </div>
            )}
            {confirmHistory.length > 0 && (
              <div className="overflow-auto border-t border-[var(--admin-border)] pt-3">
                <p className="admin-label mb-1.5">발행 기록</p>
                <table className="admin-table min-w-[560px]">
                  <thead><tr><th>판</th><th>발행 일시</th><th>발행자</th><th>비고</th></tr></thead>
                  <tbody>
                    {[...confirmHistory].reverse().map((h) => (
                      <tr key={`${h.version}-${h.at}`} className={h.revokedAt ? "opacity-60" : ""}>
                        <td className="whitespace-nowrap font-bold tabular-nums">{h.version}판{issued && h.version === confirmVersion && <span className="admin-chip admin-chip--success ml-1.5 !min-h-5 !px-1.5 !text-[11px]">지금</span>}</td>
                        <td className="whitespace-nowrap tabular-nums">{stamp(h.at)}</td>
                        <td className="whitespace-nowrap">{h.by}</td>
                        <td className="text-[13px]">{[h.note, h.forced && "조건이 남은 채 발행", h.revokedAt && `${stamp(h.revokedAt)} 출발 확정을 되돌림`].filter(Boolean).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {/* ── 이력 ── */}
      {tab === "log" && (
        <Card title="진행 이력" desc="단계 변경 · 견적서 · 확정서 발행 · 수배 체크 · 결제 기록과 저장할 때 고친 내용이 이 문의 한 곳에 쌓입니다" actions={LOG_FILTERS.map(([k, label]) => <button key={k} type="button" onClick={() => setLogFilter(k)} aria-pressed={logFilter === k} className={`admin-btn admin-btn--xs ${logFilter === k ? "admin-btn--primary" : "admin-btn--light"}`}>{label}</button>)}>
          <ul className="divide-y divide-[var(--admin-border)] text-sm">
            {[...shownLogs].reverse().map((l, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2"><span className="w-36 shrink-0 tabular-nums text-[var(--admin-text-muted)]">{stamp(l.at)}</span><span className="w-20 shrink-0 font-bold">{l.by}</span><span className="min-w-0 flex-1"><span className={`admin-chip ${l.type === "edit" ? "admin-chip--gray" : ""} mr-1.5 !min-h-5 !px-1.5 !text-[11px]`}>{LOG_TYPE_LABEL[l.type] ?? "기록"}</span>{l.forced && <span className="admin-chip admin-chip--danger mr-1.5 !min-h-5 !px-1.5 !text-[11px]">강제</span>}{l.text}</span></li>)}
            {!shownLogs.length && <li className="py-6 text-center text-[var(--admin-text-muted)]">{flow.logs.length ? "이 조건에 맞는 이력이 없습니다." : "아직 이력이 없습니다."}</li>}
          </ul>
          <p className="text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> ‘수정’은 저장할 때 무엇이 바뀌었는지 남긴 기록입니다. 금액 · 날짜 · 항공편 · 호텔 · 골프장은 앞뒤 값을 적고, 고객 이름 · 연락처와 일정 문구 · 메모는 바뀐 사실만 적습니다. 내용 수정은 최근 200건, 그 밖의 기록은 최근 300건까지 보관합니다.</p>
        </Card>
      )}

      <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--admin-border)] bg-[var(--admin-surface)] px-4 py-2.5 shadow-lg">
        <button type="button" className="admin-btn admin-btn--primary" disabled={busy || !dirty} onClick={save}><i className="ri-save-line" /> {busy ? "처리 중…" : "저장"}</button>
        <span className="text-sm text-[var(--admin-text-muted)]">{dirty ? "저장하지 않은 수정이 있습니다. 발행 · 결제 요청 · 단계 넘기기를 누르면 먼저 저장합니다." : saved ? "모두 저장됨" : "아직 저장한 기록이 없습니다."}</span>
        {msg && <span className={`text-sm font-bold ${msg.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}`} role="status">{msg.text}</span>}
      </div>
    </>
  );
}
