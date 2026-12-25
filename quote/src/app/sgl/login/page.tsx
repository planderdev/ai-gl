import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LOGIN_NOTICE, MEMBER_PATHS } from "@/lib/members/labels";
import { currentMember, returnTo } from "@/lib/members/service";
import { guardSite, memberAccess } from "@/lib/sgl/access";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "로그인", robots: { index: false } };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** 카카오 말풍선 심벌(카카오 로그인 버튼 디자인 가이드: 노란 바탕 · 검은 심벌 · ‘카카오 로그인’) */
const KakaoMark = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden><path fill="currentColor" d="M12 3.2c-5.4 0-9.8 3.45-9.8 7.7 0 2.74 1.83 5.15 4.58 6.52l-.93 3.42c-.08.31.26.55.53.37l4.07-2.7c.5.06 1.02.1 1.55.1 5.4 0 9.8-3.45 9.8-7.71S17.4 3.2 12 3.2Z" /></svg>
);

/**
 * 회원 로그인. 카카오 로그인 하나만 있다 — 버튼은 화면 이동(`<a>`)이다: 서버가 진행 값을 쿠키에 담고 카카오 동의 화면으로 보낸다.
 * 회원 로그인이 닫혀 있으면(열쇠 없음 · 스위치 꺼짐) 고객에게는 404, 로그인한 관리자에게만 미리보기로 열린다.
 */
export default async function LoginPage({ searchParams }: Props) {
  if (!(await guardSite()).allowed) return null;
  const access = await memberAccess();
  if (!access.allowed) notFound();
  const sp = await searchParams;
  const next = await returnTo(typeof sp.next === "string" ? sp.next : ""); // 주소의 next, 없으면 ‘로그인’을 누를 때 적어 둔 화면
  if (await currentMember()) redirect(next);
  const notice = typeof sp.e === "string" ? LOGIN_NOTICE[sp.e] : undefined;
  const { config } = access;
  return (
    <div className="sgl-page">
      <div className="sgl-narrow" style={{ maxWidth: 440 }}>
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/">홈</Link><span aria-hidden>›</span><span>로그인</span></nav>
        <h1 className="sgl-h1">로그인</h1>
        <p className="sgl-sub" style={{ marginBottom: 32 }}>카카오 계정으로 로그인합니다. 처음이면 이름과 휴대폰 번호를 한 번 입력해요.</p>
        <section className="sgl-panel sgl-panel--plain">
          {sp.left === "1" && <p className="sgl-alert sgl-alert--ok" role="status">회원 탈퇴가 끝났어요. 카카오 계정과의 연결도 함께 끊었습니다.</p>}
          {notice && <p className="sgl-alert sgl-alert--bad" role="alert">{notice}</p>}
          <a className="sgl-kakao" href={`${MEMBER_PATHS.start}?next=${encodeURIComponent(next)}`}><KakaoMark /> 카카오 로그인</a>
          <p className="sgl-small" style={{ marginTop: 14 }}>카카오에서는 닉네임만 받습니다.</p>
        </section>
        {access.preview && <p className="sgl-note">관리자 미리보기입니다. 회원 로그인은 설정 › 고객 사이트 › 회원 로그인을 켜야 고객에게 열립니다.</p>}
        <p className="sgl-small" style={{ marginTop: 18 }}>로그인이 되지 않으면 고객센터 <a href={`tel:${config.tel}`}><b>{config.tel}</b></a> ({config.hours})로 연락해 주세요. 예약 확인은 로그인 없이 <Link href="/sgl/lookup"><u>예약 조회</u></Link>에서 할 수 있습니다.</p>
      </div>
    </div>
  );
}
