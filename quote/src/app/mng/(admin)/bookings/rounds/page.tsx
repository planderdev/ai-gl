import Link from "next/link";
import PageHead from "@/components/PageHead";
import BookingTabs from "@/components/BookingTabs";
import RoundBoard, { StayBoard } from "@/components/RoundBoard";
import { listTrips } from "@/lib/trips/service";
import { arrangementsOf, listRoundNotes, listStayNotes } from "@/lib/trips/rounds";
import { hrefOf, oneOf, periodOf, shiftDays } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";

export const dynamic = "force-dynamic";
const VIEWS = [["rounds", "라운딩", "ri-flag-2-line"], ["stays", "숙박", "ri-hotel-bed-line"]] as const;

/** 상담/예약 › 라운딩·숙박 현황: 예약의 출발일을 여행상품 일정에 대입해 날짜별 골프장·호텔을 모아 보고, 줄마다 수배 상태(미수배 · 수배 요청 · 수배 확정)를 적는다 */
export default async function RoundsPage({ searchParams }: PageProps<"/mng/bookings/rounds">) {
  const sp = await searchParams;
  const today = todayKst();
  const view = oneOf(sp.view, ["rounds", "stays"] as const, "rounds");
  const p = periodOf(sp, { from: today, to: shiftDays(today, 30) });
  // 기간과 일정이 겹치는 예약만 여행상품에 대입한다
  const trips = (await listTrips()).filter((t) => t.status !== "cancelled" && t.departDate && t.departDate <= p.to && (t.returnDate || t.departDate) >= p.from);
  // 적어 둔 값(티오프 · 메모 · 수배 상태)은 보고 있는 탭의 것만 읽는다
  const [arr, notes, stayNotes] = await Promise.all([arrangementsOf(trips), view === "rounds" ? listRoundNotes().catch(() => []) : [], view === "stays" ? listStayNotes().catch(() => []) : []]);
  const rounds = arr.rounds.filter((r) => r.date >= p.from && r.date <= p.to);
  const stays = arr.stays.filter((s) => s.checkIn <= p.to && s.checkOut > p.from);
  const ids = new Set(view === "rounds" ? rounds.map((r) => r.id) : stays.map((s) => s.id));
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="라운딩·숙박 현황"
        desc="예약의 출발일을 여행상품의 일정에 대입해 날짜별 골프장 라운딩과 호텔 숙박을 뽑았습니다. 골프장·호텔에 예약을 넣거나 확인할 때 쓰고, 줄마다 수배 상태(미수배 → 수배 요청 → 수배 확정)를 고르면 바로 저장됩니다. 티오프 시간과 메모는 칸에 적으면 저장됩니다. 취소된 예약은 빠집니다."
        stats={[
          { label: "기간", value: `${p.from.slice(5)} ~ ${p.to.slice(5)}` },
          { label: "라운딩", value: `${rounds.length}조 · ${rounds.reduce((a, r) => a + r.trip.people, 0)}명` },
          { label: "골프장", value: new Set(rounds.map((r) => r.courseId)).size },
          { label: "숙박", value: `${stays.length}건 · ${stays.reduce((a, s) => a + s.trip.people, 0)}명` },
        ]}
        actions={<BookingTabs current="rounds" />}
      />
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map(([k, l, icon]) => <Link key={k} href={hrefOf("/mng/bookings/rounds", { view: k === "rounds" ? undefined : k, from: p.from, to: p.to })} aria-current={view === k ? "true" : undefined} className={`admin-chip ${view === k ? "" : "admin-chip--gray"}`}><i className={icon} /> {l}</Link>)}
        <form className="ml-2 flex flex-wrap items-center gap-2 text-sm">
          {view !== "rounds" && <input type="hidden" name="view" value={view} />}
          <input type="date" name="from" defaultValue={p.from} aria-label="시작일" /> ~ <input type="date" name="to" defaultValue={p.to} aria-label="종료일" />
          <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
        </form>
        {[["오늘부터 7일", 7], ["30일", 30], ["90일", 90]].map(([l, d]) => <Link key={l} href={hrefOf("/mng/bookings/rounds", { view: view === "rounds" ? undefined : view, from: today, to: shiftDays(today, Number(d)) })} className="text-xs text-[var(--admin-text-muted)] underline">{l}</Link>)}
      </div>
      {arr.unlinked > 0 && <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 이 기간의 예약 {arr.unlinked}건은 여행상품과 이어져 있지 않아 일정을 알 수 없습니다. 예약의 ‘상품(여행상품) ID’를 채우면 여기에 나타납니다.</p>}
      {view === "rounds"
        ? <RoundBoard key={`${p.from}|${p.to}`} rounds={rounds} notes={notes.filter((n) => ids.has(n.id))} />
        : <StayBoard key={`${p.from}|${p.to}`} stays={stays} notes={stayNotes.filter((n) => ids.has(n.id))} />}
    </>
  );
}
