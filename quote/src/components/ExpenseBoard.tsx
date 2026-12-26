"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { ExpenseVoucher, VoucherStatus } from "@/types";
import { closedLinksOf, closedLockMessage, defaultAccount, PAY_METHOD_LABEL, selfApproveMessage, selfSubmitted, VOUCHER_CHIP, VOUCHER_STATUSES, VOUCHER_STATUS_LABEL, VOUCHER_UNDO_PATH } from "@/lib/expenses/labels";
import { krw } from "@/lib/format";
import { whoCan } from "@/lib/auth/roles";

/** 지출결의서: 작성 → 결재상신 → 결재완료 → 지급완료. 여러 장을 골라 한 번에 다음 단계로 넘긴다 */
type Partner = { name: string; bankInfo: string };
type Action = "submit" | "approve" | "unapprove" | "reject" | "pay" | "unpay";
const ACTIONS: { id: Action; label: string; from: VoucherStatus; icon: string; primary?: boolean }[] = [
  { id: "submit", label: "결재상신", from: "draft", icon: "ri-send-plane-line" },
  { id: "approve", label: "결재완료", from: "submitted", icon: "ri-checkbox-circle-line", primary: true },
  { id: "reject", label: "반려(작성으로)", from: "submitted", icon: "ri-arrow-go-back-line" },
  { id: "pay", label: "지급처리", from: "approved", icon: "ri-bank-card-line", primary: true },
  { id: "unapprove", label: "결재취소", from: "approved", icon: "ri-arrow-go-back-line" },
  { id: "unpay", label: "지급취소", from: "paid", icon: "ri-arrow-go-back-line" },
];
type Draft = { id?: string; status: VoucherStatus; linked: boolean; lock: string[]; date: string; payee: string; account: string; summary: string; currency: "KRW" | "JPY"; foreignAmount: string; amountKrw: string; payMethod: ExpenseVoucher["payMethod"]; bankInfo: string; payDueDate: string; memo: string };
const num = (v: string) => Number(v.replace(/[^\d.-]/g, "")) || 0;
const monthLabel = (ym: string) => `${ym.slice(2, 4)}년 ${Number(ym.slice(5, 7))}월`;
const Field = ({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: ReactNode }) => (
  <label className={`block text-sm ${wide ? "md:col-span-2" : ""}`}><span className="admin-label mb-1 block">{label}{hint && <span className="ml-1.5 text-xs font-normal text-[var(--admin-text-muted)]">{hint}</span>}</span>{children}</label>
);

const sids = (v: ExpenseVoucher) => [...new Set((v.links ?? []).map((l) => l.settlementId))];

/** 지급처리·지급취소는 묶인 정산 줄도 함께 바꾼다 → 마감된 정산에 묶인 결의서에는 할 수 없다 */
const touchesLines = (id: Action) => id === "pay" || id === "unpay";

/**
 * canApprove·canPay: 이 계정의 역할로 결재완료·결재취소 / 지급처리·지급취소를 할 수 있는지(서버도 같은 검사를 한다).
 * closed: 마감된 정산의 id. 그 정산에 묶인 결의서는 지급처리·지급취소·삭제를 잠그고 이유를 보여 준다(서버도 같은 이유로 거절한다).
 * me: 지금 계정의 로그인 아이디(관리자 지정 전이면 빈 값). 본인이 결재상신한 결의서는 결재완료를 잠근다(서버도 같은 이유로 거절한다).
 * accountOptions: 사용계정으로 고를 수 있는 계정과목 목록(설정 › 회계 설정). 새로 만들거나 계정을 바꿀 때 서버도 이 목록에 있는 값만 받는다.
 */
