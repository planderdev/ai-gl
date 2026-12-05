"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import type { Settlement } from "@/types";
import { CATEGORY_LABEL, STAGE_LABEL, STAGES, stageOf, sumOf, totalsOf, type SettlementStage } from "@/lib/settlements/calc";
import { krw, pct } from "@/lib/format";
import { whoCan } from "@/lib/auth/roles";

/** 정산 현황: 예약(행사)별 판매·입금·지급 항목 합계와 수익. 조건으로 좁히고, 여러 건을 한 번에 확정·마감한다 */
export type ProductOption = { id: string; name: string; region: string; group: string; dateFrom: string; dateTo: string; nights: number; land: boolean };
type Filters = { q: string; stage: string; month: string; region: string; flag: "" | "receivable" | "unpaid" };
const NONE: Filters = { q: "", stage: "", month: "", region: "", flag: "" };
export const STAGE_CHIP: Record<SettlementStage, string> = { open: "admin-chip admin-chip--warning", confirmed: "admin-chip", closed: "admin-chip admin-chip--gray" };
const monthLabel = (ym: string) => `${ym.slice(2, 4)}년 ${Number(ym.slice(5, 7))}월`;
const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const Field = ({ label, children, wide, hint }: { label: string; children: React.ReactNode; wide?: boolean; hint?: React.ReactNode }) => (<label className={`block text-sm ${wide ? "md:col-span-2" : ""}`}><span className="admin-label mb-1 block">{label}{hint && <span className="admin-help ml-1.5">{hint}</span>}</span>{children}</label>);

type Draft = { productId: string; productName: string; region: string; nights: string; departDate: string; people: string; customerName: string; saleAmount: string; paidAmount: string; paidDate: string; manager: string; memo: string };
type Preview = { salePerPerson: number; cost?: number; costPerPerson?: number; lineCount: number; inRange: boolean; dateFrom: string; dateTo: string; returnDate: string; airMissing: boolean };
const num = (v: string) => Number(v.replace(/[^\d.-]/g, "")) || 0;

/**
 * canStage: 이 계정의 역할로 확정·마감(취소 포함)을 할 수 있는지(서버도 같은 검사를 한다).
 * canProfit: 건별 경비(구분별 · 총경비)와 수익을 볼 수 있는지(`profit.view`). 없으면 그 열과 등록 창의 원가 합계를 보여 주지 않는다(엑셀 · 미리 보기 API 도 같은 기준으로 뺀다).
 */
