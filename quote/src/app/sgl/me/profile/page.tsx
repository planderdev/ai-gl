import type { Metadata } from "next";
import { ME_NOTICE, MEMBER_PATHS, memberGradeLabel } from "@/lib/members/labels";
import { MemberActions, ProfileForm } from "../../_ui/Forms";
import { MeShell, requireMember } from "../../_ui/MeShell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "내 정보", robots: { index: false } };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/**
 * 내 정보: 회원 등급(관리자가 바꾼다)과 이름 · 휴대폰 번호 수정, 로그아웃 · 회원 탈퇴.
 * 폼에는 그 회원 자신의 이름 · 휴대폰 번호만 내려보낸다(카카오 회원번호 · 운영 메모 · 동의 기록은 페이지 데이터에 싣지 않는다).
 */
export default async function MyProfilePage({ searchParams }: Props) {
  const ctx = await requireMember(MEMBER_PATHS.profile);
  if (!ctx) return null;
  const { me, tel } = ctx;
  const sp = await searchParams;
  const notice = typeof sp.e === "string" ? ME_NOTICE[sp.e] : undefined;
  const vip = me.grade === "vip";
  return (
    <MeShell me={me} active="profile">
      <div style={{ maxWidth: 640 }}>
        {notice && <p className="sgl-alert sgl-alert--bad" role="alert">{notice}</p>}
        <dl className="sgl-member__facts" style={{ marginTop: 0 }}>
          <div><dt>회원 등급</dt><dd><span className={`sgl-member__grade ${vip ? "is-vip" : ""}`}>{memberGradeLabel(me.grade)}</span>{vip && me.vip_since ? <span className="sgl-small"> {me.vip_since.slice(0, 10)}부터</span> : null}</dd></div>
          <div><dt>가입일</dt><dd>{me.created_at.slice(0, 10)}</dd></div>
          <div><dt>로그인 방법</dt><dd>카카오 로그인{me.nickname ? ` (${me.nickname})` : ""}</dd></div>
        </dl>
        <section className="sgl-panel sgl-panel--plain" style={{ marginTop: 32 }}>
          <ProfileForm name={me.name} phone={me.phone} tel={tel} />
          <p className="sgl-small" style={{ margin: "14px 0 0" }}>여기서 바꾼 이름 · 번호는 다음 예약 · 상담 폼에 미리 채워집니다. 이미 접수한 예약의 연락처는 바뀌지 않아요.</p>
        </section>
        <MemberActions tel={tel} />
      </div>
    </MeShell>
  );
}