export default function ExpenseBoard({ items, partners, codes, closed, today, canApprove, canPay, me = "", initialStatus = "open", accountOptions }: { items: ExpenseVoucher[]; partners: Partner[]; codes: Record<string, string>; closed: string[]; today: string; canApprove: boolean; canPay: boolean; me?: string; initialStatus?: string; accountOptions: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [month, setMonth] = useState("");
  const [account, setAccount] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState("");

  const closedSet = useMemo(() => new Set(closed), [closed]);
  /** 이 결의서가 묶인 마감 정산의 번호(없으면 빈 목록) */
  const lockOf = (v: ExpenseVoucher) => closedLinksOf(v, closedSet).map((id) => codes[id] ?? "정산");
  /** 이 단계 버튼으로 넘길 수 있는 결의서와, 정산 마감 때문에 빠지는 결의서(held), 본인이 올려서 결재완료에서 빠지는 결의서(mine) */
  const split = (a: (typeof ACTIONS)[number], rows: ExpenseVoucher[]) => {
    const at = rows.filter((v) => v.status === a.from);
    const held = touchesLines(a.id) ? at.filter((v) => lockOf(v).length) : [];
    const mine = a.id === "approve" ? at.filter((v) => selfSubmitted(v, me)) : [];
    return { ok: at.filter((v) => !held.includes(v) && !mine.includes(v)), held, mine };
  };
  const months = useMemo(() => [...new Set(items.map((v) => v.date.slice(0, 7)))].sort().reverse(), [items]);
  const accounts = useMemo(() => [...new Set([...accountOptions, ...items.map((v) => v.account)])], [accountOptions, items]); // 목록 필터: 계정과목 목록 + 이미 쓰인 계정
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((v) => (!status || (status === "open" ? v.status !== "paid" : v.status === status)) && (!month || v.date.startsWith(month)) && (!account || v.account === account)
      && (!s || [v.code, v.payee, v.summary, v.writer, v.memo ?? "", ...(v.settlementCodes ?? [])].some((x) => x.toLowerCase().includes(s))));
  }, [items, q, status, month, account]);
  const total = shown.reduce((a, v) => a + v.amountKrw, 0);
  const pickedRows = shown.filter((v) => picked.has(v.id));
  /** 고른 것 가운데 정산 마감 때문에 지급처리·지급취소를 할 수 없는 결의서 */
  const heldPicked = pickedRows.filter((v) => (v.status === "approved" || v.status === "paid") && lockOf(v).length);
  const allPicked = shown.length > 0 && shown.every((v) => picked.has(v.id));
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const refresh = () => start(() => router.refresh());
  /** 역할이 모자라 누를 수 없는 단계면 그 이유 */
  const blocked = (id: Action) => ((id === "approve" || id === "unapprove") && !canApprove ? whoCan("voucher.approve") : (id === "pay" || id === "unpay") && !canPay ? whoCan("voucher.pay") : "");

  async function run(a: (typeof ACTIONS)[number]) {
    const { ok: rows, held, mine } = split(a, pickedRows);
    if (!rows.length) return;
    const sum = krw(rows.reduce((x, v) => x + v.amountKrw, 0));
    const tail = a.id === "pay" ? `\n지급일 ${date} · 정산과 묶인 줄도 지급완료가 됩니다.` : a.id === "unpay" ? "\n정산과 묶인 줄은 지급요청으로 돌아갑니다." : a.id === "unapprove" ? "\n결재상신 단계로 돌아갑니다. 정산과 묶인 줄은 지급요청 그대로입니다." : "";
    const heldTail = (held.length ? `\n마감된 정산에 묶인 ${held.length}장은 빼고 처리합니다.` : "") + (mine.length ? `\n본인이 결재상신한 ${mine.length}장은 빼고 처리합니다.` : "");
    if (!confirm(`${rows.length}장 · ${sum}원을 ${a.label} 처리할까요?${tail}${heldTail}`)) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/expenses/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: rows.map((v) => v.id), action: a.id, ...(a.id === "pay" ? { date } : {}) }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setNote(res.ok ? `${a.label}: ${j.updated}장 처리${j.lines ? ` · 정산 줄 ${j.lines}줄 반영` : ""}${j.locked ? ` · ${j.locked}장은 건너뜀 — ${j.lockedReason}` : ""}${j.lineSkipped ? ` · 마감된 정산 ${j.lineSkipped}줄은 건너뜀` : ""}${j.self ? ` · ${j.self}장은 건너뜀 — ${j.selfReason}` : ""}` : `실패: ${j.error ?? res.statusText}`);
    if (res.ok) { setPicked(new Set()); refresh(); }
  }

  const open = (v?: ExpenseVoucher) => { setErr(""); setDraft(v
    ? { id: v.id, status: v.status, linked: !!v.links?.length, lock: lockOf(v), date: v.date, payee: v.payee, account: v.account, summary: v.summary, currency: v.currency, foreignAmount: v.foreignAmount ? String(v.foreignAmount) : "", amountKrw: String(v.amountKrw), payMethod: v.payMethod, bankInfo: v.bankInfo ?? "", payDueDate: v.payDueDate ?? "", memo: v.memo ?? "" }
    : { status: "draft", linked: false, lock: [], date: today, payee: "", account: defaultAccount(accountOptions), summary: "", currency: "KRW", foreignAmount: "", amountKrw: "", payMethod: "transfer", bankInfo: "", payDueDate: "", memo: "" }); };
  const D = <K extends keyof Draft>(k: K) => (e: { target: { value: string } }) => setDraft((d) => (d ? { ...d, [k]: e.target.value } : d));
  const locked = !!draft && draft.status !== "draft";
  function pickPayee(name: string) {
    const p = partners.find((x) => x.name === name);
    setDraft((d) => (d ? { ...d, payee: name, bankInfo: p?.bankInfo && !d.bankInfo ? p.bankInfo : d.bankInfo } : d));
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const tail = { bankInfo: draft.bankInfo, payDueDate: draft.payDueDate, memo: draft.memo };
    const body = locked ? tail
      : draft.linked ? { date: draft.date, account: draft.account, summary: draft.summary, payMethod: draft.payMethod, ...tail }
      : { date: draft.date, payee: draft.payee, account: draft.account, summary: draft.summary, currency: draft.currency, foreignAmount: draft.currency === "JPY" && draft.foreignAmount ? num(draft.foreignAmount) : null, amountKrw: num(draft.amountKrw), payMethod: draft.payMethod, ...tail };
    setBusy(true); setErr("");
    const res = await fetch(draft.id ? `/api/expenses/${draft.id}` : "/api/expenses", { method: draft.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(j.error ?? res.statusText); return; }
    setDraft(null); setNote(draft.id ? "고쳤습니다." : `결의서 ${j.code} 을(를) 만들었습니다.`); refresh();
  }
  async function remove() {
    if (!draft?.id || !confirm(`이 결의서를 지울까요?${draft.linked ? "\n정산과 묶인 줄은 미지급으로 돌아갑니다." : ""}`)) return;
    setBusy(true);
    const res = await fetch(`/api/expenses/${draft.id}`, { method: "DELETE" });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(j.error ?? res.statusText); return; }
    setDraft(null); setNote("지웠습니다."); refresh();
  }

  return (
    <>
      <section className="admin-card min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="거래처 · 적요 · 결의번호 · 정산번호" className="w-60" aria-label="검색" />
          <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="진행"><option value="">진행 전체</option><option value="open">지급 전(작성~결재완료)</option>{VOUCHER_STATUSES.map((s) => <option key={s} value={s}>{VOUCHER_STATUS_LABEL[s]}</option>)}</select>
          <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="결의 달"><option value="">결의 달 전체</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
          <select value={account} onChange={(e) => setAccount(e.target.value)} aria-label="사용계정"><option value="">사용계정 전체</option>{accounts.map((a) => <option key={a} value={a}>{a}</option>)}</select>
          {pending && <span className="text-xs text-[var(--admin-text-soft)]">새로 고치는 중…</span>}
          <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length.toLocaleString()}</b>장 · <b className="text-[var(--admin-text-strong)]">{krw(total)}</b>원</span>
          <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" onClick={() => open()}><i className="ri-add-line" /> 결의서 작성</button>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-3 py-2 text-sm">
          <b>{pickedRows.length}장 선택</b>{pickedRows.length > 0 && <span className="tabular-nums text-[var(--admin-text-muted)]">{krw(pickedRows.reduce((a, v) => a + v.amountKrw, 0))}원</span>}
          {ACTIONS.map((a) => { const { ok, held, mine } = split(a, pickedRows), n = ok.length, why = blocked(a.id) || (!n && held.length ? closedLockMessage(held.flatMap(lockOf), held.length) : !n && mine.length ? selfApproveMessage(mine.length) : ""); return (
            <button key={a.id} type="button" className={`admin-btn admin-btn--xs ${a.primary && !why ? "admin-btn--primary" : "admin-btn--light"}`} disabled={busy || !n || !!why} onClick={() => run(a)} title={why || `${VOUCHER_STATUS_LABEL[a.from]} 단계의 결의서에만 적용됩니다${held.length ? ` · 마감된 정산에 묶인 ${held.length}장은 빼고 처리합니다` : ""}${mine.length ? ` · 본인이 결재상신한 ${mine.length}장은 빼고 처리합니다` : ""}`}><i className={why ? "ri-lock-line" : a.icon} /> {a.label}{n && !why ? ` ${n}` : ""}</button>
          ); })}
          <label className="flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">지급일 <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="!h-8" /></label>
          {note && <span className="text-[var(--admin-text-muted)]">{note}</span>}
          {heldPicked.length > 0 && <span className="text-xs font-semibold text-[var(--admin-warning)]"><i className="ri-lock-line" /> {closedLockMessage(heldPicked.flatMap(lockOf), heldPicked.length)} (지급처리·지급취소 불가)</span>}
          {(!canApprove || !canPay) && <span className="text-xs text-[var(--admin-text-soft)]"><i className="ri-lock-line" /> 결재완료·결재취소·지급처리·지급취소는 관리자나 관리자가 열어 준 계정이 합니다</span>}
        </div>
        <div className="max-h-[68vh] overflow-auto">
          <table className="admin-table min-w-[1180px]">
            <thead className="sticky top-0 z-10"><tr>
              <th className="w-10"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map((v) => v.id)))} aria-label="모두 고르기" /></th>
              <th>진행</th><th>결의일</th><th>결의번호</th><th>거래처</th><th>적요</th><th>사용계정</th><th className="num">외화</th><th className="num">금액(원)</th><th>지급 방법 · 계좌</th><th>지급 예정 · 지급일</th><th>작성 · 결재</th>
            </tr></thead>
            <tbody>
              {shown.map((v) => (
                <tr key={v.id}>
                  <td><input type="checkbox" checked={picked.has(v.id)} onChange={() => toggle(v.id)} aria-label={`${v.code} 고르기`} /></td>
                  <td className="whitespace-nowrap"><span className={VOUCHER_CHIP[v.status]}>{VOUCHER_STATUS_LABEL[v.status]}</span>{lockOf(v).length > 0 && <span className="mt-1 block text-[11px] text-[var(--admin-text-soft)]" title={`${closedLockMessage(lockOf(v))} 그 전에는 지급처리·지급취소·삭제를 할 수 없습니다.`}><i className="ri-lock-line" /> 정산 마감</span>}</td>
                  <td className="whitespace-nowrap tabular-nums">{v.date.slice(2)}</td>
                  <td className="whitespace-nowrap"><button type="button" className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]" onClick={() => open(v)}>{v.code}</button></td>
                  <td className="min-w-32 max-w-52 font-semibold text-[var(--admin-text-strong)]">{v.payee}</td>
                  <td className="min-w-52 max-w-80">{v.summary}{v.links?.length ? <span className="mt-0.5 flex flex-wrap gap-x-1.5">{sids(v).slice(0, 4).map((id) => <Link key={id} href={`/mng/settlements/${id}`} className="text-xs text-[var(--admin-primary)] hover:underline" title={closedSet.has(id) ? "마감된 정산" : undefined}>{codes[id] ?? "정산"}{closedSet.has(id) && <i className="ri-lock-line ml-0.5" aria-label="마감" />}</Link>)}{sids(v).length > 4 && <span className="text-xs text-[var(--admin-text-soft)]">외 {sids(v).length - 4}건</span>}</span> : null}{v.memo && <span className="block text-xs text-[var(--admin-text-muted)]">{v.memo}</span>}</td>
                  <td className="whitespace-nowrap">{v.account}</td>
                  <td className="num whitespace-nowrap">{v.currency === "JPY" && v.foreignAmount ? `¥${krw(v.foreignAmount)}` : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(v.amountKrw)}</td>
                  <td className="min-w-36 max-w-56 text-xs">{PAY_METHOD_LABEL[v.payMethod]}{v.bankInfo && <span className="block text-[var(--admin-text-muted)]">{v.bankInfo}</span>}</td>
                  <td className="whitespace-nowrap text-xs tabular-nums">{v.payDueDate || v.payDate ? <>{v.payDueDate && <span className="block text-[var(--admin-text-muted)]">예정 {v.payDueDate.slice(2)}</span>}{v.payDate && <span className="block font-bold text-[var(--admin-success)]">지급 {v.payDate.slice(2)}</span>}</> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="whitespace-nowrap text-xs text-[var(--admin-text-muted)]">{v.writer}{v.submittedBy && v.status === "submitted" && <span className="block" title={selfSubmitted(v, me) ? selfApproveMessage() : undefined}>상신 {v.submittedBy}{selfSubmitted(v, me) && <i className="ri-lock-line ml-0.5" />}</span>}{v.approver && <span className="block">결재 {v.approver}</span>}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={12} className="py-10 text-center text-[var(--admin-text-muted)]">{items.length ? "조건에 맞는 결의서가 없습니다." : "아직 결의서가 없습니다. ‘결의서 작성’으로 직접 적거나, 정산관리 › 지급 내역에서 줄을 골라 ‘결의서 만들기’를 누르세요."}</td></tr>}
            </tbody>
            {shown.length > 0 && <tfoot><tr className="font-bold"><td colSpan={8} className="px-3.5">합계 {shown.length}장</td><td className="num">{krw(total)}</td><td colSpan={3} /></tr></tfoot>}
          </table>
        </div>
      </section>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4" onClick={() => setDraft(null)}>
          <form onSubmit={save} className="card my-6 w-full max-w-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-base font-bold">{draft.id ? "지출결의서 고치기" : "지출결의서 작성"} {draft.id && <span className={`ml-1 ${VOUCHER_CHIP[draft.status]}`}>{VOUCHER_STATUS_LABEL[draft.status]}</span>}</h3><button type="button" className="btn-ghost" onClick={() => setDraft(null)}>닫기</button></div>
            {locked && <p className="rounded-lg bg-[var(--admin-surface-muted)] p-2.5 text-xs text-[var(--admin-text-muted)]">{VOUCHER_STATUS_LABEL[draft.status]} 단계라 지급 계좌·지급 예정일·메모만 고칠 수 있습니다. 금액을 고치거나 지우려면 목록에서 ‘작성’ 단계로 되돌리세요({VOUCHER_UNDO_PATH}).</p>}
            {draft.lock.length > 0 && <p className="rounded-lg bg-[var(--admin-warning-soft)] p-2.5 text-xs text-[var(--admin-warning)]"><i className="ri-lock-line" /> {closedLockMessage(draft.lock)} 그 전에는 지급처리·지급취소·삭제를 할 수 없습니다.</p>}
            {!locked && draft.linked && <p className="rounded-lg bg-[var(--admin-surface-muted)] p-2.5 text-xs text-[var(--admin-text-muted)]">정산 지급 항목으로 만든 결의서라 거래처·금액은 정산에서 정해집니다. 금액을 고치려면 이 결의서를 지우고 정산에서 고친 뒤 지급 내역에서 다시 만드세요(결의서가 있는 동안에는 정산에서 그 줄의 금액·거래처를 고칠 수 없습니다).</p>}
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="결의일"><input type="date" required value={draft.date} onChange={D("date")} disabled={locked} className="w-full" /></Field>
              <Field label="사용계정" hint="설정 › 회계 설정의 계정과목 목록"><select value={draft.account} onChange={D("account")} disabled={locked} className="w-full">{(accountOptions.includes(draft.account) ? accountOptions : [draft.account, ...accountOptions]).map((a) => <option key={a} value={a}>{accountOptions.includes(a) ? a : `${a || "계정 없음"} (목록에 없음)`}</option>)}</select></Field>
              <Field label="거래처" hint="부가정보 › 거래처에 있으면 계좌가 따라옵니다"><input list="vch-partners" required value={draft.payee} onChange={(e) => pickPayee(e.target.value)} disabled={locked || draft.linked} className="w-full" /></Field>
              <Field label="지급 방법"><select value={draft.payMethod} onChange={D("payMethod")} disabled={locked} className="w-full">{(Object.keys(PAY_METHOD_LABEL) as ExpenseVoucher["payMethod"][]).map((k) => <option key={k} value={k}>{PAY_METHOD_LABEL[k]}</option>)}</select></Field>
              <Field label="적요" wide><input required value={draft.summary} onChange={D("summary")} disabled={locked} className="w-full" placeholder="12월 사무실 임차료" /></Field>
              <Field label="화폐"><select value={draft.currency} onChange={D("currency")} disabled={locked || draft.linked} className="w-full"><option value="KRW">원화(KRW)</option><option value="JPY">엔화(JPY)</option></select></Field>
              {draft.currency === "JPY" && <Field label="외화 금액" hint="엔"><input inputMode="numeric" value={draft.foreignAmount} onChange={D("foreignAmount")} disabled={locked || draft.linked} className="w-full" /></Field>}
              <Field label="금액" hint="원"><input inputMode="numeric" required value={draft.amountKrw} onChange={D("amountKrw")} disabled={locked || draft.linked} className="w-full" placeholder="1,200,000" /></Field>
              <Field label="지급 예정일"><input type="date" value={draft.payDueDate} onChange={D("payDueDate")} className="w-full" /></Field>
              <Field label="지급 계좌" wide hint="은행 · 계좌번호 · 예금주"><input value={draft.bankInfo} onChange={D("bankInfo")} className="w-full" /></Field>
              <Field label="메모" wide><textarea rows={2} value={draft.memo} onChange={D("memo")} className="w-full" /></Field>
            </div>
            <datalist id="vch-partners">{partners.map((p) => <option key={p.name} value={p.name} />)}</datalist>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex items-center gap-2">
              <button className="btn" disabled={busy}>{busy ? "저장 중…" : draft.id ? "저장" : "작성"}</button>
              {draft.id && draft.status === "draft" && <button type="button" className="admin-btn admin-btn--danger admin-btn--xs ml-auto" disabled={busy || draft.lock.length > 0} title={draft.lock.length ? closedLockMessage(draft.lock) : undefined} onClick={remove}><i className="ri-delete-bin-line" /> 지우기</button>}
            </div>
          </form>
        </div>
      )}
    </>
  );
}
