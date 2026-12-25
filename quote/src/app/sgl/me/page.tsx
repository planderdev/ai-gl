import type { Metadata } from "next";
import Link from "next/link";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { myBookings, myInquiries } from "@/lib/members/mypage";
import { CARD_PHOTO_W, sized, won } from "@/lib/sgl/config";
import { Emblem, regionEmblem } from "../_ui/emblems";
import { Icon } from "../_ui/icons";
import { ddayText, MeShell, requireMember, stateClass, tripDates } from "../_ui/MeShell";
import { WishCount } from "../_ui/My";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "마이페이지", robots: { index: false } };

/**
 * 마이페이지 홈: 가장 가까운 여행 한 건과 예약 · 문의 · 찜 · 내 정보로 가는 줄.
 * 예약 · 문의는 이 회원이 담은 목록(`members/links.ts`)에서만 읽는다 — 휴대폰 번호가 같은 다른 사람의 예약을 찾아 보여 주지 않는다.
 */
export default async function MeHomePage() {
  const ctx = await requireMember(MEMBER_PATHS.me);
  if (!ctx) return null;
  const { me, tel, hours, kakaoUrl } = ctx;
  const [bookings, inquiries] = await Promise.all([myBookings(me.id), myInquiries(me.id)]);
  const upcoming = bookings.filter((b) => b.phase === "upcoming"), past = bookings.filter((b) => b.phase === "past");
  const next = upcoming[0], lastAsk = inquiries[0];
  const bookingLine = bookings.length ? [upcoming.length ? `다가오는 여행 ${upcoming.length}건` : "", past.length ? `다녀온 여행 ${past.length}건` : ""].filter(Boolean).join(" · ") || `예약 ${bookings.length}건` : "예약번호로 예약을 가져올 수 있어요";
  return (
    <MeShell me={me} active="home">
      <section className="sgl-me__section" aria-labelledby="me-next">
        <h2 className="sgl-h3" id="me-next">다가오는 여행</h2>
        {next ? (
          <article className="sgl-next">
            <div className="sgl-next__photo" style={next.image ? { backgroundImage: `url("${sized(next.image, CARD_PHOTO_W)}")` } : undefined} aria-hidden>{!next.image && <Emblem name={regionEmblem(next.region)} size={56} />}</div>
            <div className="sgl-next__body">
              <p className="sgl-trip__top"><span className={`sgl-status is-${stateClass(next.state)}`}>{next.label}</span>{next.dday != null && <span className="sgl-trip__dday">{ddayText(next.dday)}</span>}</p>
              <h3 className="sgl-next__name">{next.title}</h3>
              <p className="sgl-trip__meta">{tripDates(next)}{next.people > 0 ? ` · ${next.people}명` : ""}</p>
              {next.note && <p className="sgl-trip__note">{next.note}</p>}
              <p className="sgl-next__foot">
                <Link href={next.href} prefetch={false} className="sgl-btn">{next.state === "pending" ? "결제 · 예약 보기" : "예약 보기"}</Link>
                {next.total > 0 && <span className="sgl-next__price">총 {won(next.total)}</span>}
              </p>
            </div>
          </article>
        ) : (
          <div className="sgl-empty" style={{ marginBottom: 0 }}>
            <b>예정된 여행이 아직 없어요</b>출발일별 요금을 보고 바로 예약하거나, 일정을 알려 주시면 담당자가 맞는 상품을 찾아 드립니다.
            <p className="sgl-me__cta"><Link className="sgl-btn" href="/#stays">골프여행 상품 보기</Link><Link className="sgl-btn sgl-btn--line" href="/sgl/consult">상담 문의</Link></p>
          </div>
        )}
      </section>

      <section className="sgl-me__section" aria-labelledby="me-menu">
        <h2 className="sgl-h3" id="me-menu">내 여행 관리</h2>
        <div className="sgl-contact sgl-contact--go">
          <Link href={MEMBER_PATHS.bookings} prefetch={false}><Icon name="calendar" size={20} /><span>예약 내역<small>{bookingLine}</small></span><Icon name="next" size={18} /></Link>
          <Link href={MEMBER_PATHS.inquiries} prefetch={false}><Icon name="chat" size={20} /><span>문의 내역<small>{lastAsk ? `최근 문의 ${lastAsk.at} · ${lastAsk.label}` : "남긴 상담 문의의 진행 상황을 볼 수 있어요"}</small></span><Icon name="next" size={18} /></Link>
          <Link href={MEMBER_PATHS.wish} prefetch={false}><Icon name="heart" size={20} /><span>찜 · 최근 본 상품<small><WishCount /></small></span><Icon name="next" size={18} /></Link>
          <Link href={MEMBER_PATHS.profile} prefetch={false}><Icon name="user" size={20} /><span>내 정보<small>이름 · 휴대폰 번호 수정, 로그아웃</small></span><Icon name="next" size={18} /></Link>
        </div>
      </section>

      <section className="sgl-me__section" aria-labelledby="me-help">
        <h2 className="sgl-h3" id="me-help">도움이 필요하신가요</h2>
        <p className="sgl-muted" style={{ margin: 0 }}>예약 변경 · 취소는 담당자가 확인한 뒤 도와드립니다. 상담 시간 {hours}</p>
        <div className="sgl-contact">
          <a href={`tel:${tel}`}><Icon name="phone" size={20} /><span>고객센터 {tel}<small>전화 상담</small></span></a>
          {kakaoUrl && <a href={kakaoUrl} target="_blank" rel="noreferrer"><Icon name="chat" size={20} /><span>카카오톡 상담<small>예약번호를 알려 주시면 빠르게 도와드려요</small></span></a>}
        </div>
      </section>
    </MeShell>
  );
}
