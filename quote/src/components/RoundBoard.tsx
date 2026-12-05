"use client";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import type { ArrangeStatus, RoundNote, StayNote } from "@/types";
import type { RoundRow, StayRow, TripLite } from "@/lib/trips/rounds";
import { ARRANGE_CHIP, ARRANGE_LABEL, ARRANGE_STATUSES, arrangeCounts, arrangeDayLabel, arrangeOf } from "@/lib/trips/labels";
import { dayLabel, md } from "@/lib/period";

/**
 * 라운딩 · 숙박 현황의 표 두 개(RoundBoard · StayBoard).
 * 줄마다 수배 상태(미수배 · 수배 요청 · 수배 확정)를 바로 바꾸고, 티오프 · 메모는 칸을 벗어나면 저장된다.
 * 위쪽의 상태별 건수는 누르면 그 상태의 줄만 보는 필터다. ‘예약 상태’(결제대기 · 예약확정)는 수배 상태와 다른 값이라 따로 보여 준다.
 */
type Note = { teeOff: string; memo: string; arrange: ArrangeStatus; arrangeDate: string };
type SaveState = "saving" | "ok" | "fail";
type ArrangePick = "" | ArrangeStatus;
const EMPTY: Note = { teeOff: "", memo: "", arrange: "none", arrangeDate: "" };
const toNote = (n: RoundNote): Note => ({ teeOff: n.teeOff ?? "", memo: n.memo ?? "", arrange: arrangeOf(n), arrangeDate: n.arrangeDate ?? "" });
const BOOKING: Record<string, [string, string]> = { pending: ["결제대기", "admin-chip admin-chip--warning"], paid: ["결제완료", "admin-chip"], confirmed: ["예약확정", "admin-chip admin-chip--success"] };
const DOT: Record<ArrangeStatus, string> = { none: "bg-[var(--admin-text-soft)]", requested: "bg-[var(--admin-warning)]", confirmed: "bg-[var(--admin-success)]" };

/**
 * 줄마다 적는 값과 저장. 한 줄을 통째로 보내고(티오프 · 메모 · 수배 상태), 같은 줄의 저장은 앞선 저장이 끝난 뒤에 보낸다
 * — 메모 칸을 벗어나며 곧바로 수배 상태를 바꿔도 뒤의 저장이 앞의 값을 되돌리지 않는다.
 */
function useNotes(url: string, notes: RoundNote[], withTee: boolean) {
  const [init] = useState<Record<string, Note>>(() => Object.fromEntries(notes.map((n) => [n.id, toNote(n)])));
  const [val, setVal] = useState(init);
  const [state, setState] = useState<Record<string, SaveState>>({});
  const saved = useRef(init);
  const queue = useRef<Record<string, Promise<void>>>({});
  const get = (id: string): Note => val[id] ?? EMPTY;
  const edit = (id: string, patch: Partial<Note>) => setVal((v) => ({ ...v, [id]: { ...(v[id] ?? EMPTY), ...patch } }));
  function save(id: string, next: Note = get(id)) {
    const run = (queue.current[id] ?? Promise.resolve()).then(async () => {
      const old = saved.current[id] ?? EMPTY;
      if (next.teeOff === old.teeOff && next.memo === old.memo && next.arrange === old.arrange) return;
      setState((x) => ({ ...x, [id]: "saving" }));
      const res = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...(withTee ? { teeOff: next.teeOff } : {}), memo: next.memo, arrangeStatus: next.arrange }) }).catch(() => null);
      const body = res?.ok ? ((await res.json().catch(() => null)) as { note: RoundNote | null } | null) : null;
      if (!body) {
        // 저장하지 못한 수배 상태는 화면에서도 되돌린다(같은 값을 다시 고르면 변경으로 잡히지 않아 다시 보낼 수 없다). 티오프 · 메모는 적은 글을 그대로 두어 다시 저장할 수 있게 한다.
        // 뒤에 기다리는 저장이 있으면 되돌리지 않는다 — 그 저장이 지금 화면의 값을 다시 보낸다
        if (next.arrange !== old.arrange && queue.current[id] === run) setVal((v) => ({ ...v, [id]: { ...(v[id] ?? EMPTY), arrange: old.arrange, arrangeDate: old.arrangeDate } }));
        setState((x) => ({ ...x, [id]: "fail" }));
        return;
      }
      const arrangeDate = body.note?.arrangeDate ?? "";
      saved.current = { ...saved.current, [id]: { ...next, arrangeDate } };
      setVal((v) => ({ ...v, [id]: { ...(v[id] ?? EMPTY), arrangeDate } }));
      setState((x) => ({ ...x, [id]: "ok" }));
    });
    queue.current[id] = run;
  }
  /** 수배 상태는 고르는 즉시 저장한다 */
  const setArrange = (id: string, arrange: ArrangeStatus) => { edit(id, { arrange }); save(id, { ...get(id), arrange }); };
  return { get, edit, save, setArrange, state };
}

