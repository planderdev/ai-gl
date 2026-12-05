import Link from "next/link";
import PageHead from "@/components/PageHead";
import BookingTabs from "@/components/BookingTabs";
import RoundBoard from "@/components/RoundBoard";
import { listTrips } from "@/lib/trips/service";
import { arrangementsOf, listRoundNotes } from "@/lib/trips/rounds";
import { dayLabel, hrefOf, md, oneOf, periodOf, shiftDays } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";

export const dynamic = "force-dynamic";
const VIEWS = [["rounds", "라운딩", "ri-flag-2-line"], ["stays", "숙박", "ri-hotel-bed-line"]] as const;

/** 예약관리 › 라운딩·숙박 현황: 예약의 출발일을 원가표 일정에 대입해 날짜별 골프장·호텔을 모아 본다 */
export default async function RoundsPage({ searchParams }: PageProps<"/bookings/rounds">) {
  const sp = await searchParams;
  const today = todayKst();
  const view = oneOf(sp.view, ["rounds", "stays"] as const, "rounds");
  const p = periodOf(sp, { from: today, to: shiftDays(today, 30) });
  // 기간과 일정이 겹치는 예약만 원가표에 대입한다
  const trips = (await listTrips()).filter((t) => t.status !== "cancelled" && t.departDate && t.departDate <= p.to && (t.returnDate || t.departDate) >= p.from);
  const [arr, notes] = await Promise.all([arrangementsOf(trips), listRoundNotes().catch(() => [])]);
  const rounds = arr.rounds.filter((r) => r.date >= p.from && r.date <= p.to);
  const stays = arr.stays.filter((s) => s.checkIn <= p.to && s.checkOut > p.from);
  const ids = new Set(rounds.map((r) => r.id));
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="라운딩·숙박 현황"
        desc="예약의 출발일을 원가표의 일정에 대입해 날짜별 골프장 라운딩과 호텔 숙박을 뽑았습니다. 골프장·호텔에 예약을 넣거나 확인할 때 쓰고, 티오프 시간과 메모는 칸에 적으면 저장됩니다. 취소된 예약은 빠집니다."
        stats={[
          { label: "기간", value: `${p.from.slice(5)} ~ ${p.to.slice(5)}` },
          { label: "라운딩", value: `${rounds.length}조 · ${rounds.reduce((a, r) => a + r.trip.people, 0)}명` },
          { label: "골프장", value: new Set(rounds.map((r) => r.courseId)).size },
          { label: "숙박", value: `${stays.length}건 · ${stays.reduce((a, s) => a + s.trip.people, 0)}명` },
        ]}
        actions={<BookingTabs current="rounds" />}
      />
      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map(([k, l, icon]) => <Link key={k} href={hrefOf("/bookings/rounds", { view: k === "rounds" ? undefined : k, from: p.from, to: p.to })} aria-current={view === k ? "true" : undefined} className={`admin-chip ${view === k ? "" : "admin-chip--gray"}`}><i className={icon} /> {l}</Link>)}
        <form className="ml-2 flex flex-wrap items-center gap-2 text-sm">
          {view !== "rounds" && <input type="hidden" name="view" value={view} />}
          <input type="date" name="from" defaultValue={p.from} aria-label="시작일" /> ~ <input type="date" name="to" defaultValue={p.to} aria-label="종료일" />
          <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
        </form>
        {[["오늘부터 7일", 7], ["30일", 30], ["90일", 90]].map(([l, d]) => <Link key={l} href={hrefOf("/bookings/rounds", { view: view === "rounds" ? undefined : view, from: today, to: shiftDays(today, Number(d)) })} className="text-xs text-[var(--admin-text-muted)] underline">{l}</Link>)}
      </div>
      {arr.unlinked > 0 && <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 이 기간의 예약 {arr.unlinked}건은 원가표와 이어져 있지 않아 일정을 알 수 없습니다. 예약의 ‘상품(원가표) ID’를 채우면 여기에 나타납니다.</p>}
      {view === "rounds" ? <RoundBoard key={`${p.from}|${p.to}`} rounds={rounds} notes={notes.filter((n) => ids.has(n.id))} /> : (
        <section className="admin-card">
          <div className="admin-card__body admin-card__body--flush max-h-[70vh] overflow-auto">
            <table className="admin-table min-w-[980px]">
              <thead className="sticky top-0 z-10"><tr><th>체크인</th><th>체크아웃</th><th className="num">박</th><th>호텔</th><th>예약자</th><th className="num">인원</th><th>일정 · 상품</th><th>요청 사항</th></tr></thead>
              <tbody>
                {stays.map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{dayLabel(s.checkIn)}</td>
                    <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{dayLabel(s.checkOut)}</td>
                    <td className="num">{s.nights}</td>
                    <td className="min-w-44 font-semibold text-[var(--admin-text-strong)]">{s.hotelName}</td>
                    <td className="whitespace-nowrap"><Link href={s.trip.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{s.trip.customerName || "(이름 없음)"}</Link><span className="block text-xs text-[var(--admin-text-soft)]">{s.trip.code}</span></td>
                    <td className="num">{s.trip.people}</td>
                    <td className="min-w-52 max-w-80"><span className="tabular-nums text-[var(--admin-text-muted)]">{md(s.trip.departDate)} ~ {md(s.trip.returnDate)}</span><span className="block truncate text-xs text-[var(--admin-text-soft)]" title={s.trip.productName}>{s.trip.productName}</span></td>
                    <td className="max-w-72 text-xs text-[var(--admin-text-muted)]">{s.trip.requestNote.slice(0, 120) || "-"}</td>
                  </tr>
                ))}
                {!stays.length && <tr><td colSpan={8} className="py-10 text-center text-[var(--admin-text-muted)]">이 기간에 잡힌 숙박이 없습니다.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
