"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { PayStatus, PayTiming, Settlement, SettlementCategory, SettlementLine, SettlementReceipt } from "@/types";
import { CATEGORIES, CATEGORY_LABEL, PAY_LABEL, PAY_STATUSES, RECEIPT_METHOD_LABEL, STAGE_CHIP, STAGE_LABEL, TIMING_LABEL, lineForeign, lineKrw, newLineId, paidEditMessage, paidLockMessage, paidRemoveMessage, stageOf, totalsOf, type SettlementStage } from "@/lib/settlements/calc";
import { krw } from "@/lib/format";
import { docHref, ledgerHref } from "@/lib/trips/labels";
import { lineKey, linkedEditMessage, linkedLockMessage, linkedRemoveMessage } from "@/lib/expenses/labels";
import { whoCan } from "@/lib/auth/roles";

/**
 * 정산 상세(예약 한 건): 요약 → 기본 정보 → 탭(정산 전체 · 판매·입금 · 구분별 지급 항목).
 * 정산중에는 전부 고칠 수 있고, 확정 뒤에는 입금·지급 정보만, 마감 뒤에는 볼 수만 있다.
 */
type Tab = "all" | "sale" | SettlementCategory;
const PAY_CHIP: Record<PayStatus, string> = { unpaid: "admin-chip admin-chip--gray", requested: "admin-chip admin-chip--warning", paid: "admin-chip admin-chip--success" };
const TIMINGS: PayTiming[] = ["deferred", "direct", "prepaid"];
const METHODS = ["bank", "card", "cash", "etc"] as const;
const fmt = (n: number, digits = 0) => n.toLocaleString("ko-KR", { maximumFractionDigits: digits });
const parse = (v: string) => { const n = Number(v.replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? n : 0; };

/** 금액 칸: 평소엔 천 단위 쉼표, 고칠 때는 숫자 그대로 */
function NumCell({ value, onChange, disabled, className = "", placeholder, digits = 0, label }: { value: number | undefined; onChange: (v: number | undefined) => void; disabled?: boolean; className?: string; placeholder?: string; digits?: number; label: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      inputMode="decimal" aria-label={label} disabled={disabled} placeholder={placeholder}
      className={`cell-input ${className} ${disabled ? "!border-transparent text-[var(--admin-text-muted)]" : ""}`}
      value={text ?? (value == null ? "" : fmt(value, digits))}
      onFocus={() => setText(value == null ? "" : String(value))}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { if (text != null) { const t = text.trim(); onChange(t === "" ? undefined : parse(t)); } setText(null); }}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
    />
  );
}
const TextCell = ({ value, onChange, disabled, className = "", placeholder, list, label }: { value: string; onChange: (v: string) => void; disabled?: boolean; className?: string; placeholder?: string; list?: string; label: string }) => (
  <input aria-label={label} list={list} disabled={disabled} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} className={`cell-input !text-left ${className} ${disabled ? "!border-transparent" : ""}`} />
);
/** 정산 줄의 구분 → 거래처 유형(미등록 거래처를 바로 등록할 때의 기본값) */
const PARTNER_KIND_OF: Record<SettlementCategory, string> = { air: "airline", hotel: "hotel", golf: "golf", vehicle: "vehicle", meal: "restaurant", insurance: "insurance", etc: "etc", income: "etc" };
const Tile = ({ label, value, sub, tone, big }: { label: string; value: string; sub?: string; tone?: "danger" | "success"; big?: boolean }) => (
  <div className={`min-w-0 px-4 ${big ? "py-3.5" : "py-2"}`}>
    <div className="truncate text-[11px] font-bold text-[var(--admin-text-muted)]">{label}</div>
    <div className={`truncate font-extrabold tabular-nums ${big ? "text-xl tracking-tight" : "text-sm"} ${tone === "danger" ? "text-[var(--admin-danger)]" : tone === "success" ? "text-[var(--admin-success)]" : "text-[var(--admin-text-strong)]"}`}>{value}</div>
    {sub && <div className={`truncate text-[11px] ${tone === "danger" && !big ? "" : "text-[var(--admin-text-soft)]"}`}>{sub}</div>}
  </div>
);
const Field = ({ label, children, wide, hint }: { label: string; children: React.ReactNode; wide?: boolean; hint?: string }) => (<label className={`block text-sm ${wide ? "md:col-span-2" : ""}`}><span className="admin-label mb-1 block">{label}{hint && <span className="admin-help ml-1.5">{hint}</span>}</span>{children}</label>);

/**
 * canStage: 이 계정의 역할로 확정·마감(취소 포함)과 확정된 정산 삭제를 할 수 있는지(서버도 같은 검사를 한다).
 * voucherOf: 줄(`정산 id:줄 id`) → 묶인 지출결의서 번호. 묶인 줄의 지급 상태·요청일·지급일은 결의서로만 바뀌므로 그 세 칸을 잠근다(서버도 저장할 때 그 값을 지킨다).
 * 묶인 줄은 지울 수 없고, 묶인 줄이 있는 정산도 지울 수 없다(서버가 같은 이유로 거절한다) → ‘이 줄 지우기’·‘정산 삭제’를 미리 잠근다.
 * 묶인 줄이 아직 지급완료가 아니면 내용(구분·거래처·내역·화폐·단가·수량·환율·원화합계)도 누구든 고칠 수 없다(결의서에 적힌 금액과 어긋난다) → 그 칸을 잠그고,
 *   인원·기준 환율을 바꿀 때 그 줄은 따라 바꾸지 않는다(비고·직후불은 그대로 고친다). 고치려면 결의서를 지운 뒤 고치고 다시 만든다.
 * suppliers: 지출거래처로 고를 수 있는 곳 = 부가정보 › 거래처에 등록된 거래중인 거래처. partnerActive: 등록된 거래처 이름 → 거래중인지.
 *   등록되지 않은 이름이 적힌 줄에는 ‘미등록’ 표시와 바로 등록하는 버튼이 붙는다(여행상품에서 온 이름 · 예전에 적은 이름도 있어 저장을 막지는 않는다).
 * canProfit: 총경비 · 수익 · 수익률과 구분별 경비 합계를 볼 수 있는지(`profit.view`). 없으면 그 요약을 보여 주지 않는다(줄 하나하나의 금액은 담당자도 적고 본다).
 * canPay: 이 계정의 역할로 줄을 지급완료로 바꾸거나 지급완료를 되돌릴 수 있는지(`line.pay`). 없으면 ‘지급완료’ 선택과 지급일자 칸, 저장된 값이 지급완료인 줄의 지급 칸을 잠근다(서버도 같은 검사를 한다).
 * 지급완료된 줄을 지우는 것도 지급완료를 되돌리는 일이라, canPay 가 없으면 그 줄의 ‘이 줄 지우기’와 그런 줄이 있는 정산의 ‘정산 삭제’도 잠근다.
 * 지급완료된 줄의 내용(구분·거래처·내역·화폐·단가·수량·환율·원화합계)도 canPay 가 없으면 잠그고, 인원·기준 환율을 바꿀 때 그 줄은 따라 바꾸지 않는다(비고·직후불은 그대로 고친다).
 */