/** 수배 상태별 건수 요약 겸 필터 */
function ArrangeFilter({ counts, value, onChange }: { counts: Record<ArrangeStatus, number>; value: ArrangePick; onChange: (v: ArrangePick) => void }) {
  return (
    <div role="group" aria-label="수배 상태로 거르기" className="flex flex-wrap items-center gap-1.5">
      <button type="button" aria-pressed={!value} onClick={() => onChange("")} className={`admin-chip ${value ? "admin-chip--gray" : ""}`}>전체 <span className="tabular-nums opacity-70">{counts.none + counts.requested + counts.confirmed}</span></button>
      {ARRANGE_STATUSES.map((s) => (
        <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(value === s ? "" : s)} className={`admin-chip ${value === s ? "" : "admin-chip--gray"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${DOT[s]}`} aria-hidden />{ARRANGE_LABEL[s]} <span className="tabular-nums opacity-70">{counts[s]}</span>
        </button>
      ))}
    </div>
  );
}
/** 줄의 수배 상태: 고르면 바로 저장하고, 바꾼 날을 아래에 작게 보여 준다 */
function ArrangeCell({ note, label, onChange }: { note: Note; label: string; onChange: (v: ArrangeStatus) => void }) {
  const day = arrangeDayLabel(note.arrange, note.arrangeDate);
  return (
    <td className="whitespace-nowrap">
      <select value={note.arrange} onChange={(e) => onChange(e.target.value as ArrangeStatus)} aria-label={label} className={`!h-8 !rounded-full !border-0 !py-0 !pl-3 !pr-7 text-xs font-bold ${ARRANGE_CHIP[note.arrange]}`}>{ARRANGE_STATUSES.map((s) => <option key={s} value={s}>{ARRANGE_LABEL[s]}</option>)}</select>
      {day && <span className="mt-0.5 block pl-3 text-xs tabular-nums text-[var(--admin-text-soft)]">{day}</span>}
    </td>
  );
}
function MemoCell({ note, trip, state, placeholder, label, onEdit, onBlur }: { note: Note; trip: TripLite; state?: SaveState; placeholder: string; label: string; onEdit: (v: string) => void; onBlur: () => void }) {
  return (
    <td className="min-w-48">
      <input value={note.memo} onChange={(e) => onEdit(e.target.value)} onBlur={onBlur} maxLength={300} placeholder={placeholder} className="!h-8 w-full" aria-label={label} />
      {trip.requestNote && <span className="mt-0.5 block text-xs text-[var(--admin-text-muted)]" title={trip.requestNote}>요청: {trip.requestNote.slice(0, 60)}</span>}
      {state && <span role="status" className={`text-xs ${state === "fail" ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-soft)]"}`}>{state === "saving" ? "저장 중…" : state === "ok" ? "저장됨" : "저장 실패"}</span>}
    </td>
  );
}
/** 예약자 · 인원 · 일정/상품 · 예약 상태 — 두 표가 같은 칸을 쓴다 */
const Who = ({ trip }: { trip: TripLite }) => <td className="whitespace-nowrap"><Link href={trip.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{trip.customerName || "(이름 없음)"}</Link><span className="block text-xs text-[var(--admin-text-soft)]">{trip.code}</span></td>;
const TripCell = ({ trip }: { trip: TripLite }) => <td className="min-w-44"><span className="tabular-nums text-[var(--admin-text-muted)]">{md(trip.departDate)} ~ {md(trip.returnDate)}</span><span className="block max-w-56 truncate text-xs text-[var(--admin-text-soft)]" title={trip.productName}>{trip.productName}</span></td>;
const BookingCell = ({ trip }: { trip: TripLite }) => { const st = BOOKING[trip.status] ?? [trip.status, "admin-chip admin-chip--gray"]; return <td className="whitespace-nowrap"><span className={st[1]}>{st[0]}</span></td>; };
const hit = (q: string, values: string[]) => { const s = q.trim().toLowerCase(); return !s || values.some((v) => v.toLowerCase().includes(s)); };
const countBy = (names: string[]) => { const m = new Map<string, number>(); for (const n of names) m.set(n, (m.get(n) ?? 0) + 1); return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ko")); };

/** 일자별 라운딩: 날짜·골프장별 예약 조와 티오프 · 수배 상태 · 메모 */
export default function RoundBoard({ rounds, notes }: { rounds: RoundRow[]; notes: RoundNote[] }) {
  const [course, setCourse] = useState("");
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<ArrangePick>("");
  const { get, edit, save, setArrange, state } = useNotes("/api/rounds/notes", notes, true);
  const courses = useMemo(() => countBy(rounds.map((r) => r.courseName)), [rounds]);
  const base = useMemo(() => rounds.filter((r) => (!course || r.courseName === course) && hit(q, [r.courseName, r.trip.customerName, r.trip.code, r.trip.productName])), [rounds, course, q]);
  const counts = arrangeCounts(base.map((r) => get(r.id).arrange));
  const shown = pick ? base.filter((r) => get(r.id).arrange === pick) : base;
  const people = shown.reduce((a, r) => a + r.trip.people, 0);
  return (
    <section className="admin-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
        <select value={course} onChange={(e) => setCourse(e.target.value)} aria-label="골프장"><option value="">골프장 전체</option>{courses.map(([c, k]) => <option key={c} value={c}>{c} ({k})</option>)}</select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예약자 · 상품 검색" className="w-52" aria-label="검색" />
        <ArrangeFilter counts={counts} value={pick} onChange={setPick} />
        <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length}</b>조 · <b className="text-[var(--admin-text-strong)]">{people}</b>명</span>
      </div>
      <div className="max-h-[70vh] overflow-auto">
        <table className="admin-table min-w-[1240px]">
          <thead className="sticky top-0 z-10"><tr><th>라운딩일</th><th>골프장</th><th>홀 · 방식</th><th>티오프</th><th>수배 상태</th><th>예약자</th><th className="num">인원</th><th>메모(수배 · 요청)</th><th>일정 · 상품</th><th>예약 상태</th></tr></thead>
          <tbody>
            {shown.map((r, i) => { const first = i === 0 || shown[i - 1].date !== r.date; const n = get(r.id), who = `${r.trip.customerName} ${r.date}`; return (
              <tr key={r.id} className={first ? "border-t-2 border-[var(--admin-border)]" : ""}>
                <td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{first ? dayLabel(r.date) : <span className="font-normal text-[var(--admin-text-soft)]">〃</span>}</td>
                <td className="min-w-40 font-semibold text-[var(--admin-text-strong)]">{r.courseName}</td>
                <td className="whitespace-nowrap">{r.holes}H{r.style ? <span className="ml-1 text-xs text-[var(--admin-text-muted)]">{r.style}</span> : null}</td>
                <td><input type="time" value={n.teeOff} onChange={(e) => edit(r.id, { teeOff: e.target.value })} onBlur={() => save(r.id)} className="!h-8 w-28" aria-label={`${who} 티오프`} /></td>
                <ArrangeCell note={n} label={`${who} ${r.courseName} 수배 상태`} onChange={(v) => setArrange(r.id, v)} />
                <Who trip={r.trip} />
                <td className="num">{r.trip.people}</td>
                <MemoCell note={n} trip={r.trip} state={state[r.id]} placeholder="카트 · 캐디 · 식사 등" label={`${who} 메모`} onEdit={(memo) => edit(r.id, { memo })} onBlur={() => save(r.id)} />
                <TripCell trip={r.trip} />
                <BookingCell trip={r.trip} />
              </tr>
            ); })}
            {!shown.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">{rounds.length ? "조건에 맞는 라운딩이 없습니다." : "이 기간에 잡힌 라운딩이 없습니다."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 호텔 숙박: 체크인 순 예약별 숙박과 수배 상태 · 메모(호텔 예약번호 · 객실 타입 등) */
export function StayBoard({ stays, notes }: { stays: StayRow[]; notes: StayNote[] }) {
  const [hotel, setHotel] = useState("");
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<ArrangePick>("");
  const { get, edit, save, setArrange, state } = useNotes("/api/rounds/stays", notes, false);
  const hotels = useMemo(() => countBy(stays.map((s) => s.hotelName)), [stays]);
  const base = useMemo(() => stays.filter((s) => (!hotel || s.hotelName === hotel) && hit(q, [s.hotelName, s.trip.customerName, s.trip.code, s.trip.productName])), [stays, hotel, q]);
  const counts = arrangeCounts(base.map((s) => get(s.id).arrange));
  const shown = pick ? base.filter((s) => get(s.id).arrange === pick) : base;
  const people = shown.reduce((a, s) => a + s.trip.people, 0);
  return (
    <section className="admin-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3">
        <select value={hotel} onChange={(e) => setHotel(e.target.value)} aria-label="호텔"><option value="">호텔 전체</option>{hotels.map(([h, k]) => <option key={h} value={h}>{h} ({k})</option>)}</select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="예약자 · 상품 검색" className="w-52" aria-label="검색" />
        <ArrangeFilter counts={counts} value={pick} onChange={setPick} />
        <span className="ml-auto text-sm text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{shown.length}</b>건 · <b className="text-[var(--admin-text-strong)]">{people}</b>명</span>
      </div>
      <div className="max-h-[70vh] overflow-auto">
        <table className="admin-table min-w-[1200px]">
          <thead className="sticky top-0 z-10"><tr><th>체크인</th><th>체크아웃</th><th className="num">박</th><th>호텔</th><th>수배 상태</th><th>예약자</th><th className="num">인원</th><th>메모(예약번호 · 객실)</th><th>일정 · 상품</th><th>예약 상태</th></tr></thead>
          <tbody>
            {shown.map((s) => { const n = get(s.id), who = `${s.trip.customerName} ${s.checkIn}`; return (
              <tr key={s.id}>
                <td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{dayLabel(s.checkIn)}</td>
                <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{dayLabel(s.checkOut)}</td>
                <td className="num">{s.nights}</td>
                <td className="min-w-44 font-semibold text-[var(--admin-text-strong)]">{s.hotelName}</td>
                <ArrangeCell note={n} label={`${who} ${s.hotelName} 수배 상태`} onChange={(v) => setArrange(s.id, v)} />
                <Who trip={s.trip} />
                <td className="num">{s.trip.people}</td>
                <MemoCell note={n} trip={s.trip} state={state[s.id]} placeholder="호텔 예약번호 · 객실 타입 등" label={`${who} 메모`} onEdit={(memo) => edit(s.id, { memo })} onBlur={() => save(s.id)} />
                <TripCell trip={s.trip} />
                <BookingCell trip={s.trip} />
              </tr>
            ); })}
            {!shown.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">{stays.length ? "조건에 맞는 숙박이 없습니다." : "이 기간에 잡힌 숙박이 없습니다."}</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}