export default function SettlementBoard({ items, products, today, user, cancelled, managers = [], canStage, canProfit }: { items: Settlement[]; products: ProductOption[]; today: string; user: string; cancelled: string[]; managers?: string[]; canStage: boolean; canProfit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState<Filters>(NONE);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [fetched, setFetched] = useState<{ key: string; data: Preview | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const rows = useMemo(() => items.map((s) => ({ s, t: totalsOf(s), stage: stageOf(s) as SettlementStage })), [items]);
  const months = useMemo(() => [...new Set(items.map((s) => s.departDate.slice(0, 7)))].sort().reverse(), [items]);
  const regions = useMemo(() => [...new Set(items.map((s) => s.region).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko")), [items]);
  const cancelledSet = useMemo(() => new Set(cancelled), [cancelled]);
  const shown = useMemo(() => rows.filter(({ s, t, stage }) => {
    if (f.stage && stage !== f.stage) return false;
    if (f.month && !s.departDate.startsWith(f.month)) return false;
    if (f.region && s.region !== f.region) return false;
    if (f.flag === "receivable" && t.receivable <= 0) return false;
    if (f.flag === "unpaid" && t.unpaid <= 0) return false;
    const q = f.q.trim().toLowerCase();
    return !q || [s.code, s.customerName, s.productName, s.region, s.manager ?? "", s.memo ?? ""].some((v) => v.toLowerCase().includes(q));
  }), [rows, f]);
  const total = useMemo(() => sumOf("합계", shown.map((r) => r.s)), [shown]);
  const filtered = JSON.stringify(f) !== JSON.stringify(NONE);
  const shownIds = shown.map((r) => r.s.id);
  const allPicked = shownIds.length > 0 && shownIds.every((id) => picked.has(id));
  const pickedShown = shownIds.filter((id) => picked.has(id));

  // 등록 창: 원가표·출발일·인원이 정해지면 그 날의 원가와 판매가를 미리 본다(지금 조건으로 받아 온 값만 쓴다)
  const pv = draft && draft.productId && /^\d{4}-\d{2}-\d{2}$/.test(draft.departDate) ? `${draft.productId}|${draft.departDate}|${Math.max(1, Math.round(num(draft.people)))}` : "";
  useEffect(() => {
    if (!pv) return;
    const [productId, date, people] = pv.split("|");
    const ctl = new AbortController();
    fetch(`/api/settlements/preview?productId=${encodeURIComponent(productId)}&date=${date}&people=${people}`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null)).then((data) => setFetched({ key: pv, data })).catch(() => {});
    return () => ctl.abort();
  }, [pv]);
  const preview = pv && fetched?.key === pv ? fetched.data : null;

  const openNew = () => { setErr(""); setDraft({ productId: (products.find((p) => p.dateTo >= today) ?? products[0])?.id ?? "", productName: "", region: "", nights: "3", departDate: "", people: "4", customerName: "", saleAmount: "", paidAmount: "", paidDate: today, manager: user, memo: "" }); };
  const D = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setDraft((d) => (d ? { ...d, [k]: e.target.value } : d));
  const product = products.find((p) => p.id === draft?.productId);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true); setErr("");
    const people = Math.max(1, Math.round(num(draft.people)));
    const body = {
      customerName: draft.customerName.trim(), departDate: draft.departDate, people,
      ...(draft.productId ? { productId: draft.productId } : { productName: draft.productName.trim(), region: draft.region.trim(), nights: Math.round(num(draft.nights)) }),
      ...(draft.saleAmount.trim() ? { saleAmount: num(draft.saleAmount) } : {}),
      ...(num(draft.paidAmount) > 0 ? { paidAmount: num(draft.paidAmount), paidDate: draft.paidDate || today } : {}),
      ...(draft.manager.trim() ? { manager: draft.manager.trim() } : {}), ...(draft.memo.trim() ? { memo: draft.memo.trim() } : {}),
    };
    const res = await fetch("/api/settlements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(j.error === "validation_error" ? (j.issues?.[0]?.message ?? "입력값을 확인하세요") : j.error ?? res.statusText); return; }
    router.push(`/settlements/${j.id}`);
  }

  async function stage(action: "confirm" | "unconfirm" | "close" | "reopen", label: string) {
    if (!pickedShown.length) return;
    // 정산 상세에서 한 건씩 넘길 때와 같은 확인: 빈 정산을 확정하거나 미수 · 미지급이 남은 정산을 마감하려 하면 알려 주고 다시 묻는다
    const chosen = rows.filter((r) => picked.has(r.s.id) && shownIds.includes(r.s.id));
    const empty = action === "confirm" ? chosen.filter((r) => r.stage === "open" && !r.s.lines.length) : [];
    const owing = action === "close" ? chosen.filter((r) => r.stage !== "closed" && (r.t.receivable > 0 || r.t.unpaid > 0)) : [];
    const warn = empty.length ? `\n\n지급 항목이 한 줄도 없는 정산이 ${empty.length}건 있습니다(${empty.slice(0, 3).map((r) => r.s.code).join(", ")}${empty.length > 3 ? " 외" : ""}).`
      : owing.length ? `\n\n미수금이나 미지급이 남은 정산이 ${owing.length}건 있습니다(${owing.slice(0, 3).map((r) => r.s.code).join(", ")}${owing.length > 3 ? " 외" : ""}). 미수 ${krw(owing.reduce((a, r) => a + Math.max(0, r.t.receivable), 0))}원 · 미지급 ${krw(owing.reduce((a, r) => a + r.t.unpaid, 0))}원` : "";
    if (!confirm(`고른 ${pickedShown.length}건을 ${label} 처리할까요?${warn}${warn ? "\n그래도 진행할까요?" : ""}`)) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/settlements/stage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: pickedShown, action }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setNote(res.ok ? `${label}: ${j.updated}건 처리${j.skipped ? ` · ${j.skipped}건은 이미 그 단계이거나 순서가 맞지 않아 건너뜀` : ""}` : `실패: ${j.error ?? res.statusText}`);
    if (res.ok) { setPicked(new Set()); start(() => router.refresh()); }
  }
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((x) => ({ ...x, [k]: x[k] === v ? NONE[k] : v }));

  const grouped = useMemo(() => { const by = new Map<string, ProductOption[]>(); for (const p of products) { const k = `${p.region} › ${p.group}`; by.set(k, [...(by.get(k) ?? []), p]); } return [...by.entries()]; }, [products]);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="admin-btn admin-btn--primary" onClick={openNew}><i className="ri-add-line" /> 정산 등록</button>
        <a href={`/api/settlements/export${f.month ? `?month=${f.month}` : ""}`} download className="admin-btn admin-btn--light"><i className="ri-file-excel-2-line" /> 엑셀 내려받기{f.month ? ` (${monthLabel(f.month)})` : ""}</a>
        {pending && <span className="text-xs text-[var(--admin-text-soft)]">새로 고치는 중…</span>}
        {note && <span className="text-sm text-[var(--admin-text-muted)]">{note}</span>}
      </div>

      <section className="admin-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="예약자 · 상품 · 정산번호 검색" className="w-56" aria-label="검색" />
          <select value={f.stage} onChange={(e) => setF({ ...f, stage: e.target.value })} aria-label="단계"><option value="">단계 전체</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</select>
          <select value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} aria-label="출발 달"><option value="">출발 달 전체</option>{months.map((m) => <option key={m} value={m}>{monthLabel(m)} 출발</option>)}</select>
          <select value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} aria-label="지역"><option value="">지역 전체</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select>
          <button type="button" className={`admin-chip ${f.flag === "receivable" ? "" : "admin-chip--gray"}`} onClick={() => set("flag", "receivable")} aria-pressed={f.flag === "receivable"}>미수금 있음</button>
          <button type="button" className={`admin-chip ${f.flag === "unpaid" ? "" : "admin-chip--gray"}`} onClick={() => set("flag", "unpaid")} aria-pressed={f.flag === "unpaid"}>미지급 있음</button>
          {filtered && <button type="button" className="btn-ghost" onClick={() => setF(NONE)}><i className="ri-close-line" /> 조건 지우기</button>}
          <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length.toLocaleString()}</b>건{filtered ? ` / 전체 ${rows.length.toLocaleString()}건` : ""}</span>
        </div>
        {pickedShown.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] bg-[var(--admin-primary-soft)] px-3 py-2 text-sm">
            <b>{pickedShown.length}건 선택</b>
            {canStage ? <>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => stage("confirm", "정산확정")}><i className="ri-check-line" /> 정산확정</button>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => stage("unconfirm", "확정취소")}>확정취소</button>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => stage("close", "정산마감")}><i className="ri-lock-line" /> 정산마감</button>
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => stage("reopen", "마감취소")}>마감취소</button>
            </> : <span className="text-xs text-[var(--admin-text-muted)]"><i className="ri-lock-line" /> {whoCan("settlement.stage")}</span>}
            <button type="button" className="btn-ghost ml-auto" onClick={() => setPicked(new Set())}>선택 풀기</button>
          </div>
        )}
        <div className="max-h-[72vh] overflow-auto">
          <table className={`admin-table ${canProfit ? "min-w-[1500px]" : "min-w-[980px]"}`}>
            <thead className="sticky top-0 z-10">
              <tr>
                <th className="w-10"><input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? new Set() : new Set(shownIds))} aria-label="모두 고르기" /></th>
                <th>단계</th><th>출발 ~ 도착</th><th>정산번호</th><th>상품 · 예약자</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">입금 · 미수</th>
                {canProfit && <><th className="num">{CATEGORY_LABEL.air}</th><th className="num">{CATEGORY_LABEL.hotel}</th><th className="num">{CATEGORY_LABEL.golf}</th><th className="num">{CATEGORY_LABEL.vehicle}</th><th className="num">{CATEGORY_LABEL.meal}</th><th className="num">보험·기타</th>
                <th className="num">총경비</th><th className="num">수익</th></>}<th className="num">지급</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ s, t, stage: st }) => (
                <tr key={s.id}>
                  <td><input type="checkbox" checked={picked.has(s.id)} onChange={() => toggle(s.id)} aria-label={`${s.code} 고르기`} /></td>
                  <td className="whitespace-nowrap"><span className={STAGE_CHIP[st]}>{STAGE_LABEL[st]}</span></td>
                  <td className="whitespace-nowrap tabular-nums"><span className="text-[var(--admin-text-strong)]">{s.departDate.slice(2)}</span><span className="text-[var(--admin-text-soft)]"> ~ {md(s.returnDate)}</span></td>
                  <td className="whitespace-nowrap"><Link href={`/settlements/${s.id}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{s.code}</Link></td>
                  <td className="min-w-64 max-w-96">
                    <Link href={`/settlements/${s.id}`} className="block truncate font-semibold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]" title={s.productName}>{s.productName || "(상품명 없음)"}</Link>
                    <span className="text-xs text-[var(--admin-text-muted)]">{s.customerName}{s.region ? ` · ${s.region}` : ""}{s.manager ? ` · 담당 ${s.manager}` : ""}</span>
                    {s.bookingId && <span className={`admin-chip ml-1.5 !min-h-5 !px-1.5 !text-[11px] ${cancelledSet.has(s.bookingId) ? "admin-chip--danger" : "admin-chip--gray"}`} title={`고객 사이트 예약 ${s.bookingId}`}>{cancelledSet.has(s.bookingId) ? "예약 취소됨" : "온라인 예약"}</span>}
                  </td>
                  <td className="num">{s.people}</td>
                  <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(s.saleAmount)}</td>
                  <td className="num whitespace-nowrap">{krw(s.paidAmount)}{t.receivable > 0 ? <span className="block text-xs font-bold text-[var(--admin-danger)]">미수 {krw(t.receivable)}</span> : t.receivable < 0 ? <span className="block text-xs text-[var(--admin-warning)]">초과 {krw(-t.receivable)}</span> : s.saleAmount > 0 ? <span className="block text-xs text-[var(--admin-success)]">완납</span> : null}</td>
                  {canProfit && <><td className="num">{krw(t.byCategory.air)}</td><td className="num">{krw(t.byCategory.hotel)}</td><td className="num">{krw(t.byCategory.golf)}</td><td className="num">{krw(t.byCategory.vehicle)}</td><td className="num">{krw(t.byCategory.meal)}</td><td className="num">{krw(t.byCategory.insurance + t.byCategory.etc)}</td>
                  <td className="num font-semibold">{krw(t.cost)}</td>
                  <td className="num whitespace-nowrap"><b className={t.profit < 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}>{krw(t.profit)}</b>{t.profitRate != null && <span className="block text-xs text-[var(--admin-text-muted)]">{(t.profitRate * 100).toFixed(1)}%</span>}</td></>}
                  <td className="num whitespace-nowrap">{t.payLines ? <><span className={t.paidLines === t.payLines ? "text-[var(--admin-success)]" : ""}>{t.paidLines}/{t.payLines}</span>{t.unpaid > 0 && <span className="block text-xs text-[var(--admin-text-muted)]">미지급 {krw(t.unpaid)}</span>}</> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={canProfit ? 17 : 9} className="py-10 text-center text-[var(--admin-text-muted)]">{rows.length ? "조건에 맞는 정산이 없습니다." : "아직 정산이 없습니다. 정산 등록을 눌러 원가표와 출발일을 고르면 그 날의 원가가 지급 항목으로 들어옵니다."}</td></tr>}
            </tbody>
            {shown.length > 0 && (
              <tfoot>
                <tr className="bg-[var(--admin-surface-muted)] font-bold">
                  <td colSpan={5} className="px-3.5 py-3 text-sm">합계 {total.count}건</td><td className="num px-3.5">{total.people}</td><td className="num px-3.5">{krw(total.sale)}</td>
                  <td className="num whitespace-nowrap px-3.5">{krw(total.paidIn)}{total.receivable > 0 && <span className="block text-xs text-[var(--admin-danger)]">미수 {krw(total.receivable)}</span>}</td>
                  {canProfit && <><td className="num px-3.5">{krw(total.byCategory.air)}</td><td className="num px-3.5">{krw(total.byCategory.hotel)}</td><td className="num px-3.5">{krw(total.byCategory.golf)}</td><td className="num px-3.5">{krw(total.byCategory.vehicle)}</td><td className="num px-3.5">{krw(total.byCategory.meal)}</td><td className="num px-3.5">{krw(total.byCategory.insurance + total.byCategory.etc)}</td>
                  <td className="num px-3.5">{krw(total.cost)}</td><td className="num whitespace-nowrap px-3.5">{krw(total.profit)}{total.profitRate != null && <span className="block text-xs font-normal text-[var(--admin-text-muted)]">{(total.profitRate * 100).toFixed(1)}%</span>}</td></>}
                  <td className="num whitespace-nowrap px-3.5 text-xs font-normal">{total.unpaid > 0 ? `미지급 ${krw(total.unpaid)}` : ""}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {draft && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-auto bg-black/30 p-4" onClick={() => setDraft(null)}>
          <form onSubmit={create} className="card my-6 w-full max-w-2xl space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between"><h3 className="text-base font-bold">정산 등록</h3><button type="button" className="btn-ghost" onClick={() => setDraft(null)}>닫기</button></div>
            <p className="text-xs text-[var(--admin-text-muted)]">예약 한 건이 정산 한 건입니다. 원가표와 출발일을 고르면 그 날의 호텔·골프·차량·식비·항공 원가가 지급 항목으로 들어오고, 등록 뒤에 실제 금액으로 고칠 수 있습니다.</p>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="원가표" wide>
                <select value={draft.productId} onChange={D("productId")} className="w-full">
                  {grouped.map(([g, list]) => <optgroup key={g} label={g}>{list.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.land ? "현지착" : "항공 포함"})</option>)}</optgroup>)}
                  <option value="">원가표 없이 직접 등록</option>
                </select>
              </Field>
              {!draft.productId && <>
                <Field label="상품명" wide><input required value={draft.productName} onChange={D("productName")} className="w-full" placeholder="가고시마 3박4일 54홀" /></Field>
                <Field label="지역"><input value={draft.region} onChange={D("region")} className="w-full" placeholder="가고시마" /></Field>
                <Field label="박수"><input type="number" min={0} max={60} value={draft.nights} onChange={D("nights")} className="w-full" /></Field>
              </>}
              <Field label="출발일" hint={product ? `원가표 기간 ${product.dateFrom.slice(2)} ~ ${product.dateTo.slice(2)}` : undefined}><input type="date" required value={draft.departDate} onChange={D("departDate")} className="w-full" /></Field>
              <Field label="인원"><input type="number" required min={1} max={999} value={draft.people} onChange={D("people")} className="w-full" /></Field>
              <Field label="예약자"><input required value={draft.customerName} onChange={D("customerName")} className="w-full" placeholder="대표 예약자 이름" /></Field>
              <Field label="담당자"><input list="stl-new-managers" value={draft.manager} onChange={D("manager")} className="w-full" /><datalist id="stl-new-managers">{managers.map((x) => <option key={x} value={x} />)}</datalist></Field>
              <Field label="판매금액(총액)" hint={preview ? `비우면 ${krw(preview.salePerPerson)} × ${Math.max(1, Math.round(num(draft.people)))}명` : "원"}><input inputMode="numeric" value={draft.saleAmount} onChange={D("saleAmount")} className="w-full" placeholder={preview ? krw(preview.salePerPerson * Math.max(1, Math.round(num(draft.people)))) : "3,396,000"} /></Field>
              <Field label="받은 금액" hint="계약금 등, 선택"><div className="flex gap-2"><input inputMode="numeric" value={draft.paidAmount} onChange={D("paidAmount")} className="w-full" placeholder="0" /><input type="date" value={draft.paidDate} onChange={D("paidDate")} aria-label="입금일" /></div></Field>
              <Field label="메모" wide><textarea rows={2} value={draft.memo} onChange={D("memo")} className="w-full" /></Field>
            </div>
            {draft.productId && preview && (
              <div className="rounded-xl bg-[var(--admin-surface-muted)] p-3 text-sm">
                <b>{draft.departDate} 출발 원가</b> · {draft.departDate} ~ {preview.returnDate}
                <div className="mt-1 text-[var(--admin-text-muted)]">지급 항목 {preview.lineCount}줄{preview.cost != null && preview.costPerPerson != null && <> · 원가 합계 <b className="text-[var(--admin-text-strong)]">{krw(preview.cost)}원</b> (1인 {krw(preview.costPerPerson)}원)</>} · 원가표 판매가 1인 <b className="text-[var(--admin-text-strong)]">{preview.salePerPerson ? `${krw(preview.salePerPerson)}원` : "없음"}</b>{preview.salePerPerson > 0 && preview.cost != null && preview.costPerPerson != null && preview.cost > 0 ? ` · 예상 수익률 ${pct(1 - preview.costPerPerson / preview.salePerPerson)}` : ""}</div>
                {!preview.inRange && <p className="mt-1 text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 원가표 출발 기간({preview.dateFrom} ~ {preview.dateTo}) 밖의 날짜입니다. 요금은 그 날짜 기준으로 계산하지만 맞는지 확인하세요.</p>}
                {preview.airMissing && <p className="mt-1 text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 이 날짜의 항공 운임이 아직 없어 항공비는 0원으로 들어갑니다. 등록 뒤에 금액을 넣으세요.</p>}
              </div>
            )}
            {err && <p className="text-sm text-red-600">{err}</p>}
            <div className="flex items-center gap-2"><button className="btn" disabled={busy}>{busy ? "등록 중…" : "등록하고 항목 보기"}</button></div>
          </form>
        </div>
      )}
    </>
  );
}
