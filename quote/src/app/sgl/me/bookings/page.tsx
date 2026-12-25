import type { Metadata } from "next";
import Link from "next/link";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { myBookings, type MyBooking } from "@/lib/members/mypage";
import { MeShell, requireMember, TripRow } from "../../_ui/MeShell";
import { ClaimBookingForm } from "../../_ui/My";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "예약 내역", robots: { index: false } };

const GROUPS: { phase: MyBooking["phase"]; title: string }[] = [
  { phase: "upcoming", title: "다가오는 여행" },
  { phase: "past", title: "다녀온 여행" },
  { phase: "closed", title: "취소 · 환불" },
];

/**
 * 예약 내역: 로그인한 채 접수한 예약, 예약번호로 가져온 예약, 담당자가 담아 준 예약. 한 줄을 누르면 예약 화면(진행 상황 · 결제)으로 간다.
 * 변경 · 취소는 여기서 받지 않는다(고객센터 안내). 맨 아래에 ‘예약 가져오기’를 둔다 — 내역이 비어 있으면 펼친 채로.
 */
export default async function MyBookingsPage() {
  const ctx = await requireMember(MEMBER_PATHS.bookings);
  if (!ctx) return null;
  const { me, tel } = ctx;
  const bookings = await myBookings(me.id);
  return (
    <MeShell me={me} active="bookings">
      {bookings.length === 0 && (
        <div className="sgl-empty">
          <b>담긴 예약이 아직 없어요</b>로그인한 채 예약하면 여기에 저절로 담기고, 이미 한 예약은 아래에서 예약번호로 가져올 수 있어요.
          <p className="sgl-me__cta"><Link className="sgl-btn" href="/#stays">골프여행 상품 보기</Link></p>
        </div>
      )}
      {GROUPS.map((g) => {
        const list = bookings.filter((b) => b.phase === g.phase);
        if (!list.length) return null;
        return (
          <section key={g.phase} className="sgl-me__section" aria-labelledby={`me-b-${g.phase}`}>
            <h2 className="sgl-h3" id={`me-b-${g.phase}`}>{g.title} <span className="sgl-me__count">{list.length}</span></h2>
            <ul className="sgl-trips">{list.map((b) => <TripRow key={b.no} b={b} tel={tel} />)}</ul>
          </section>
        );
      })}
      <section className="sgl-me__section" aria-labelledby="me-claim">
        <details className="sgl-fold" open={bookings.length === 0}>
          <summary id="me-claim"><span><b>예약 가져오기</b><small>로그인하지 않고 한 예약, 전화 · 상담으로 진행한 예약을 예약번호로 담습니다</small></span></summary>
          <div className="sgl-fold__body">
            <ClaimBookingForm tel={tel} />
            <p className="sgl-small" style={{ margin: "14px 0 0" }}>예약번호는 예약 접수 화면과 예약 확정서에 있습니다. 모르시면 고객센터 <a href={`tel:${tel}`}><b>{tel}</b></a>로 문의해 주세요.</p>
          </div>
        </details>
      </section>
      <p className="sgl-small" style={{ marginTop: 28 }}>예약 변경 · 취소는 고객센터({tel})나 카카오톡 상담으로 요청해 주세요. 담당자가 확인한 뒤 도와드립니다.</p>
    </MeShell>
  );
}
