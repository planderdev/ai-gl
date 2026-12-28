"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { PayStatus, Settlement } from "@/types";
import { CATEGORY_LABEL, COST_CATEGORIES, PAY_LABEL, PAY_STATUSES, STAGE_LABEL, TIMING_LABEL, paidLockMessage, payablesOf, type PayableRow } from "@/lib/settlements/calc";
import { linkedLockMessage } from "@/lib/expenses/labels";
import { krw } from "@/lib/format";
import { whoCan } from "@/lib/auth/roles";

/**
 * 지급 내역: 모든 정산의 지급 항목을 거래처·상태로 모아 보고, 고른 줄을 한 번에 지급요청·지급완료 처리한다.
 * voucherOf: 줄(`정산 id:줄 id`) → 묶인 지출결의서 번호. 묶인 줄은 결의서로만 지급 상태를 바꾸므로 여기서는 고를 수 없다(서버의 payLines 도 같은 계산으로 건너뛴다).
 * canPay: 이 계정의 역할로 줄을 지급완료로 바꾸거나 지급완료를 되돌릴 수 있는지(`line.pay`, 서버도 같은 검사를 한다). 없으면 ‘지급완료’ 버튼과 지급완료된 줄을 잠근다.
 */
type Filters = { q: string; status: string; category: string; supplier: string; month: string; timing: string };
const NONE: Filters = { q: "", status: "", category: "", supplier: "", month: "", timing: "" };
const PAY_CHIP: Record<PayStatus, string> = { unpaid: "admin-chip admin-chip--gray", requested: "admin-chip admin-chip--warning", paid: "admin-chip admin-chip--success" };
const monthLabel = (ym: string) => `${ym.slice(2, 4)}년 ${Number(ym.slice(5, 7))}월`;
const keyOf = (p: PayableRow) => `${p.settlementId}:${p.line.id}`;
const NO_SUPPLIER = "(거래처 미지정)";
const PAGE = 200;
const CLOSED_NOTE = "마감된 정산의 줄은 바꿀 수 없습니다.";

