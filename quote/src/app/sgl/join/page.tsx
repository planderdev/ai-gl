import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { currentMember, readJoinPending, safeNext } from "@/lib/members/service";
import { guardSite, memberAccess } from "@/lib/sgl/access";
import { JoinForm } from "../_ui/Forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "회원 가입", robots: { index: false } };

/**
 * 카카오 로그인 뒤 처음 한 번 보이는 가입 화면. 카카오 확인을 마친 브라우저(가입 대기 쿠키)에서만 열린다 — 아니면 로그인 화면으로 보낸다.
 * 회원 기록은 이 폼을 마쳐야 생긴다. 화면에는 카카오 닉네임만 보여 준다(회원번호는 화면 · 페이지 데이터에 싣지 않는다).
 */
export default async function JoinPage() {
  if (!(await guardSite()).allowed) return null;
  const access = await memberAccess();
  if (!access.allowed) notFound();
  const pending = await readJoinPending();
  if (await currentMember()) redirect(safeNext(pending?.n));
  if (!pending) redirect(`${MEMBER_PATHS.login}?e=join`);
  const { config } = access;
  return (
    <div className="sgl-page">
      <div className="sgl-narrow" style={{ maxWidth: 520 }}>
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/">홈</Link><span aria-hidden>›</span><span>회원 가입</span></nav>
        <h1 className="sgl-h1">회원 가입</h1>
        <p className="sgl-sub" style={{ marginBottom: 32 }}>{pending.nick ? `${pending.nick}님, ` : ""}카카오 계정 확인이 끝났어요. 이름과 휴대폰 번호를 입력하면 가입이 끝납니다.</p>
        <section className="sgl-panel sgl-panel--plain"><JoinForm tel={config.tel} retention={access.retention} /></section>
        <p className="sgl-small" style={{ marginTop: 18 }}>가입하지 않으려면 이 화면을 닫으면 됩니다. 입력한 내용은 ‘가입하기’를 눌러야 저장됩니다.</p>
      </div>
    </div>
  );
}
