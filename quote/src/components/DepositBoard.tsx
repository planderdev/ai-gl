"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type FormEvent } from "react";
import type { BankDeposit } from "@/types";
import { DEPOSIT_STATE_CHIP, DEPOSIT_STATE_LABEL, depositKey, depositState, duplicateMessage, isDuplicate, markDuplicates, matchedOf, sameDepositCount } from "@/lib/deposits/labels";
import { krw } from "@/lib/format";

/** 은행 입금: 통장에 들어온 돈을 적어 두고 정산과 연결한다. 연결하면 그 정산의 입금 내역에 한 줄이 생긴다 */
export type Candidate = { id: string; code: string; customerName: string; productName: string; departDate: string; saleAmount: number; paidAmount: number; closed: boolean };
type Row = { date: string; depositor: string; amount: number; bank: string; memo: string; ok: boolean; raw: string };
/** 고치는 중인 입금. linked: 정산과 연결된 입금(입금일 · 입금액 잠금) */
type Edit = { id: string; linked: boolean; date: string; depositor: string; amount: string; bank: string; memo: string };
const num = (v: string) => Number(v.replace(/[^\d.-]/g, "")) || 0;
/** 입금액을 읽지 못했을 때의 안내 */
const AMOUNT_HINT = "입금액을 1원 이상의 숫자로 적어 주세요.";
const monthLabel = (ym: string) => `${ym.slice(2, 4)}년 ${Number(ym.slice(5, 7))}월`;
const BANKS = /(은행|뱅크|금고|농협|수협|신협|우체국|증권)$|^(국민|신한|우리|하나|기업|SC|씨티|부산|대구|경남|광주|전북|제주|KB|NH|IBK)$/;

/** 붙여넣은 줄 → 입금. 탭(엑셀 복사)·두 칸 이상 띄움·한 칸 띄움 순으로 나눠 날짜·금액·입금자·은행을 찾는다 */
function parseRows(text: string, year: string): Row[] {
  return text.split(/\r?\n/).map((raw) => raw.trim()).filter(Boolean).map((raw) => {
    const cells = (raw.includes("\t") ? raw.split("\t") : /\s{2,}/.test(raw) ? raw.split(/\s{2,}/) : raw.split(/\s+/)).map((c) => c.trim()).filter(Boolean);
    let date = "", amount = 0, depositor = "", bank = "";
    const rest: string[] = [];
    for (const c of cells) {
      const d = c.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?$/) ?? c.match(/^(\d{2})[-./](\d{1,2})[-./](\d{1,2})\.?$/);
      const md = c.match(/^(\d{1,2})[/.](\d{1,2})$/);
      if (!date && d) { date = `${d[1].length === 2 ? `20${d[1]}` : d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}`; continue; }
      if (!date && md) { date = `${year}-${md[1].padStart(2, "0")}-${md[2].padStart(2, "0")}`; continue; }
      if (!amount && /^[₩￦]?[\d,]+(원)?$/.test(c) && num(c) >= 1) { amount = Math.round(num(c)); continue; }
      if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(c)) continue; // 시각은 버린다
      if (!bank && BANKS.test(c)) { bank = c; continue; }
      if (!depositor && !/^[\d,.-]+$/.test(c)) { depositor = c; continue; }
      rest.push(c);
    }
    return { date, depositor, amount, bank, memo: rest.join(" ").slice(0, 300), ok: !!date && amount >= 1, raw };
  });
}