export default function PayableBoard({ items, today, voucherOf = {}, canPay, initialStatus = "open" }: { items: Settlement[]; today: string; voucherOf?: Record<string, string>; canPay: boolean; /** 처음 열 때의 지급 상태 조건(주소의 `?status=`) */ initialStatus?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState<Filters>({ ...NONE, status: initialStatus });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(() => payablesOf(items).sort((a, b) => a.departDate.localeCompare(b.departDate) || a.code.localeCompare(b.code)), [items]);
  const months = useMemo(() => [...new Set(all.map((p) => p.departDate.slice(0, 7)))].sort().reverse(), [all]);
  const match = (p: PayableRow, x: Filters, skip?: keyof Filters) => {
    const l = p.line;
    if (skip !== "status" && x.status && (x.status === "open" ? l.payStatus === "paid" : l.payStatus !== x.status)) return false;
    if (skip !== "category" && x.category && l.category !== x.category) return false;
    if (skip !== "supplier" && x.supplier && (l.supplier || NO_SUPPLIER) !== x.supplier) return false;
    if (x.month && !p.departDate.startsWith(x.month)) return false;
    if (x.timing && l.timing !== x.timing) return false;
    const q = x.q.trim().toLowerCase();
    return !q || [l.supplier, l.item, p.code, p.productName, p.customerName, l.memo ?? ""].some((v) => v.toLowerCase().includes(q));
  };
  const shown = useMemo(() => all.filter((p) => match(p, f)), [all, f]);
  // 거래처별 합계는 거래처 조건만 빼고 계산해, 누른 뒤에도 다른 거래처가 보이게 한다
  const bySupplier = useMemo(() => {
    const m = new Map<string, { lines: number; krw: number; jpy: number }>();
    for (const p of all.filter((x) => match(x, f, "supplier"))) { const k = p.line.supplier || NO_SUPPLIER; const v = m.get(k) ?? { lines: 0, krw: 0, jpy: 0 }; v.lines++; v.krw += p.krw; v.jpy += p.foreign; m.set(k, v); }
    return [...m.entries()].sort((a, b) => b[1].krw - a[1].krw);
  }, [all, f]);
  const sum = shown.reduce((a, p) => ({ krw: a.krw + p.krw, jpy: a.jpy + p.foreign }), { krw: 0, jpy: 0 });
  /** 이 줄이 묶인 지출결의서 번호(없으면 빈 값) */
  const voucherCode = (p: PayableRow) => voucherOf[keyOf(p)] ?? "";
  /** 고를 수 없는 이유: 마감된 정산의 줄, 지출결의서에 묶인 줄, (관리자가 아니면) 지급완료된 줄 */
  const lockNote = (p: PayableRow) => (p.stage === "closed" ? CLOSED_NOTE : voucherCode(p) ? linkedLockMessage([voucherCode(p)]) : !canPay && p.line.payStatus === "paid" ? paidLockMessage() : "");
  const shownKeys = shown.filter((p) => !lockNote(p)).map(keyOf);
  const linkedShown = shown.filter((p) => voucherCode(p)).length;
  const pickedRows = shown.filter((p) => picked.has(keyOf(p)) && !lockNote(p));
  const pickedSum = pickedRows.reduce((a, p) => ({ krw: a.krw + p.krw, jpy: a.jpy + p.foreign }), { krw: 0, jpy: 0 });
  const allPicked = shownKeys.length > 0 && shownKeys.every((k) => picked.has(k));
  const filtered = JSON.stringify(f) !== JSON.stringify(NONE);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => { setF((x) => ({ ...x, [k]: x[k] === v ? "" : v })); setLimit(PAGE); };
  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  async function pay(payStatus: PayStatus) {
    const rows = pickedRows; // 마감된 정산의 줄, 결의서에 묶인 줄, (관리자가 아니면) 지급완료된 줄은 고를 수 없어 여기 들어오지 않는다
    if (!rows.length) return;
    const label = payStatus === "unpaid" ? "미지급으로 되돌리기" : `${PAY_LABEL[payStatus]}(${date})`;
    if (!confirm(`고른 ${rows.length}줄 · ${krw(rows.reduce((a, p) => a + p.krw, 0))}원을 ${label} 처리할까요?`)) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/settlements/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: rows.map((p) => ({ settlementId: p.settlementId, lineId: p.line.id })), payStatus, ...(payStatus === "unpaid" ? {} : { date }) }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setNote(res.ok ? `${label}: ${j.updated}줄 처리${j.skipped ? ` · 마감된 정산 ${j.skipped}줄은 건너뜀` : ""}${j.linked ? ` · ${j.linked}줄은 건너뜀 — ${j.linkedReason}` : ""}${j.denied ? ` · ${j.denied}줄은 건너뜀 — ${j.deniedReason}` : ""}` : `실패: ${j.error ?? res.statusText}`);
    // 409 · 403: 화면을 연 뒤에 줄이 결의서에 묶였거나 지급완료가 됐다(또는 역할이 바뀌었다) → 새로 읽어 잠금을 보여 준다
    if (res.ok || res.status === 409 || res.status === 403) { setPicked(new Set()); start(() => router.refresh()); }
  }

  /** 고른 줄을 거래처별 지출결의서로 올린다(줄은 지급요청이 된다) */
  async function makeVouchers() {
    const rows = pickedRows.filter((p) => p.line.payStatus !== "paid");
    if (!rows.length) { setNote("결의서로 올릴 줄이 없습니다. 지급완료된 줄은 빠집니다."); return; }
    const suppliers = new Set(rows.map((p) => `${p.line.supplier || NO_SUPPLIER}|${p.line.currency}`)).size;
    if (!confirm(`고른 ${rows.length}줄 · ${krw(rows.reduce((a, p) => a + p.krw, 0))}원으로 지출결의서 ${suppliers}장(거래처별)을 만들까요?\n결의일 ${date} · 줄은 지급요청으로 바뀝니다.`)) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/expenses/from-lines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: rows.map((p) => ({ settlementId: p.settlementId, lineId: p.line.id })), date }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setNote(res.ok ? `지출결의서 ${j.created}장을 만들었습니다(${j.lines}줄)${j.skipped ? ` · ${j.skipped}줄은 건너뜀` : ""}. 회계 › 지출결의서에서 결재·지급을 이어 가세요.` : `실패: ${j.error ?? res.statusText}`);
    if (res.ok) { setPicked(new Set()); start(() => router.refresh()); }
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[250px_minmax(0,1fr)]">
      <section className="admin-card self-start">
        <div className="admin-card__head"><h2>거래처별</h2><span className="admin-card__desc">{f.status === "paid" ? "지급완료" : f.status === "open" ? "줄 돈" : "합계"} 많은 순</span></div>
        <div className="admin-card__body max-h-[70vh] space-y-0.5 overflow-auto !p-2">
          {bySupplier.map(([k, v]) => (
            <button key={k} type="button" onClick={() => set("supplier", k)} aria-pressed={f.supplier === k} className={`block w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-[var(--admin-surface-muted)] ${f.supplier === k ? "bg-[var(--admin-primary-soft)]" : ""}`}>
              <span className="block truncate text-[13px] font-bold text-[var(--admin-text-strong)]">{k}</span>
              <span className="block text-xs tabular-nums text-[var(--admin-text-muted)]">{krw(v.krw)}원{v.jpy ? ` · ¥${krw(v.jpy)}` : ""} · {v.lines}줄</span>
            </button>
          ))}
          {!bySupplier.length && <p className="px-2 py-4 text-sm text-[var(--admin-text-soft)]">조건에 맞는 지급 항목이 없습니다.</p>}
        </div>
      </section>

      <section className="admin-card min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
          <input value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setLimit(PAGE); }} placeholder="거래처 · 항목 · 예약자 검색" className="w-52" aria-label="검색" />
          <select value={f.status} onChange={(e) => { setF({ ...f, status: e.target.value }); setLimit(PAGE); }} aria-label="지급 여부"><option value="">지급 여부 전체</option><option value="open">미지급 + 지급요청</option>{PAY_STATUSES.map((s) => <option key={s} value={s}>{PAY_LABEL[s]}</option>)}</select>
          <select value={f.category} onChange={(e) => { setF({ ...f, category: e.target.value }); setLimit(PAGE); }} aria-label="구분"><option value="">구분 전체</option>{COST_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select>
          <select value={f.timing} onChange={(e) => { setF({ ...f, timing: e.target.value }); setLimit(PAGE); }} aria-label="직후불"><option value="">직/후불 전체</option>{(["deferred", "direct", "prepaid"] as const).map((x) => <option key={x} value={x}>{TIMING_LABEL[x]}</option>)}</select>
          <select value={f.month} onChange={(e) => { setF({ ...f, month: e.target.value }); setLimit(PAGE); }} aria-label="출발 달"><option value="">출발 달 전체</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)} 출발</option>)}</select>
          {f.supplier && <button type="button" className="admin-chip" onClick={() => set("supplier", f.supplier)}>{f.supplier} <i className="ri-close-line" /></button>}
          {filtered && <button type="button" className="btn-ghost" onClick={() => { setF(NONE); setLimit(PAGE); }}><i className="ri-close-line" /> 조건 지우기</button>}
          {pending && <span className="text-xs text-[var(--admin-text-soft)]">새로 고치는 중…</span>}
          <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length.toLocaleString()}</b>줄 · <b className="text-[var(--admin-text-strong)]">{krw(sum.krw)}</b>원{sum.jpy ? ` (엔화분 ¥${krw(sum.jpy)})` : ""}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-3 py-2 text-sm">
          <b>{pickedRows.length}줄 선택</b>{pickedRows.length > 0 && <span className="tabular-nums text-[var(--admin-text-muted)]">{krw(pickedSum.krw)}원{pickedSum.jpy ? ` · ¥${krw(pickedSum.jpy)}` : ""}</span>}
          <label className="ml-2 flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">처리일 <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="!h-8" /></label>
          <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy || !pickedRows.length} onClick={() => pay("requested")}><i className="ri-send-plane-line" /> 지급요청</button>
          <button type="button" className={`admin-btn admin-btn--xs ${canPay ? "admin-btn--primary" : "admin-btn--light"}`} disabled={busy || !pickedRows.length || !canPay} onClick={() => pay("paid")} title={canPay ? undefined : whoCan("line.pay")}><i className={canPay ? "ri-check-line" : "ri-lock-line"} /> 지급완료</button>
          <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy || !pickedRows.length} onClick={() => pay("unpaid")}>미지급으로</button>
          <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy || !pickedRows.length} onClick={makeVouchers} title="고른 줄을 거래처별 지출결의서로 올립니다"><i className="ri-file-paper-2-line" /> 결의서 만들기</button>
          <Link href="/mng/expenses" className="text-xs text-[var(--admin-primary)] hover:underline">지출결의서 보기</Link>
          {linkedShown > 0 && <span className="text-xs text-[var(--admin-text-muted)]"><i className="ri-lock-line" /> 결의서에 묶인 {linkedShown}줄은 지출결의서에서 지급처리·지급취소합니다</span>}
          {!canPay && <span className="text-xs text-[var(--admin-text-soft)]" title={whoCan("line.pay")}><i className="ri-lock-line" /> 지급완료 처리와 되돌리기는 관리자나 관리자가 열어 준 계정이 합니다</span>}
          {note && <span className="text-[var(--admin-text-muted)]">{note}</span>}
        </div>
        <div className="max-h-[68vh] overflow-auto">
          <table className="admin-table min-w-[1040px]">
            <thead className="sticky top-0 z-10"><tr>
              <th className="w-10"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(shownKeys))} aria-label="모두 고르기" /></th>
              <th>지급상태</th><th>출발일</th><th>정산 · 예약자</th><th>지출거래처</th><th>구분</th><th>지출항목</th><th className="num">인원</th><th className="num">외화합계</th><th className="num">원화합계</th><th>요청일 · 지급일</th>
            </tr></thead>
            <tbody>
              {shown.slice(0, limit).map((p) => { const l = p.line, k = keyOf(p), lock = lockNote(p), vcode = voucherCode(p); return (
                <tr key={k}>
                  <td title={lock || undefined}><input type="checkbox" checked={!lock && picked.has(k)} onChange={() => toggle(k)} disabled={!!lock} aria-label={`${l.supplier} ${l.item} 고르기`} /></td>
                  <td className="whitespace-nowrap"><span className={PAY_CHIP[l.payStatus]}>{PAY_LABEL[l.payStatus]}</span><span className="ml-1.5 text-xs text-[var(--admin-text-muted)]">{TIMING_LABEL[l.timing]}</span>{vcode && <Link href="/mng/expenses" className="block text-xs text-[var(--admin-primary)] hover:underline" title={linkedLockMessage([vcode])}><i className="ri-lock-line" /> {vcode}</Link>}</td>
                  <td className="whitespace-nowrap tabular-nums">{p.departDate.slice(2)}</td>
                  <td className="min-w-44 max-w-64"><Link href={`/mng/settlements/${p.settlementId}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{p.code}</Link><span className="ml-1.5 text-xs text-[var(--admin-text-muted)]">{p.customerName}{p.stage !== "open" ? ` · ${STAGE_LABEL[p.stage]}` : ""}</span><span className="block truncate text-xs text-[var(--admin-text-soft)]" title={p.productName}>{p.productName}</span></td>
                  <td className="min-w-32 max-w-52 font-semibold text-[var(--admin-text-strong)]">{l.supplier || <span className="font-normal text-[var(--admin-text-soft)]">미지정</span>}</td>
                  <td className="whitespace-nowrap">{CATEGORY_LABEL[l.category]}</td>
                  <td className="min-w-44 max-w-72">{l.item}{l.memo && <span className="block text-xs text-[var(--admin-text-muted)]">{l.memo}</span>}</td>
                  <td className="num">{l.qty}</td>
                  <td className="num whitespace-nowrap">{l.currency === "JPY" ? <>¥{krw(p.foreign)}<span className="block text-xs text-[var(--admin-text-soft)]">@{l.exchangeRate}</span></> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(p.krw)}</td>
                  <td className="whitespace-nowrap text-xs tabular-nums">{l.payRequestDate || l.payDate ? <>{l.payRequestDate && <span className="block text-[var(--admin-text-muted)]">요청 {l.payRequestDate.slice(2)}</span>}{l.payDate && <span className="block font-bold text-[var(--admin-success)]">지급 {l.payDate.slice(2)}</span>}</> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                </tr>
              ); })}
              {!shown.length && <tr><td colSpan={11} className="py-10 text-center text-[var(--admin-text-muted)]">{all.length ? "조건에 맞는 지급 항목이 없습니다." : "아직 지급 항목이 없습니다. 정산을 등록하면 여행상품의 항목이 여기에 모입니다."}</td></tr>}
            </tbody>
          </table>
        </div>
        {shown.length > limit && <div className="border-t border-[var(--admin-border)] p-3 text-center"><button type="button" className="btn-ghost" onClick={() => setLimit(limit + PAGE * 2)}>더 보기 ({(shown.length - limit).toLocaleString()}줄 남음)</button></div>}
      </section>
    </div>
  );
}
