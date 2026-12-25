import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ME_TABS, MEMBER_PATHS, memberGradeLabel, type MeTab } from "@/lib/members/labels";
import type { MyBooking } from "@/lib/members/mypage";
import { currentMember, type Member } from "@/lib/members/service";
import { guardSite, memberAccess } from "@/lib/sgl/access";
import { CARD_PHOTO_W, dateKo, sized, todayKstIso, won } from "@/lib/sgl/config";
import { Emblem, regionEmblem } from "./emblems";
import { UnlinkBooking } from "./My";

/**
 * 마이페이지의 모든 화면이 첫 줄에서 부른다: 고객 사이트 · 회원 로그인이 이 요청에 열려 있는지 보고, 로그인하지 않았으면 로그인으로 보낸다(끝나면 이 화면으로 돌아온다).
 * 화면 틀(layout)이 아니라 페이지마다 부른다 — 화면 사이를 옮길 때 틀은 다시 그려지지 않아 틀에서만 막으면 검사가 빠진다.
 */
export async function requireMember(path: string): Promise<{ me: Member; tel: string; hours: string; kakaoUrl: string } | null> {
  if (!(await guardSite()).allowed) return null;
  const access = await memberAccess();
  if (!access.allowed) notFound();
  const me = await currentMember();
  if (!me) redirect(`${MEMBER_PATHS.login}?next=${encodeURIComponent(path)}`);
  const { tel, hours, kakaoUrl } = access.config;
  return { me, tel, hours, kakaoUrl };
}

/** 마이페이지의 머리(이름 · 등급)와 차례. 서버에서 그리고, 회원 기록에서는 이름 · 등급만 꺼내 쓴다 */
export function MeShell({ me, active, children }: { me: Member; active: MeTab; children: ReactNode }) {
  const vip = me.grade === "vip";
  return (
    <div className="sgl-page">
      <div className="sgl-narrow">
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/">홈</Link><span aria-hidden>›</span><span>마이페이지</span></nav>
        <header className="sgl-me__head">
          <h1 className="sgl-h1">마이페이지</h1>
          <p className="sgl-me__who"><b>{me.name}</b>님 <span className={`sgl-member__grade ${vip ? "is-vip" : ""}`}>{memberGradeLabel(me.grade)}</span></p>
        </header>
        <nav className="sgl-tabs sgl-tabs--flat" aria-label="마이페이지 차례">
          {ME_TABS.map((t) => <Link key={t.key} href={t.href} prefetch={false} aria-current={t.key === active ? "page" : undefined}>{t.label}</Link>)}
        </nav>
        <div className="sgl-me__body">{children}</div>
      </div>
    </div>
  );
}

/** "12월 28일 (월)" — 올해가 아니면 연도를 앞에 붙인다(지난 여행 · 해를 넘기는 여행) */
const dayText = (d: string, year: string) => (d.slice(0, 4) === year ? dateKo(d) : `${d.slice(0, 4)}년 ${dateKo(d)}`);
export function tripDates(b: Pick<MyBooking, "date" | "returnDate">): string {
  const year = todayKstIso().slice(0, 4);
  if (!b.date) return "출발일 미정";
  return b.returnDate && b.returnDate !== b.date ? `${dayText(b.date, year)} – ${dayText(b.returnDate, year)}` : `${dayText(b.date, year)} 출발`;
}
export const ddayText = (n: number | null) => (n == null ? "" : n === 0 ? "오늘 출발" : `출발 ${n}일 전`);
export const stateClass = (s: MyBooking["state"]) => (s === "refunded" ? "cancelled" : s);

/** 예약 한 줄: 사진(없으면 지역 그림) · 상태 · 이름 · 일정 · 인원 · 금액 · 예약 화면으로 가는 단추. 예약번호로 가져온 예약에는 ‘내역에서 빼기’가 붙는다 */
export function TripRow({ b, tel }: { b: MyBooking; tel: string }) {
  const dday = ddayText(b.dday);
  return (
    <li className={`sgl-trip ${b.phase === "closed" ? "is-closed" : ""}`}>
      <div className="sgl-trip__photo" style={b.image ? { backgroundImage: `url("${sized(b.image, CARD_PHOTO_W)}")` } : undefined} aria-hidden>
        {!b.image && <Emblem name={regionEmblem(b.region)} size={40} />}
      </div>
      <div className="sgl-trip__main">
        <p className="sgl-trip__top"><span className={`sgl-status is-${stateClass(b.state)}`}>{b.label}</span>{dday && <span className="sgl-trip__dday">{dday}</span>}</p>
        <h3 className="sgl-trip__name">{b.title}</h3>
        <p className="sgl-trip__meta">{tripDates(b)}{b.people > 0 ? ` · ${b.people}명` : ""}</p>
        {b.note && <p className="sgl-trip__note">{b.note}</p>}
      </div>
      <div className="sgl-trip__side">
        {b.total > 0 && <span className="sgl-trip__price">{won(b.total)}</span>}
        <span className="sgl-trip__no">예약번호 {b.no}</span>
        <Link href={b.href} prefetch={false} className="sgl-btn sgl-btn--line sgl-btn--sm">{b.state === "pending" ? "결제 · 예약 보기" : "예약 보기"}</Link>
        {b.via === "claim" && <UnlinkBooking no={b.no} tel={tel} />}
      </div>
    </li>
  );
}