export default function DepositBoard({ items, candidates, today, missing = [] }: { items: BankDeposit[]; candidates: Candidate[]; today: string; missing?: string[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [q, setQ] = useState("");
  const [state, setState] = useState("todo");
  const [month, setMonth] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState<null | "one" | "paste">(null);
  const [one, setOne] = useState({ date: today, depositor: "", amount: "", bank: "", memo: "" });
  const [paste, setPaste] = useState("");
  const [include, setInclude] = useState<Set<number>>(new Set()); // 붙여넣기에서 중복이지만 넣기로 고른 줄(읽은 줄의 순번)
  const [edit, setEdit] = useState<Edit | null>(null);
  const [target, setTarget] = useState<BankDeposit | null>(null);
  const [cq, setCq] = useState("");
  const [alloc, setAlloc] = useState<Record<string, string>>({});

  const months = useMemo(() => [...new Set(items.map((d) => d.date.slice(0, 7)))].sort().reverse(), [items]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter((d) => { const st = depositState(d); return (!state || (state === "todo" ? st === "open" || st === "partial" : st === state)) && (!month || d.date.startsWith(month))
      && (!s || [d.depositor, d.bank ?? "", d.memo ?? "", ...d.matches.map((m) => m.code)].some((x) => x.toLowerCase().includes(s))); });
  }, [items, q, state, month]);
  const total = shown.reduce((a, d) => ({ amount: a.amount + d.amount, matched: a.matched + matchedOf(d) }), { amount: 0, matched: 0 });
  const parsed = useMemo(() => parseRows(paste, today.slice(0, 4)), [paste, today]);
  /** 붙여넣은 줄의 중복 표시(서버와 같은 계산): 이미 등록된 입금과 같거나 앞줄과 같은 줄. 중복은 기본으로 빼고, ‘포함’을 고른 줄만 보낸다 */
  const pasted = useMemo(() => {
    const ok = parsed.filter((r) => r.ok), marks = markDuplicates(items, ok), markOf = new Map(ok.map((r, i) => [r, marks[i]]));
    return parsed.map((row, i) => { const mark = markOf.get(row), dup = !!mark && isDuplicate(mark); return { row, i, mark, dup, send: row.ok && (!dup || include.has(i)) }; });
  }, [parsed, items, include]);
  const sending = pasted.filter((x) => x.send), dupOut = pasted.filter((x) => x.dup && !x.send).length;
  /** 한 건 등록 칸에 적은 값과 같은 입금의 건수(미리 알려 주기만 한다. 막는 일은 서버가 한다) */
  const oneSame = one.date && num(one.amount) >= 1 ? sameDepositCount(items, { date: one.date, depositor: one.depositor, amount: Math.round(num(one.amount)) }) : 0;
  const refresh = () => start(() => router.refresh());
  const call = async (url: string, method: string, body?: unknown) => {
    setBusy(true); setErr("");
    const res = await fetch(url, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    return { ok: res.ok, j, error: (j.error as string) ?? res.statusText };
  };

  async function addOne(e: FormEvent) {
    e.preventDefault();
    const row = { date: one.date, depositor: one.depositor, amount: Math.round(num(one.amount)), bank: one.bank, memo: one.memo };
    if (row.amount < 1) { setErr(AMOUNT_HINT); return; }
    let r = await call("/api/deposits", "POST", { rows: [row] });
    // 같은 입금이 이미 있으면 서버가 409 + duplicate 로 알려 준다 → 담당자가 고르면 allowDuplicate 로 다시 보낸다
    if (!r.ok && r.j.duplicate) {
      if (!confirm(`${r.error}\n그래도 등록할까요?`)) { setErr(r.error); refresh(); return; }
      r = await call("/api/deposits", "POST", { rows: [row], allowDuplicate: true });
    }
    if (!r.ok) { setErr(r.error); return; }
    setAdding(null); setOne({ date: today, depositor: "", amount: "", bank: "", memo: "" }); setNote("입금 1건을 등록했습니다."); refresh();
  }
  async function addPasted() {
    const rows = sending.map(({ row: { date, depositor, amount, bank, memo }, dup }) => ({ date, depositor, amount, bank, memo, ...(dup ? { allowDuplicate: true } : {}) }));
    if (!rows.length) return;
    const r = await call("/api/deposits", "POST", { rows });
    if (!r.ok) { setErr(r.error); if (r.j.duplicate) refresh(); return; } // 그사이 같은 입금이 등록됐으면 목록을 새로 읽어 미리 보기에 중복으로 표시한다
    setAdding(null); setPaste(""); setInclude(new Set()); setNote(`입금 ${r.j.created}건을 등록했습니다.${r.j.skipped ? ` ${r.j.skippedReason}` : ""}`); refresh();
  }
  const openEdit = (d: BankDeposit) => { setErr(""); setEdit({ id: d.id, linked: d.matches.length > 0, date: d.date, depositor: d.depositor, amount: String(d.amount), bank: d.bank ?? "", memo: d.memo ?? "" }); };
  /** 고친 뒤의 입금일 · 입금자 · 금액(연결된 입금은 입금일 · 입금액이 그대로)과, 그렇게 고치면 같아지는 다른 입금의 건수 */
  const editOrigin = edit ? items.find((d) => d.id === edit.id) : undefined;
  const editNext = edit && editOrigin ? { date: edit.linked ? editOrigin.date : edit.date, depositor: edit.depositor, amount: edit.linked ? editOrigin.amount : Math.round(num(edit.amount)) } : null;
  const editSame = editNext && editOrigin && depositKey(editNext) !== depositKey(editOrigin) ? sameDepositCount(items, editNext, editOrigin.id) : 0;
  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!edit) return;
    const amount = Math.round(num(edit.amount));
    if (!edit.linked && amount < 1) { setErr(AMOUNT_HINT); return; }
    const body = { depositor: edit.depositor, bank: edit.bank, memo: edit.memo, ...(edit.linked ? {} : { date: edit.date, amount }) };
    let r = await call(`/api/deposits/${edit.id}`, "PATCH", body);
    if (!r.ok && r.j.duplicate) {
      if (!confirm(`${r.error}\n그래도 고칠까요?`)) { setErr(r.error); refresh(); return; }
      r = await call(`/api/deposits/${edit.id}`, "PATCH", { ...body, allowDuplicate: true });
    }
    if (!r.ok) { setErr(r.error); refresh(); return; }
    setEdit(null); setNote("입금을 고쳤습니다."); refresh();
  }
  async function setKind(d: BankDeposit, kind: "booking" | "etc") {
    const r = await call(`/api/deposits/${d.id}`, "PATCH", { kind });
    setNote(r.ok ? (kind === "etc" ? "기타 입금으로 표시했습니다." : "예약 입금으로 되돌렸습니다.") : `실패: ${r.error}`);
    if (r.ok) refresh();
  }
  async function remove(d: BankDeposit) {
    if (!confirm(`${d.date} · ${krw(d.amount)}원 입금을 지울까요?`)) return;
    const r = await call(`/api/deposits/${d.id}`, "DELETE");
    setNote(r.ok ? "지웠습니다." : `실패: ${r.error}`);
    if (r.ok) refresh();
  }
  async function unmatch(d: BankDeposit, receiptId: string, code: string) {
    if (!confirm(`${code} 정산과의 연결을 풀까요?\n그 정산의 입금 내역에서도 이 입금이 빠집니다.`)) return;
    const r = await call(`/api/deposits/${d.id}/match?receipt=${encodeURIComponent(receiptId)}`, "DELETE");
    setNote(r.ok ? "연결을 풀었습니다." : `실패: ${r.error}`);
    if (r.ok) refresh();
  }

  // 연결 창
  const remain = target ? target.amount - matchedOf(target) : 0;
  const allocSum = Object.values(alloc).reduce((a, v) => a + Math.round(num(v)), 0);
  const list = useMemo(() => {
    if (!target) return [];
    const name = target.depositor.replace(/\s/g, ""), s = cq.trim().toLowerCase();
    const hit = (c: Candidate) => { const n = c.customerName.replace(/\s/g, ""); return !!name && !!n && (name.includes(n) || n.includes(name)); };
    return candidates.filter((c) => !c.closed && (!s || [c.code, c.customerName, c.productName].some((x) => x.toLowerCase().includes(s))))
      .map((c) => ({ ...c, receivable: c.saleAmount - c.paidAmount, hit: hit(c) }))
      .sort((a, b) => Number(b.hit) - Number(a.hit) || Number(b.receivable > 0) - Number(a.receivable > 0) || a.departDate.localeCompare(b.departDate)).slice(0, 60);
  }, [target, candidates, cq]);
  const openMatch = (d: BankDeposit) => { setTarget(d); setCq(""); setAlloc({}); setErr(""); };
  const fill = (c: { id: string; receivable: number }) => setAlloc((a) => { const left = remain - Object.entries(a).filter(([k]) => k !== c.id).reduce((x, [, v]) => x + Math.round(num(v)), 0); const v = Math.max(0, c.receivable > 0 ? Math.min(left, c.receivable) : left); return { ...a, [c.id]: v ? String(v) : "" }; });
  async function match() {
    if (!target) return;
    const matches = Object.entries(alloc).map(([settlementId, v]) => ({ settlementId, amount: Math.round(num(v)) })).filter((m) => m.amount >= 1);
    if (!matches.length) return;
    const r = await call(`/api/deposits/${target.id}/match`, "POST", { matches });
    if (!r.ok) { setErr(r.error); refresh(); return; }
    setTarget(null); setNote(`정산 ${matches.length}건에 ${krw(matches.reduce((a, m) => a + m.amount, 0))}원을 연결했습니다.`); refresh();
  }

  return (
    <>
      <section className="admin-card min-w-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="입금자 · 은행 · 정산번호" className="w-52" aria-label="검색" />
          <select value={state} onChange={(e) => setState(e.target.value)} aria-label="연결 상태"><option value="">상태 전체</option><option value="todo">연결할 입금(미연결 + 일부)</option>{(["open", "partial", "done", "etc"] as const).map((s) => <option key={s} value={s}>{DEPOSIT_STATE_LABEL[s]}</option>)}</select>
          <select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="입금 달"><option value="">입금 달 전체</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select>
          {pending && <span className="text-xs text-[var(--admin-text-soft)]">새로 고치는 중…</span>}
          {note && <span className="text-sm text-[var(--admin-text-muted)]">{note}</span>}
          <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length.toLocaleString()}</b>건 · <b className="text-[var(--admin-text-strong)]">{krw(total.amount)}</b>원</span>
          <button type="button" className="admin-btn admin-btn--light admin-btn--xs" onClick={() => { setErr(""); setAdding("paste"); }}><i className="ri-clipboard-line" /> 여러 건 붙여넣기</button>
          <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" onClick={() => { setErr(""); setAdding("one"); }}><i className="ri-add-line" /> 입금 등록</button>
        </div>
        <div className="max-h-[70vh] overflow-auto">
          <table className="admin-table min-w-[1080px]">
            <thead className="sticky top-0 z-10"><tr><th>상태</th><th>입금일</th><th>은행</th><th>입금자</th><th className="num">입금액</th><th className="num">연결한 금액</th><th className="num">남은 금액</th><th>연결된 정산</th><th>메모</th><th className="num">처리</th></tr></thead>
            <tbody>
              {shown.map((d) => { const st = depositState(d), m = matchedOf(d); return (
                <tr key={d.id}>
                  <td className="whitespace-nowrap"><span className={DEPOSIT_STATE_CHIP[st]}>{DEPOSIT_STATE_LABEL[st]}</span></td>
                  <td className="whitespace-nowrap tabular-nums">{d.date.slice(2)}</td>
                  <td className="whitespace-nowrap">{d.bank || <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="min-w-24 font-semibold text-[var(--admin-text-strong)]">{d.depositor || <span className="font-normal text-[var(--admin-text-soft)]">미기재</span>}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(d.amount)}</td>
                  <td className="num">{m ? krw(m) : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="num">{d.kind === "etc" ? <span className="text-[var(--admin-text-soft)]">-</span> : d.amount - m > 0 ? <b className="text-[var(--admin-warning)]">{krw(d.amount - m)}</b> : "0"}</td>
                  <td className="min-w-44">{d.matches.length ? d.matches.map((x) => (
                    <span key={x.receiptId} className="mr-2 inline-flex items-center gap-1 whitespace-nowrap text-xs"><Link href={`/mng/settlements/${x.settlementId}`} className="font-bold text-[var(--admin-primary)] hover:underline">{x.code}</Link><span className="tabular-nums text-[var(--admin-text-muted)]">{krw(x.amount)}</span>{missing.includes(x.receiptId) && <span className="admin-chip admin-chip--danger" title="정산 상세에서 이 입금 줄이 지워졌습니다. 연결을 풀어 정리하세요.">정산에서 빠짐</span>}<button type="button" className="text-[var(--admin-text-soft)] hover:text-[var(--admin-danger)]" disabled={busy} onClick={() => unmatch(d, x.receiptId, x.code)} aria-label={`${x.code} 연결 풀기`} title="연결 풀기"><i className="ri-close-circle-line" /></button></span>
                  )) : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="max-w-56 text-xs text-[var(--admin-text-muted)]">{d.memo}</td>
                  <td className="num whitespace-nowrap">
                    {d.kind !== "etc" && d.amount - m > 0 && <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={() => openMatch(d)}><i className="ri-link" /> 정산 연결</button>}
                    {!d.matches.length && (d.kind === "etc"
                      ? <button type="button" className="btn-ghost ml-1" disabled={busy} onClick={() => setKind(d, "booking")}>예약 입금으로</button>
                      : <button type="button" className="btn-ghost ml-1" disabled={busy} onClick={() => setKind(d, "etc")} title="예약과 무관한 입금(이자·환급 등)">기타 입금</button>)}
                    <button type="button" className="btn-ghost ml-1" disabled={busy} onClick={() => openEdit(d)} title={d.matches.length ? "정산과 연결된 입금은 입금자 · 은행 · 메모만 고칩니다" : "입금일 · 입금자 · 입금액 · 은행 · 메모 고치기"}>수정</button>
                    {!d.matches.length && <button type="button" className="btn-ghost ml-1" disabled={busy} onClick={() => remove(d)} aria-label="지우기"><i className="ri-delete-bin-line" /></button>}
                  </td>
                </tr>
              ); })}
              {!shown.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">{items.length ? "조건에 맞는 입금이 없습니다." : "아직 등록한 입금이 없습니다. 통장 거래 내역을 한 건씩 적거나, 인터넷뱅킹 화면·엑셀에서 여러 줄을 복사해 ‘여러 건 붙여넣기’로 올리세요."}</td></tr>}
            </tbody>
            {shown.length > 0 && <tfoot><tr className="font-bold"><td colSpan={4} className="px-3.5">합계 {shown.length}건</td><td className="num">{krw(total.amount)}</td><td className="num">{krw(total.matched)}</td><td className="num">{krw(shown.filter((d) => d.kind !== "etc").reduce((a, d) => a + d.amount - matchedOf(d), 0))}</td><td colSpan={3} /></tr></tfoot>}
          </table>
        </div>
      </section>

      {adding === "one" && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4" onClick={() => setAdding(null)}>
          <form onSubmit={addOne} className="card my-6 w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-base font-bold">입금 등록</h3><button type="button" className="btn-ghost" onClick={() => setAdding(null)}>닫기</button></div>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-sm"><span className="admin-label mb-1 block">입금일</span><input type="date" required value={one.date} onChange={(e) => setOne({ ...one, date: e.target.value })} className="w-full" /></label>
              <label className="block text-sm"><span className="admin-label mb-1 block">입금액 <span className="text-xs font-normal text-[var(--admin-text-muted)]">원</span></span><input inputMode="numeric" required value={one.amount} onChange={(e) => setOne({ ...one, amount: e.target.value })} className="w-full" placeholder="1,500,000" /></label>
              <label className="block text-sm"><span className="admin-label mb-1 block">입금자</span><input value={one.depositor} onChange={(e) => setOne({ ...one, depositor: e.target.value })} className="w-full" placeholder="통장에 찍힌 이름" /></label>
              <label className="block text-sm"><span className="admin-label mb-1 block">은행</span><input value={one.bank} onChange={(e) => setOne({ ...one, bank: e.target.value })} className="w-full" placeholder="받은 통장" /></label>
              <label className="block text-sm md:col-span-2"><span className="admin-label mb-1 block">메모</span><input value={one.memo} onChange={(e) => setOne({ ...one, memo: e.target.value })} className="w-full" /></label>
            </div>
            {oneSame > 0 && <p className="rounded-lg bg-[var(--admin-warning-soft)] p-2.5 text-xs text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> {duplicateMessage(oneSame)} 두 번 적는 것이 아닌지 확인하세요. 등록을 누르면 한 번 더 묻습니다.</p>}
            {err && <p className="text-sm text-red-600">{err}</p>}
            <button className="btn" disabled={busy}>{busy ? "등록 중…" : "등록"}</button>
          </form>
        </div>
      )}

      {edit && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4" onClick={() => setEdit(null)}>
          <form onSubmit={saveEdit} className="card my-6 w-full max-w-lg space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-base font-bold">입금 고치기</h3><button type="button" className="btn-ghost" onClick={() => setEdit(null)}>닫기</button></div>
            {edit.linked && <p className="rounded-lg bg-[var(--admin-surface-muted)] p-2.5 text-xs text-[var(--admin-text-muted)]"><i className="ri-lock-line" /> 정산과 연결된 입금이라 입금일 · 입금액은 고칠 수 없습니다. 고치려면 먼저 연결을 푸세요. 입금자를 고치면 연결된 정산의 입금 줄 메모도 새 이름으로 바뀝니다(마감된 정산은 그대로).</p>}
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-sm"><span className="admin-label mb-1 block">입금일</span><input type="date" required value={edit.date} onChange={(e) => setEdit({ ...edit, date: e.target.value })} disabled={edit.linked} className="w-full" /></label>
              <label className="block text-sm"><span className="admin-label mb-1 block">입금액 <span className="text-xs font-normal text-[var(--admin-text-muted)]">원</span></span><input inputMode="numeric" required value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} disabled={edit.linked} className="w-full" /></label>
              <label className="block text-sm"><span className="admin-label mb-1 block">입금자</span><input value={edit.depositor} onChange={(e) => setEdit({ ...edit, depositor: e.target.value })} className="w-full" placeholder="통장에 찍힌 이름" /></label>
              <label className="block text-sm"><span className="admin-label mb-1 block">은행</span><input value={edit.bank} onChange={(e) => setEdit({ ...edit, bank: e.target.value })} className="w-full" placeholder="받은 통장" /></label>
              <label className="block text-sm md:col-span-2"><span className="admin-label mb-1 block">메모</span><input value={edit.memo} onChange={(e) => setEdit({ ...edit, memo: e.target.value })} className="w-full" /></label>
            </div>
            {editSame > 0 && <p className="rounded-lg bg-[var(--admin-warning-soft)] p-2.5 text-xs text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 이렇게 고치면 다른 입금과 같아집니다. {duplicateMessage(editSame)} 저장을 누르면 한 번 더 묻습니다.</p>}
            {err && <p className="text-sm text-red-600">{err}</p>}
            <button className="btn" disabled={busy}>{busy ? "저장 중…" : "저장"}</button>
          </form>
        </div>
      )}

      {adding === "paste" && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4" onClick={() => setAdding(null)}>
          <div className="card my-6 w-full max-w-3xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-base font-bold">여러 건 붙여넣기</h3><button type="button" className="btn-ghost" onClick={() => setAdding(null)}>닫기</button></div>
            <p className="text-xs text-[var(--admin-text-muted)]">인터넷뱅킹 거래 내역이나 엑셀에서 줄을 복사해 붙여넣으세요. 한 줄이 입금 한 건이고, 줄마다 <b>날짜</b>와 <b>금액</b>이 있어야 합니다. 입금자·은행은 있으면 함께 읽습니다. 예: <code>2026-12-05 홍길동 1,500,000 국민은행</code><br />입금일 · 입금자 · 금액이 같은 입금이 이미 있거나 붙여넣은 줄끼리 같으면 <b>중복</b>으로 표시하고 빼 둡니다. 따로 들어온 돈이 맞으면 그 줄의 ‘포함’을 고르세요.</p>
            <textarea rows={7} value={paste} onChange={(e) => { setPaste(e.target.value); setInclude(new Set()); }} className="w-full font-mono text-xs" placeholder={"2026-12-05\t홍길동\t1,500,000\t국민은행\n12/06 김영희 800,000"} aria-label="붙여넣을 내용" />
            {parsed.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-xl border border-[var(--admin-border)]">
                <table className="admin-table">
                  <thead><tr><th>읽은 결과</th><th>입금일</th><th>입금자</th><th className="num">입금액</th><th>은행</th><th>메모</th></tr></thead>
                  <tbody>{pasted.map(({ row: r, i, mark, dup, send }) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{!r.ok ? <span className="admin-chip admin-chip--danger" title={r.raw}>날짜·금액 없음</span> : !dup ? <span className="admin-chip admin-chip--success">등록</span> : (
                        <span className="inline-flex items-center gap-1.5">
                          <span className={send ? "admin-chip admin-chip--success" : "admin-chip admin-chip--warning"} title="입금일 · 입금자 · 금액이 같은 입금입니다">{send ? "중복 · 등록" : "중복 · 제외"}</span>
                          <label className="inline-flex items-center gap-1 text-xs"><input type="checkbox" checked={include.has(i)} onChange={() => setInclude((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; })} aria-label={`${r.date} ${krw(r.amount)}원 중복 줄 포함`} /> 포함</label>
                          <span className="text-[11px] text-[var(--admin-text-muted)]">{[mark?.existing ? `등록된 입금 ${mark.existing}건과 같음` : "", mark?.batch ? "앞줄과 같음" : ""].filter(Boolean).join(" · ")}</span>
                        </span>
                      )}</td>
                      <td className="tabular-nums">{r.date || "-"}</td><td>{r.depositor || "-"}</td><td className="num">{r.amount ? krw(r.amount) : "-"}</td><td>{r.bank || "-"}</td><td className="max-w-48 truncate text-xs text-[var(--admin-text-muted)]">{r.memo}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><button type="button" className="btn" disabled={busy || !sending.length} onClick={addPasted}>{busy ? "등록 중…" : `${sending.length}건 등록`}</button>{parsed.some((r) => !r.ok) && <span className="text-xs text-[var(--admin-text-muted)]">읽지 못한 {parsed.filter((r) => !r.ok).length}줄은 빼고 등록합니다.</span>}{dupOut > 0 && <span className="text-xs font-semibold text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 중복 {dupOut}줄은 빼고 등록합니다. 넣으려면 그 줄의 ‘포함’을 고르세요.</span>}</div>
          </div>
        </div>
      )}

      {target && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4" onClick={() => setTarget(null)}>
          <div className="card my-6 w-full max-w-4xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-base font-bold">정산 연결</h3><button type="button" className="btn-ghost" onClick={() => setTarget(null)}>닫기</button></div>
            <div className="rounded-xl bg-[var(--admin-surface-muted)] p-3 text-sm">
              <b>{target.date}</b> · {target.depositor || "입금자 미기재"}{target.bank ? ` · ${target.bank}` : ""} · 입금액 <b>{krw(target.amount)}원</b>
              <div className="mt-1 text-[var(--admin-text-muted)]">연결할 수 있는 금액 <b className="text-[var(--admin-text-strong)]">{krw(remain)}원</b> · 지금 나눈 금액 <b className={allocSum > remain ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}>{krw(allocSum)}원</b> · 남는 금액 {krw(remain - allocSum)}원</div>
            </div>
            <input value={cq} onChange={(e) => setCq(e.target.value)} placeholder="정산번호 · 예약자 · 상품 검색" className="w-full" aria-label="정산 검색" />
            <div className="max-h-[46vh] overflow-auto rounded-xl border border-[var(--admin-border)]">
              <table className="admin-table">
                <thead className="sticky top-0 z-10"><tr><th>정산 · 예약자</th><th>출발일</th><th className="num">판매금액</th><th className="num" title="이 정산이 지금까지 받은 돈">입금액</th><th className="num">미수</th><th className="num w-44">연결할 금액</th></tr></thead>
                <tbody>
                  {list.map((c) => (
                    <tr key={c.id}>
                      <td className="min-w-44 max-w-60"><b className="text-[var(--admin-text-strong)]">{c.code}</b><span className="ml-1.5 text-xs text-[var(--admin-text-muted)]">{c.customerName}</span>{c.hit && <span className="admin-chip admin-chip--success ml-1.5">이름 일치</span>}<span className="block truncate text-xs text-[var(--admin-text-soft)]" title={c.productName}>{c.productName}</span></td>
                      <td className="whitespace-nowrap tabular-nums">{c.departDate.slice(2)}</td>
                      <td className="num">{c.saleAmount ? krw(c.saleAmount) : <span className="text-[var(--admin-text-soft)]" title="판매금액을 아직 적지 않은 정산입니다. 미수는 판매금액을 적은 뒤에 나옵니다.">미입력</span>}</td>
                      <td className="num">{c.paidAmount ? krw(c.paidAmount) : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                      <td className="num">{!c.saleAmount ? null : c.receivable > 0 ? <b className="text-[var(--admin-warning)]">{krw(c.receivable)}</b> : c.receivable < 0 ? <span className="text-[var(--admin-danger)]">과납 {krw(-c.receivable)}</span> : "완납"}</td>
                      <td className="num"><span className="inline-flex items-center gap-1"><input inputMode="numeric" value={alloc[c.id] ?? ""} onChange={(e) => setAlloc({ ...alloc, [c.id]: e.target.value })} className="!h-8 w-24 text-right" placeholder="0" aria-label={`${c.code} 연결 금액`} /><button type="button" className="btn-ghost" onClick={() => fill(c)} title="미수만큼(없으면 남은 금액 전부) 채우기">채우기</button></span></td>
                    </tr>
                  ))}
                  {!list.length && <tr><td colSpan={6} className="py-8 text-center text-[var(--admin-text-muted)]">연결할 정산이 없습니다. 마감된 정산에는 입금을 넣을 수 없습니다.</td></tr>}
                </tbody>
              </table>
            </div>
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex items-center gap-3"><button type="button" className="btn" disabled={busy || allocSum < 1 || allocSum > remain} onClick={match}>{busy ? "연결 중…" : `${krw(allocSum)}원 연결`}</button><span className="text-xs text-[var(--admin-text-muted)]">한 입금을 여러 정산에 나눠 넣을 수 있습니다. 연결하면 정산의 입금 내역에 ‘은행 입금’ 한 줄이 생깁니다.</span></div>
          </div>
        </div>
      )}
    </>
  );
}
