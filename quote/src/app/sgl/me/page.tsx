import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ME_NOTICE, MEMBER_PATHS, memberGradeLabel } from "@/lib/members/labels";
import { currentMember } from "@/lib/members/service";
import { guardSite, memberAccess } from "@/lib/sgl/access";
import { MemberActions, ProfileForm } from "../_ui/Forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "내 정보", robots: { index: false } };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * 내 정보: 회원 등급(관리자가 바꾼다)과 이름 · 휴대폰 번호 수정, 로그아웃 · 회원 탈퇴.
 * 폼에는 그 회원 자신의 이름 · 휴대폰 번호만 내려보낸다(카카오 회원번호 · 운영 메모 · 동의 기록은 페이지 데이터에 싣지 않는다).
 */
export default async function MePage({ searchParams }: Props) {
  if (!(await guardSite()).allowed) return null;
  const access = await memberAccess();
  if (!access.allowed) notFound();
  const me = await currentMember();
  if (!me) redirect(`${MEMBER_PATHS.login}?next=${encodeURIComponent(MEMBER_PATHS.me)}`);
  const sp = await searchParams;
  const notice = typeof sp.e === "string" ? ME_NOTICE[sp.e] : undefined;
  const { config } = access;
  const vip = me.grade === "vip";
  return (
    <div className="sgl-page">
      <div className="sgl-narrow" style={{ maxWidth: 640 }}>
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/">홈</Link><span aria-hidden>›</span><span>내 정보</span></nav>
        <h1 className="sgl-h1">내 정보</h1>
        <dl className="sgl-member__facts">
          <div><dt>회원 등급</dt><dd><span className={`sgl-member__grade ${vip ? "is-vip" : ""}`}>{memberGradeLabel(me.grade)}</span>{vip && me.vip_since ? <span className="sgl-small"> {me.vip_since.slice(0, 10)}부터</span> : null}</dd></div>
          <div><dt>가입일</dt><dd>{me.created_at.slice(0, 10)}</dd></div>
          <div><dt>로그인 방법</dt><dd>카카오 로그인{me.nickname ? ` (${me.nickname})` : ""}</dd></div>
        </dl>
        {notice && <p className="sgl-alert sgl-alert--bad" role="alert" style={{ marginTop: 24 }}>{notice}</p>}
        <section className="sgl-panel sgl-panel--plain" style={{ marginTop: 32 }}>
          <ProfileForm name={me.name} phone={me.phone} tel={config.tel} />
        </section>
        <MemberActions tel={config.tel} />
      </div>
    </div>
  );
}
