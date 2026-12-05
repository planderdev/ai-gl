"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { RoundNote } from "@/types";
import type { RoundRow } from "@/lib/trips/rounds";
import { dayLabel, md } from "@/lib/period";

/** 일자별 라운딩 현황: 날짜·골프장별 예약 조와 티오프·메모. 티오프와 메모는 칸을 벗어나면 저장된다 */
type Note = { teeOff: string; memo: string };
const STATUS: Record<string, [string, string]> = { pending: ["결제대기", "admin-chip admin-chip--warning"], paid: ["결제완료", "admin-chip"], confirmed: ["예약확정", "admin-chip admin-chip--success"] };

export default function RoundBoard({ rounds, notes }: { rounds: RoundRow[]; notes: RoundNote[] }) {
  const [course, setCourse] = useState("");
  const [q, setQ] = useState("");
  const [val, setVal] = useState<Record<string, Note>>(() => Object.fromEntries(notes.map((n) => [n.id, { teeOff: n.teeOff ?? "", memo: n.memo ?? "" }])));
  const [saved, setSaved] = useState<Record<string, Note>>(val);
  const [state, setState] = useState<Record<string, "saving" | "ok" | "fail">>({});
  const courses = useMemo(() => { const m = new Map<string, number>(); for (const r of rounds) m.set(r.courseName, (m.get(r.courseName) ?? 0) + 1); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ko")); }, [rounds]);
  const shown = useMemo(() => { const s = q.trim().toLowerCase(); return rounds.filter((r) => (!course || r.courseName === course) && (!s || [r.courseName, r.trip.customerName, r.trip.code, r.trip.productName].some((v) => v.toLowerCase().includes(s)))); }, [rounds, course, q]);
  const people = shown.reduce((a, r) => a + r.trip.people, 0);
  const get = (id: string): Note => val[id] ?? { teeOff: "", memo: "" };
  const edit = (id: string, patch: Partial<Note>) => setVal((v) => ({ ...v, [id]: { ...(v[id] ?? { teeOff: "", memo: "" }), ...patch } }));
  async function save(id: string) {
    const cur = get(id), old = saved[id] ?? { teeOff: "", memo: "" };
    if (cur.teeOff === old.teeOff && cur.memo === old.memo) return;
    setState((x) => ({ ...x, [id]: "saving" }));
    const res = await fetch("/api/rounds/notes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, teeOff: cur.teeOff, memo: cur.memo }) }).catch(() => null);
    setState((x) => ({ ...x, [id]: res?.ok ? "ok" : "fail" }));
    if (res?.ok) setSaved((x) => ({ ...x, [id]: cur }));
  }
  return (
    <section className="admin-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
        <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label="골프장"><option value="">골프장 전체</option>{courses.map(([c, k]) => <option key={c} value={c}>{c} ({k})</option>)}</select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예약자 · 상품 검색" className="w-52" aria-label="검색" />
        <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length}</b>조 · <b className="text-[var(--admin-text-strong)]">{people}</b>명</span>
      </div>
      <div className="max-h-[70vh] overflow-auto">
        <table className="admin-table min-w-[1180px]">
          <thead className="sticky top-0 z-10"><tr><th>라운딩일</th><th>골프장</th><th>홀 · 방식</th><th>티오프</th><th>예약자</th><th className="num">인원</th><th>메모(수배 · 요청)</th><th>일정 · 상품</th><th>상태</th></tr></thead>
          <tbody>
            {shown.map((r, i) => { const first = i === 0 || shown[i - 1].date !== r.date; const n = get(r.id), st = STATUS[r.trip.status] ?? [r.trip.status, "admin-chip admin-chip--gray"]; return (
              <tr key={r.id} className={first ? "border-t-2 border-[var(--admin-border)]" : ""}>
                <td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{first ? dayLabel(r.date) : <span className="font-normal text-[var(--admin-text-soft)]">〃</span>}</td>
                <td className="min-w-40 font-semibold text-[var(--admin-text-strong)]">{r.courseName}</td>
                <td className="whitespace-nowrap">{r.holes}H{r.style ? <span className="ml-1 text-xs text-[var(--admin-text-muted)]">{r.style}</span> : null}</td>
                <td><input type="time" value={n.teeOff} onChange={(e) => edit(r.id, { teeOff: e.target.value })} onBlur={() => save(r.id)} className="!h-8 w-28" aria-label={`${r.trip.customerName} ${r.date} 티오프`} /></td>
                <td className="whitespace-nowrap"><Link href={r.trip.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{r.trip.customerName || "(이름 없음)"}</Link><span className="block text-xs text-[var(--admin-text-soft)]">{r.trip.code}</span></td>
                <td className="num">{r.trip.people}</td>
                <td className="min-w-56"><input value={n.memo} onChange={(e) => edit(r.id, { memo: e.target.value })} onBlur={() => save(r.id)} maxLength={300} placeholder="카트 · 캐디 · 식사 등" className="!h-8 w-full" aria-label={`${r.trip.customerName} ${r.date} 메모`} />{r.trip.requestNote && <span className="mt-0.5 block text-xs text-[var(--admin-text-muted)]" title={r.trip.requestNote}>요청: {r.trip.requestNote.slice(0, 60)}</span>}{state[r.id] && <span className={`text-xs ${state[r.id] === "fail" ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-soft)]"}`}>{state[r.id] === "saving" ? "저장 중…" : state[r.id] === "ok" ? "저장됨" : "저장 실패"}</span>}</td>
                <td className="min-w-52 max-w-80"><span className="tabular-nums text-[var(--admin-text-muted)]">{md(r.trip.departDate)} ~ {md(r.trip.returnDate)}</span><span className="block truncate text-xs text-[var(--admin-text-soft)]" title={r.trip.productName}>{r.trip.productName}</span></td>
                <td className="whitespace-nowrap"><span className={st[1]}>{st[0]}</span></td>
              </tr>
            ); })}
            {!shown.length && <tr><td colSpan={9} className="py-10 text-center text-[var(--admin-text-muted)]">{rounds.length ? "조건에 맞는 라운딩이 없습니다." : "이 기간에 잡힌 라운딩이 없습니다."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