export default function SettlementEditor({ initial, suppliers, partnerActive = {}, managers = [], today, booking, hasProduct, canStage, canPay, canProfit, voucherOf = {}, backHref = "/mng/settlements", embedded = false }: { initial: Settlement; suppliers: string[]; partnerActive?: Record<string, boolean>; managers?: string[]; today: string; booking: { id: string; cancelled: boolean; source?: string } | null; hasProduct: boolean; canStage: boolean; canPay: boolean; canProfit: boolean; voucherOf?: Record<string, string>; /** 정산을 지운 뒤 돌아갈 곳 */ backHref?: string; /** 예약 화면 안에 들어가 있는가(예약으로 가는 안내 링크를 뺀다) */ embedded?: boolean }) {
  const router = useRouter();
  const [s, setS] = useState<Settlement>(initial);
  const [base, setBase] = useState(() => JSON.stringify(initial));
  const [tab, setTab] = useState<Tab>("all");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [added, setAdded] = useState<string[]>([]); // 이 화면에서 방금 등록한 거래처

  const stage = stageOf(s) as SettlementStage;
  const open = stage === "open", closed = stage === "closed";
  const dirty = JSON.stringify(s) !== base;
  /** 이 정산의 줄이 묶인 지출결의서 번호(있으면 정산을 지울 수 없다) */
  const linkedCodes = [...new Set(s.lines.flatMap((l) => voucherOf[lineKey({ settlementId: s.id, lineId: l.id })] ?? []))];
  /** 저장된 값이 지급완료인 줄. 관리자가 아니면 이 줄의 지급 칸을 고칠 수 없다(되돌리기는 관리자) */
  const savedPaid = useMemo(() => new Set((JSON.parse(base) as Settlement).lines.filter((l) => l.payStatus === "paid").map((l) => l.id)), [base]);
  /** 정산을 지울 수 없는 이유: 지출결의서에 묶인 줄이 있거나, (관리자가 아닌데) 지급완료된 줄이 있다 */
  const removeNote = linkedCodes.length ? linkedRemoveMessage(linkedCodes, "settlement") : !canPay && savedPaid.size ? paidRemoveMessage("settlement") : "";
  const t = useMemo(() => totalsOf({ ...s, paidAmount: s.receipts.reduce((a, r) => a + r.amount, 0) }), [s]);
  const paidIn = s.receipts.reduce((a, r) => a + r.amount, 0);
  /** 지출거래처가 등록된 거래처인가: ok 거래중 · inactive 거래중지 · new 미등록 · "" 비어 있음 */
  const supplierState = (name: string) => { const n = name.trim(); return !n ? "" : added.includes(n) || partnerActive[n] === true ? "ok" : partnerActive[n] === false ? "inactive" : "new"; };
  /** 등록되지 않은 지출거래처(이름 → 그 이름을 처음 쓴 줄) */
  const unregistered = [...new Map(s.lines.filter((l) => supplierState(l.supplier) === "new").map((l) => [l.supplier.trim(), l] as const)).values()];
  /** 미등록 지출거래처를 부가정보 › 거래처에 등록한다(이름 · 유형 · 결제 화폐만. 연락처 · 계좌는 거래처 화면에서 채운다) */
  async function registerPartners(lines: SettlementLine[]) {
    setBusy(true); setMsg(null);
    const done: string[] = []; let fail = "";
    for (const l of lines) {
      const name = l.supplier.trim();
      const res = await fetch("/api/cms/partners", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, kind: PARTNER_KIND_OF[l.category], currency: l.currency }) });
      if (res.ok) done.push(name); else if (!fail) fail = (await res.json().catch(() => ({}))).error ?? res.statusText;
    }
    setBusy(false);
    if (done.length) setAdded((a) => [...a, ...done]);
    setMsg(fail ? { ok: false, text: `거래처 등록 실패: ${fail}${done.length ? ` (${done.length}곳은 등록)` : ""}` } : { ok: true, text: `거래처 ${done.length}곳을 등록했습니다. 연락처 · 지급 계좌는 부가정보 › 거래처에서 채우세요.` });
    if (done.length) router.refresh();
  }

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /* ---------- 저장·단계 ---------- */
  async function call(url: string, method: string, body?: unknown): Promise<Settlement | null> {
    setBusy(true); setMsg(null);
    const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: j.error === "validation_error" ? `입력값을 확인하세요: ${j.issues?.[0]?.path?.join(".") ?? ""} ${j.issues?.[0]?.message ?? ""}` : j.error ?? res.statusText }); return null; }
    return j as Settlement;
  }
  const accept = (j: Settlement, text: string) => { const { totals: _t, ...next } = j as Settlement & { totals?: unknown }; void _t; setS(next as Settlement); setBase(JSON.stringify(next)); setMsg({ ok: true, text }); router.refresh(); };
  /** 지금 단계에서 서버가 받는 칸만 보낸다 */
  const payload = (extra: Record<string, unknown> = {}) => {
    const lines = s.lines.map((l) => ({ ...l, supplier: l.supplier.trim(), item: l.item.trim() }));
    if (closed) return extra;
    if (!open) return { receipts: s.receipts, memo: s.memo ?? "", manager: s.manager ?? "", lines, ...extra };
    return { customerName: s.customerName, productName: s.productName, region: s.region, departDate: s.departDate, nights: s.nights, people: s.people, saleAmount: s.saleAmount, exchangeRate: s.exchangeRate, manager: s.manager ?? "", memo: s.memo ?? "", lines, receipts: s.receipts, ...extra };
  };
  async function save(extra: Record<string, unknown> = {}, text = "저장했습니다") {
    const j = await call(`/api/settlements/${s.id}`, "PATCH", payload(extra));
    if (j) accept(j, text);
    return !!j;
  }
  const confirmStage = () => { if (t.payLines === 0 && !confirm("지급 항목이 한 줄도 없습니다. 그래도 확정할까요?")) return; if (confirm("정산을 확정할까요?\n확정하면 지급 항목의 금액·거래처를 고칠 수 없고, 입금과 지급 처리만 할 수 있습니다.")) save({ confirmed: true }, "정산을 확정했습니다"); };
  const closeStage = () => { const warn = [t.receivable > 0 ? `미수금 ${krw(t.receivable)}원` : "", t.unpaid > 0 ? `미지급 ${krw(t.unpaid)}원` : ""].filter(Boolean).join(", "); if (confirm(`${warn ? `아직 ${warn}이 남아 있습니다.\n` : ""}정산을 마감할까요? 마감하면 아무것도 고칠 수 없습니다(마감취소로 되돌릴 수 있습니다).`)) save({ closed: true }, "정산을 마감했습니다"); };
  async function reload() {
    if (!confirm("여행상품에서 지급 항목을 다시 가져올까요?\n여행상품에서 온 줄은 지금 여행상품 값으로 바뀌고(지급 상태는 유지), 직접 넣은 줄은 그대로 둡니다.")) return;
    if (dirty && !(await save({}, "저장했습니다"))) return;
    const j = await call(`/api/settlements/${s.id}/reload-cost`, "POST");
    if (j) accept(j, "여행상품에서 다시 가져왔습니다");
  }
  async function remove() {
    if (!confirm(`정산 ${s.code} 을 지울까요? 지급 항목과 입금 내역이 함께 지워지고 되돌릴 수 없습니다.`)) return;
    const j = await call(`/api/settlements/${s.id}`, "DELETE");
    if (j) { setBase(JSON.stringify(s)); router.push(backHref); router.refresh(); }
  }

  /* ---------- 편집 ---------- */
  const head = <K extends keyof Settlement>(k: K, v: Settlement[K]) => setS((x) => ({ ...x, [k]: v }));
  /** 관리자가 아닌 계정에게 지급 칸과 내용이 잠기는 줄(저장된 값이 지급완료) */
  const paidLockedLine = (l: SettlementLine) => !canPay && savedPaid.has(l.id);
  /** 결의서에 묶였고 저장된 값이 아직 지급완료가 아닌 줄의 결의번호. 이런 줄의 내용은 누구도 고칠 수 없다(결의서를 지운 뒤 고친다) */
  const linkLockCode = (l: SettlementLine) => (savedPaid.has(l.id) ? undefined : voucherOf[lineKey({ settlementId: s.id, lineId: l.id })]);
  /** 내용 칸이 잠긴 줄: 결의서에 묶인(아직 지급완료가 아닌) 줄, (관리자가 아닌데) 지급완료된 줄. 인원·기준 환율을 바꿔도 이 줄은 따라 바꾸지 않는다(안 그러면 저장이 거절된다) */
  const bodyLocked = (l: SettlementLine) => !!linkLockCode(l) || paidLockedLine(l);
  /** 내용이 잠긴 묶인 줄의 결의번호(안내 문구용) */
  const linkLockCodes = [...new Set(s.lines.flatMap((l) => linkLockCode(l) ?? []))];
  /** 인원을 바꾸면 수량이 예전 인원과 같던 줄도 따라 바뀐다 */
  const setPeople = (n: number) => setS((x) => ({ ...x, people: n, lines: x.lines.map((l) => (l.qty === x.people && !bodyLocked(l) ? { ...l, qty: n } : l)) }));
  /** 기준 환율을 바꾸면 예전 기준 환율을 쓰던 엔화 줄도 따라 바뀐다 */
  const setRate = (r: number) => setS((x) => ({ ...x, exchangeRate: r, lines: x.lines.map((l) => (l.currency === "JPY" && l.exchangeRate === x.exchangeRate && !bodyLocked(l) ? { ...l, exchangeRate: r } : l)) }));
  const setLine = (id: string, patch: Partial<SettlementLine>) => setS((x) => ({ ...x, lines: x.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
  const setPay = (l: SettlementLine, payStatus: PayStatus) => setLine(l.id, payStatus === "unpaid" ? { payStatus, payRequestDate: undefined, payDate: undefined } : payStatus === "requested" ? { payStatus, payRequestDate: l.payRequestDate || today, payDate: undefined } : { payStatus, payDate: l.payDate || today });
  const addLine = (category: SettlementCategory) => { const jpy = category === "hotel" || category === "golf"; setS((x) => ({ ...x, lines: [...x.lines, { id: newLineId(), category, supplier: "", item: "", currency: jpy ? "JPY" : "KRW", unitAmount: 0, qty: category === "income" ? 1 : x.people, exchangeRate: jpy ? x.exchangeRate : 1, timing: "deferred", payStatus: "unpaid", source: "manual" }] })); };
  const delLine = (id: string) => setS((x) => ({ ...x, lines: x.lines.filter((l) => l.id !== id) }));
  const setReceipt = (id: string, patch: Partial<SettlementReceipt>) => setS((x) => ({ ...x, receipts: x.receipts.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  const addReceipt = () => setS((x) => ({ ...x, receipts: [...x.receipts, { id: newLineId().replace("ln_", "rc_"), date: today, amount: Math.max(0, x.saleAmount - x.receipts.reduce((a, r) => a + r.amount, 0)), method: "bank" }] }));

  const tabs: { key: Tab; label: string; count?: number; amount?: number }[] = [
    { key: "all", label: "정산", count: s.lines.length },
    { key: "sale", label: "판매 · 입금", count: s.receipts.length },
    ...CATEGORIES.map((c) => ({ key: c as Tab, label: CATEGORY_LABEL[c], count: s.lines.filter((l) => l.category === c).length, amount: t.byCategory[c] })),
  ];
  const visible = tab === "all" || tab === "sale" ? s.lines : s.lines.filter((l) => l.category === tab);

  const lineRow = (l: SettlementLine) => {
    const income = l.category === "income", jpy = l.currency === "JPY";
    const vcode = voucherOf[lineKey({ settlementId: s.id, lineId: l.id })], paidLocked = paidLockedLine(l), linkCode = linkLockCode(l), payLocked = closed || !!vcode || paidLocked;
    const payNote = vcode ? linkedLockMessage([vcode]) : paidLocked ? paidLockMessage() : undefined;
    /** 이 줄을 지울 수 없는 이유: 결의서에 묶인 줄, (관리자가 아닌데) 저장된 값이 지급완료인 줄 */
    const delNote = vcode ? linkedRemoveMessage([vcode]) : paidLocked ? paidRemoveMessage() : undefined;
    /** 이 줄의 내용 칸을 고칠 수 있는가: 정산중이고, 결의서에 묶인(아직 지급완료가 아닌) 줄도 (관리자가 아닌데) 지급완료된 줄도 아닐 때 */
    const bodyOpen = open && !linkCode && !paidLocked, bodyNote = !open ? undefined : linkCode ? linkedEditMessage([linkCode]) : paidLocked ? paidEditMessage() : undefined;
    return (
      <tr key={l.id} className={l.payStatus === "paid" && !income ? "bg-[color-mix(in_srgb,var(--admin-success-soft)_35%,transparent)]" : ""}>
        <td className="td !text-left" title={bodyNote}>
          {bodyOpen ? <select aria-label="구분" value={l.category} onChange={(e) => setLine(l.id, { category: e.target.value as SettlementCategory })} className="!h-7 !rounded-lg !px-1.5 !text-xs">{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select> : <span className="text-xs font-bold">{CATEGORY_LABEL[l.category]}</span>}
          {l.source === "cost" && <i className="ri-links-line ml-1 text-[var(--admin-text-soft)]" title="여행상품에서 가져온 줄" />}
        </td>
        <td className="td !text-left">{income ? <span className="text-[var(--admin-text-soft)]">-</span> : <select aria-label="직후불" disabled={closed} value={l.timing} onChange={(e) => setLine(l.id, { timing: e.target.value as PayTiming })} className="!h-7 !rounded-lg !px-1.5 !text-xs">{TIMINGS.map((x) => <option key={x} value={x}>{TIMING_LABEL[x]}</option>)}</select>}</td>
        <td className="td !text-left" title={bodyNote}>
          <TextCell label="지출거래처" list="stl-suppliers" disabled={!bodyOpen} value={l.supplier} onChange={(v) => setLine(l.id, { supplier: v })} className="!w-52" placeholder={income ? "거래처" : "등록된 거래처에서 고르기"} />
          {supplierState(l.supplier) === "new" && <button type="button" className="mt-0.5 block text-[11px] font-bold text-[var(--admin-warning)] hover:underline disabled:opacity-60" disabled={busy} onClick={() => registerPartners([l])} title="부가정보 › 거래처에 없는 이름입니다. 누르면 이 이름으로 거래처를 등록합니다(연락처 · 지급 계좌는 거래처 화면에서 채웁니다). 등록된 거래처여야 지급 계좌와 거래처별 지급 현황이 이어집니다."><i className="ri-error-warning-line" /> 미등록 거래처 · 등록</button>}
          {supplierState(l.supplier) === "inactive" && <span className="mt-0.5 block text-[11px] font-bold text-[var(--admin-text-soft)]" title="부가정보 › 거래처에서 거래중지로 둔 곳입니다."><i className="ri-forbid-line" /> 거래중지 거래처</span>}
        </td>
        <td className="td !text-left" title={bodyNote}><TextCell label="지출항목" disabled={!bodyOpen} value={l.item} onChange={(v) => setLine(l.id, { item: v })} className="!w-64" placeholder="내역" /></td>
        <td className="td !text-center" title={bodyNote}>{bodyOpen ? <select aria-label="화폐" value={l.currency} onChange={(e) => { const c = e.target.value as "KRW" | "JPY"; setLine(l.id, { currency: c, exchangeRate: c === "JPY" ? s.exchangeRate : 1 }); }} className="!h-7 !rounded-lg !px-1.5 !text-xs"><option value="KRW">KRW</option><option value="JPY">JPY</option></select> : l.currency}</td>
        <td className="td" title={bodyNote}><NumCell label="단가" disabled={!bodyOpen} value={l.unitAmount} onChange={(v) => setLine(l.id, { unitAmount: v ?? 0 })} className="!w-24" /></td>
        <td className="td" title={bodyNote}><NumCell label="인원(수량)" disabled={!bodyOpen} value={l.qty} onChange={(v) => setLine(l.id, { qty: Math.max(0, v ?? 0) })} className="!w-14" digits={2} /></td>
        <td className="td" title={bodyNote}>{jpy ? <NumCell label="환율" disabled={!bodyOpen} value={l.exchangeRate} onChange={(v) => setLine(l.id, { exchangeRate: v && v > 0 ? v : s.exchangeRate })} className="!w-14" digits={4} /> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
        <td className="td">{jpy ? `¥${fmt(lineForeign(l))}` : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
        <td className="td" title={bodyNote}>
          <NumCell label="원화합계" disabled={!bodyOpen} value={l.amountKrw} placeholder={fmt(lineKrw({ ...l, amountKrw: undefined }))} onChange={(v) => setLine(l.id, { amountKrw: v })} className={`!w-28 !font-bold ${l.amountKrw != null ? "bg-orange-50 text-orange-900" : "placeholder:text-[var(--admin-text-strong)] placeholder:opacity-100"}`} />
        </td>
        <td className="td !text-left">{income ? <span className="text-[var(--admin-text-soft)]">-</span> : <><select aria-label="지급상태" disabled={payLocked} title={payNote} value={l.payStatus} onChange={(e) => setPay(l, e.target.value as PayStatus)} className={`!h-7 !rounded-full !border-0 !py-0 !pl-2.5 !pr-6 !text-xs font-bold ${PAY_CHIP[l.payStatus]}`}>{PAY_STATUSES.map((p) => <option key={p} value={p} disabled={!canPay && p === "paid" && l.payStatus !== "paid"}>{PAY_LABEL[p]}</option>)}</select>{vcode && <Link href="/mng/expenses" className="mt-0.5 block whitespace-nowrap text-[11px] text-[var(--admin-primary)] hover:underline" title={linkedLockMessage([vcode])}><i className="ri-lock-line" /> {vcode}</Link>}</>}</td>
        <td className="td !text-left">{income ? null : <input type="date" aria-label="지급요청일" disabled={payLocked} title={payNote} value={l.payRequestDate ?? ""} onChange={(e) => setLine(l.id, { payRequestDate: e.target.value || undefined })} className="cell-input !w-[7.5rem] !text-left" />}</td>
        <td className="td !text-left">{income ? null : <input type="date" aria-label="지급일자" disabled={payLocked || !canPay} title={payNote ?? (canPay ? undefined : whoCan("line.pay"))} value={l.payDate ?? ""} onChange={(e) => setLine(l.id, e.target.value ? { payDate: e.target.value, payStatus: "paid" } : { payDate: undefined })} className="cell-input !w-[7.5rem] !text-left" />}</td>
        <td className="td !text-left"><TextCell label="비고" disabled={closed} value={l.memo ?? ""} onChange={(v) => setLine(l.id, { memo: v || undefined })} className="!w-48" /></td>
        <td className="td" title={open ? delNote : undefined}>{open && (delNote
          ? <button type="button" disabled className="cursor-not-allowed text-[var(--admin-text-soft)] opacity-60" aria-label={`이 줄 지우기 — ${delNote}`}><i className="ri-lock-line" /></button>
          : <button type="button" className="text-[var(--admin-text-soft)] hover:text-[var(--admin-danger)]" title="이 줄 지우기" aria-label="이 줄 지우기" onClick={() => delLine(l.id)}><i className="ri-delete-bin-line" /></button>)}</td>
      </tr>
    );
  };
  const subtotal = (label: string, lines: SettlementLine[], cat?: SettlementCategory) => (
    <tr key={`sub-${label}`} className="bg-[var(--admin-surface-muted)]">
      <td className="td !text-left font-bold" colSpan={8}>{canProfit ? label : label.replace(" 소계", "")} <span className="font-normal text-[var(--admin-text-soft)]">{lines.length}줄</span>{open && cat && <button type="button" className="ml-2 text-xs font-bold text-[var(--admin-primary)]" onClick={() => addLine(cat)}><i className="ri-add-line" /> 줄 추가</button>}</td>
      <td className="td font-bold">{canProfit && lines.some((l) => l.currency === "JPY") ? `¥${fmt(lines.reduce((a, l) => a + lineForeign(l), 0))}` : ""}</td>
      <td className="td font-bold">{canProfit ? fmt(lines.reduce((a, l) => a + lineKrw(l), 0)) : ""}</td>
      <td className="td" colSpan={5} />
    </tr>
  );

  return (
    <>
      <datalist id="stl-suppliers">{suppliers.map((x) => <option key={x} value={x} />)}</datalist>
      <datalist id="stl-managers">{managers.map((x) => <option key={x} value={x} />)}</datalist>
      <div className="flex flex-wrap items-center gap-2">
        <span className={STAGE_CHIP[stage]}>{STAGE_LABEL[stage]}</span>
        {!closed && <button type="button" className="admin-btn admin-btn--primary" disabled={busy || !dirty} onClick={() => save()}><i className="ri-save-line" /> {busy ? "처리 중…" : dirty ? "저장" : "저장됨"}</button>}
        {open && hasProduct && <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={reload} title="여행상품의 그 출발일 원가로 지급 항목을 다시 만든다"><i className="ri-refresh-line" /> 원가 가져오기</button>}
        {canStage && open && <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={confirmStage}><i className="ri-check-double-line" /> 정산확정</button>}
        {canStage && stage === "confirmed" && <><button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={() => confirm("확정을 취소하고 다시 고칠 수 있게 할까요?") && save({ confirmed: false }, "확정을 취소했습니다")}>확정취소</button><button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={closeStage}><i className="ri-lock-line" /> 정산마감</button></>}
        {canStage && closed && <button type="button" className="admin-btn admin-btn--light" disabled={busy} onClick={() => confirm("마감을 취소할까요? 정산확정 단계로 돌아갑니다.") && save({ closed: false }, "마감을 취소했습니다")}><i className="ri-lock-unlock-line" /> 마감취소</button>}
        <a href={`/api/settlements/${s.id}/export`} download className="admin-btn admin-btn--light" title={dirty ? "저장한 내용 기준으로 만들어집니다" : undefined}><i className="ri-file-excel-2-line" /> 정산서</a>
        {/* 문의에서 만든 예약의 확정서 · 일정표는 문의 진행의 문서(판 번호가 붙는다)라 화면 맨 위의 진행 띠가 연다 — 여기 단추는 그 밖의 예약에만 둔다 */}
        {booking?.source !== "inquiry" && <><Link href={docHref(s.id)} target="_blank" className="admin-btn admin-btn--light" title="고객에게 보낼 예약 확정서를 새 탭에서 엽니다(인쇄 · PDF). 저장한 내용 기준"><i className="ri-file-list-3-line" /> 확정서</Link>
        <Link href={docHref(s.id, "itinerary")} target="_blank" className="admin-btn admin-btn--light" title="고객에게 보낼 여행 일정표를 새 탭에서 엽니다(인쇄 · PDF)"><i className="ri-route-line" /> 일정표</Link></>}
        {msg && <span className={`text-sm ${msg.ok ? "text-[var(--admin-success)]" : "text-red-600"}`}>{msg.text}</span>}
        {dirty && !msg && <span className="text-sm text-[var(--admin-warning)]">저장하지 않은 변경이 있습니다</span>}
        {!canStage && <span className="text-xs text-[var(--admin-text-soft)]" title={whoCan("settlement.stage")}><i className="ri-lock-line" /> 확정·마감은 관리자나 관리자가 열어 준 계정이 합니다</span>}
        {!canPay && !closed && <span className="text-xs text-[var(--admin-text-soft)]" title={whoCan("line.pay")}><i className="ri-lock-line" /> 지급완료 처리와 되돌리기, 지급완료된 줄의 수정·삭제는 관리자나 관리자가 열어 준 계정이 합니다</span>}
        {open && linkLockCodes.length > 0 && <span className="text-xs text-[var(--admin-text-soft)]" title={linkedEditMessage(linkLockCodes)}><i className="ri-lock-line" /> 결의서에 올린 줄의 금액·거래처는 결의서를 지운 뒤 고칩니다</span>}
        {!closed && (open || canStage) && <span className="ml-auto" title={removeNote || undefined}><button type="button" className="btn-ghost" disabled={busy || !!removeNote} onClick={remove}><i className={removeNote ? "ri-lock-line" : "ri-delete-bin-line"} /> 정산 삭제</button></span>}
      </div>
      {booking && (!embedded || booking.cancelled || booking.source === "inquiry") && <p className={`rounded-xl px-3 py-2 text-sm ${booking.cancelled ? "bg-[var(--admin-danger-soft)] text-[var(--admin-danger)]" : "bg-[var(--admin-surface-muted)] text-[var(--admin-text-muted)]"}`}><i className={booking.cancelled ? "ri-error-warning-line" : booking.source === "inquiry" ? "ri-chat-check-line" : "ri-global-line"} /> {booking.source === "inquiry" ? "문의 진행에서 만든 예약" : booking.source === "sgl-web" ? "고객 사이트 예약" : "예약"} {embedded ? <b>{booking.id}</b> : <Link href={ledgerHref(booking.id)} className="font-bold underline">{booking.id}</Link>} {booking.cancelled ? "이 취소되었습니다. 환불·취소 수수료를 반영한 뒤 정산을 정리하세요." : booking.source === "inquiry" ? "의 정산입니다. 문의 진행에서 확인한 입금이 입금 내역에 자동으로 들어옵니다 — 같은 입금을 은행 입금에서 다시 연결하면 두 번 잡히니 연결하지 마세요." : booking.source === "sgl-web" ? "에서 만들어진 정산입니다. 예약의 결제 금액은 입금 내역에 자동으로 맞춰집니다." : "의 정산입니다. 예약의 결제 금액은 입금 내역에 자동으로 맞춰집니다."}</p>}

      <section className="admin-card overflow-hidden">
        <div className={`grid grid-cols-2 divide-x divide-[var(--admin-border-soft)] md:grid-cols-3 ${canProfit ? "xl:grid-cols-6" : ""}`}>
          <Tile big label="판매금액" value={krw(s.saleAmount)} sub={`${s.people}명 · 1인 ${s.people ? krw(s.saleAmount / s.people) : "-"}`} />
          <Tile big label="입금" value={krw(paidIn)} sub={t.receivable > 0 ? `미수 ${krw(t.receivable)}` : t.receivable < 0 ? `초과 ${krw(-t.receivable)}` : s.saleAmount ? "완납" : undefined} tone={t.receivable > 0 ? "danger" : undefined} />
          {canProfit && <Tile big label="총경비" value={krw(t.cost)} sub={s.people ? `1인 ${krw(t.cost / s.people)}` : undefined} />}
          <Tile big label="지급" value={`${t.paidLines}/${t.payLines}줄`} sub={t.unpaid > 0 ? `미지급 ${krw(t.unpaid)}${t.unpaidJpy ? ` (¥${krw(t.unpaidJpy)})` : ""}` : t.payLines ? "모두 지급" : undefined} />
          {canProfit && <><Tile big label="수익" value={krw(t.profit)} sub={t.perPerson != null ? `1인 ${krw(t.perPerson)}` : undefined} tone={t.profit < 0 ? "danger" : "success"} />
          <Tile big label="수익률" value={t.profitRate == null ? "-" : `${(t.profitRate * 100).toFixed(1)}%`} sub={`${s.nights}박${s.nights + 1}일 · 환율 ${s.exchangeRate}`} tone={t.profit < 0 ? "danger" : undefined} /></>}
        </div>
        {canProfit ? <div className="grid grid-cols-4 divide-x divide-[var(--admin-border-soft)] border-t border-[var(--admin-border-soft)] bg-[var(--admin-surface-muted)] xl:grid-cols-8">
          {CATEGORIES.map((c) => <Tile key={c} label={CATEGORY_LABEL[c]} value={krw(t.byCategory[c])} />)}
        </div> : <p className="border-t border-[var(--admin-border-soft)] bg-[var(--admin-surface-muted)] px-3.5 py-2 text-xs text-[var(--admin-text-soft)]" title={whoCan("profit.view")}><i className="ri-lock-line" /> 총경비 · 수익은 관리자가 봅니다</p>}
      </section>

      <section className="admin-card">
        <div className="admin-card__head"><h2>기본 정보</h2><span className="admin-card__desc">{open ? "인원을 바꾸면 수량이 인원과 같던 줄도 함께 바뀝니다" : closed ? "마감된 정산입니다" : "확정된 정산 — 담당자·메모와 입금·지급 정보만 고칠 수 있습니다"}</span></div>
        <div className="admin-card__body grid gap-3 md:grid-cols-4">
          <Field label="상품" wide>{s.productId ? <div className="flex h-[38px] items-center gap-2"><Link href={`/mng/products/${encodeURIComponent(s.productId)}`} className="truncate font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]" title="여행상품 열기">{s.productName}</Link>{!hasProduct && <span className="admin-chip admin-chip--warning">여행상품 삭제됨</span>}</div> : <input disabled={!open} value={s.productName} onChange={(e) => head("productName", e.target.value)} className="w-full" />}</Field>
          <Field label="지역"><input disabled={!open || !!s.productId} value={s.region} onChange={(e) => head("region", e.target.value)} className="w-full" /></Field>
          <Field label="예약자"><input disabled={!open} value={s.customerName} onChange={(e) => head("customerName", e.target.value)} className="w-full" /></Field>
          <Field label="출발일" hint={`도착 ${s.returnDate.slice(5)}`}><input type="date" disabled={!open} value={s.departDate} onChange={(e) => e.target.value && head("departDate", e.target.value)} className="w-full" /></Field>
          <Field label="박수"><input type="number" min={0} max={60} disabled={!open || !!s.productId} value={s.nights} onChange={(e) => head("nights", Math.max(0, Math.round(Number(e.target.value) || 0)))} className="w-full" /></Field>
          <Field label="인원"><input type="number" min={1} max={999} disabled={!open} value={s.people} onChange={(e) => setPeople(Math.max(1, Math.round(Number(e.target.value) || 1)))} className="w-full" /></Field>
          <Field label="기준 환율" hint="엔 → 원"><input type="number" step="0.01" min={0.01} disabled={!open} value={s.exchangeRate} onChange={(e) => Number(e.target.value) > 0 && setRate(Number(e.target.value))} className="w-full" /></Field>
          <Field label="담당자"><input list="stl-managers" disabled={closed} value={s.manager ?? ""} onChange={(e) => head("manager", e.target.value || undefined)} className="w-full" /></Field>
          <Field label="메모" wide><input disabled={closed} value={s.memo ?? ""} onChange={(e) => head("memo", e.target.value || undefined)} className="w-full" placeholder="특이 사항, 변경 이력 등" /></Field>
          {open && s.productId && s.departDate !== initial.departDate && <p className="text-sm text-[var(--admin-warning)] md:col-span-4"><i className="ri-error-warning-line" /> 출발일을 바꿨습니다. 저장한 뒤 ‘원가 가져오기’를 눌러야 그 날짜의 요금으로 다시 계산됩니다.</p>}
        </div>
      </section>

      <section className="admin-card">
        <div className="flex flex-wrap gap-1 border-b border-[var(--admin-border)] p-2" role="tablist" aria-label="정산 항목">
          {tabs.map((x) => (
            <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)} className={`rounded-lg px-3 py-1.5 text-[13px] font-bold ${tab === x.key ? "bg-[var(--admin-primary)] text-white" : "text-[var(--admin-text-muted)] hover:bg-[var(--admin-surface-muted)]"}`}>
              {x.label}{x.count ? <span className={`ml-1 text-[11px] font-semibold ${tab === x.key ? "opacity-80" : "text-[var(--admin-text-soft)]"}`}>{x.count}</span> : null}
            </button>
          ))}
        </div>

        {tab === "sale" ? (
          <div className="admin-card__body space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
              <Field label="판매금액(총액)" hint="원"><NumCell label="판매금액" disabled={!open} value={s.saleAmount} onChange={(v) => head("saleAmount", Math.max(0, v ?? 0))} className="!h-[38px] !w-full !rounded-[10px] !border-[var(--admin-border)] !bg-[var(--admin-input-bg)] !px-3 !text-[13px]" /></Field>
              <Field label="1인 판매가"><div className="flex h-[38px] items-center tabular-nums">{s.people ? `${krw(s.saleAmount / s.people)}원` : "-"}</div></Field>
              <Field label="입금 합계"><div className="flex h-[38px] items-center font-bold tabular-nums text-[var(--admin-text-strong)]">{krw(paidIn)}원</div></Field>
              <Field label="미수금"><div className={`flex h-[38px] items-center font-bold tabular-nums ${t.receivable > 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-success)]"}`}>{t.receivable > 0 ? `${krw(t.receivable)}원` : t.receivable < 0 ? `초과 입금 ${krw(-t.receivable)}원` : "완납"}</div></Field>
            </div>
            <div className="overflow-x-auto rounded-xl border border-[var(--admin-border-soft)]">
              <table className="w-full">
                <thead><tr><th className="th">입금일</th><th className="th">입금액</th><th className="th">방법</th><th className="th">비고</th><th className="th w-10" /></tr></thead>
                <tbody>
                  {s.receipts.map((r) => (
                    <tr key={r.id}>
                      <td className="td !text-left"><input type="date" aria-label="입금일" disabled={closed} value={r.date} onChange={(e) => e.target.value && setReceipt(r.id, { date: e.target.value })} className="cell-input !w-[7.5rem] !text-left" /></td>
                      <td className="td"><NumCell label="입금액" disabled={closed} value={r.amount} onChange={(v) => setReceipt(r.id, { amount: v ?? 0 })} className="!w-32 !font-bold" /></td>
                      <td className="td !text-left"><select aria-label="입금 방법" disabled={closed} value={r.method ?? ""} onChange={(e) => setReceipt(r.id, { method: (e.target.value || undefined) as SettlementReceipt["method"] })} className="!h-7 !rounded-lg !px-1.5 !text-xs"><option value="">-</option>{METHODS.map((m) => <option key={m} value={m}>{RECEIPT_METHOD_LABEL[m]}</option>)}</select></td>
                      <td className="td !text-left"><TextCell label="입금 비고" disabled={closed} value={r.memo ?? ""} onChange={(v) => setReceipt(r.id, { memo: v || undefined })} className="!w-72" placeholder="계약금 · 잔금 · 입금자명" /></td>
                      <td className="td">{!closed && <button type="button" className="text-[var(--admin-text-soft)] hover:text-[var(--admin-danger)]" title="이 입금 지우기" aria-label="이 입금 지우기" onClick={() => setS((x) => ({ ...x, receipts: x.receipts.filter((q) => q.id !== r.id) }))}><i className="ri-delete-bin-line" /></button>}</td>
                    </tr>
                  ))}
                  {!s.receipts.length && <tr><td colSpan={5} className="td !py-6 !text-center text-[var(--admin-text-soft)]">아직 받은 금액이 없습니다.</td></tr>}
                </tbody>
              </table>
            </div>
            {!closed && <button type="button" className="admin-btn admin-btn--light" onClick={addReceipt}><i className="ri-add-line" /> 입금 추가</button>}
          </div>
        ) : (
          <>
            {unregistered.length > 0 && (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[var(--admin-border-soft)] bg-[var(--admin-warning-soft)] px-3.5 py-2 text-sm text-[var(--admin-warning)]">
                <i className="ri-error-warning-line" /> 부가정보 › 거래처에 없는 지출거래처 {unregistered.length}곳: <span className="font-semibold">{unregistered.slice(0, 5).map((l) => l.supplier.trim()).join(", ")}{unregistered.length > 5 ? ` 외 ${unregistered.length - 5}곳` : ""}</span>
                <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => confirm(`거래처 ${unregistered.length}곳을 지금 적힌 이름으로 등록할까요?\n이름이 조금 다른 같은 거래처가 이미 있으면, 등록하지 말고 줄의 지출거래처를 목록에서 다시 고르세요.`) && registerPartners(unregistered)}><i className="ri-add-line" /> 모두 등록</button>
                <span className="text-xs text-[var(--admin-text-muted)]">등록된 거래처여야 지급 계좌와 거래처별 지급 현황이 이어집니다.</span>
              </p>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1560px]">
                <thead><tr><th className="th">구분</th><th className="th">직/후불</th><th className="th">지출거래처</th><th className="th">지출항목</th><th className="th">화폐</th><th className="th">단가</th><th className="th">인원(수량)</th><th className="th">환율</th><th className="th">외화합계</th><th className="th">원화합계</th><th className="th">지급상태</th><th className="th">지급요청일</th><th className="th">지급일자</th><th className="th">비고</th><th className="th w-8" /></tr></thead>
                <tbody>
                  {tab === "all"
                    ? CATEGORIES.filter((c) => s.lines.some((l) => l.category === c)).flatMap((c) => { const ls = s.lines.filter((l) => l.category === c); return [...ls.map(lineRow), subtotal(`${CATEGORY_LABEL[c]} 소계`, ls, c)]; })
                    : visible.map(lineRow)}
                  {tab !== "all" && visible.length > 0 && subtotal(`${CATEGORY_LABEL[tab as SettlementCategory]} 소계`, visible)}
                  {!visible.length && <tr><td colSpan={15} className="td !py-8 !text-center text-[var(--admin-text-soft)]">{tab === "all" ? "지급 항목이 없습니다. 아래에서 줄을 추가하거나 ‘원가 가져오기’를 누르세요." : `${CATEGORY_LABEL[tab as SettlementCategory]} 항목이 없습니다.`}</td></tr>}
                </tbody>
                {tab === "all" && s.lines.length > 0 && (
                  <tfoot>
                    <tr className="font-bold">
                      <td className="td !text-left" colSpan={8}>{canProfit ? <>총경비 <span className="font-normal text-[var(--admin-text-soft)]">(기타수익 제외)</span></> : "지급 진행"}</td>
                      <td className="td">{t.unpaidJpy ? <span className="font-normal text-[var(--admin-text-muted)]">미지급 ¥{fmt(t.unpaidJpy)}</span> : ""}</td>
                      <td className="td text-[15px]">{canProfit ? fmt(t.cost) : ""}</td>
                      <td className="td !text-left font-normal text-[var(--admin-text-muted)]" colSpan={5}>지급완료 {fmt(t.paid)} · 미지급 {fmt(t.unpaid)} ({t.paidLines}/{t.payLines}줄)</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {open && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--admin-border-soft)] p-3">
                {tab === "all"
                  ? <><span className="text-sm text-[var(--admin-text-muted)]">줄 추가:</span>{CATEGORIES.map((c) => <button key={c} type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => addLine(c)}><i className="ri-add-line" /> {CATEGORY_LABEL[c]}</button>)}</>
                  : <button type="button" className="admin-btn admin-btn--light" onClick={() => addLine(tab as SettlementCategory)}><i className="ri-add-line" /> {CATEGORY_LABEL[tab as SettlementCategory]} 줄 추가</button>}
                <span className="ml-auto text-xs text-[var(--admin-text-soft)]">원화합계 = 단가 × 수량 × 환율. 실제 송금액이 다르면 원화합계 칸에 직접 적으세요(주황색으로 표시).</span>
              </div>
            )}
          </>
        )}
      </section>
    </>
  );
}
