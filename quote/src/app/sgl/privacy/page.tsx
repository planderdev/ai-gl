import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { currentUser } from "@/lib/auth/session";
import { getSiteSettings } from "@/lib/cms/service";
import { guardSite } from "@/lib/sgl/access";
import { parsePolicy, privacyDate, privacyText } from "@/lib/sgl/privacy";

export const dynamic = "force-dynamic";
const TITLE = "개인정보처리방침";
/** 글이 비어 있으면(화면이 닫혀 있다) 검색에 올리지 않는다 */
export async function generateMetadata(): Promise<Metadata> {
  const open = privacyText(await getSiteSettings()) !== "";
  return open ? { title: TITLE, alternates: { canonical: "/sgl/privacy" } } : { title: TITLE, robots: { index: false, follow: false } };
}

/**
 * 개인정보처리방침. 설정 › 고객 사이트 › 개인정보처리방침에 붙여 넣은 글을 그대로 보여 준다(코드에 기본 문장이 없다).
 * 글이 비어 있으면 고객에게는 404, 로그인한 관리자에게는 어디서 넣는지 알려 주는 미리보기 안내를 보인다.
 * 본문은 React 요소로만 그린다 — 붙여 넣은 글의 HTML · 스크립트는 글자 그대로 보이고 실행되지 않는다(서식 규칙은 `parsePolicy`).
 */
export default async function PrivacyPage() {
  if (!(await guardSite()).allowed) return null;
  const settings = await getSiteSettings();
  const text = privacyText(settings), date = privacyDate(settings);
  if (!text && !(await currentUser())) notFound();
  return (
    <div className="sgl-page">
      <div className="sgl-narrow sgl-policy">
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/">홈</Link><span aria-hidden>›</span><span>{TITLE}</span></nav>
        <h1 className="sgl-h1">{TITLE}</h1>
        {text && date && <p className="sgl-policy__date">시행일 {date}</p>}
        {!text ? (
          <div className="sgl-empty" role="status" style={{ marginTop: 28 }}>
            <b>처리방침 글이 비어 있습니다</b>
            설정 › 고객 사이트에서 넣으면 이 화면과 푸터 링크가 열립니다. 지금 고객에게는 이 화면이 열리지 않습니다.
            <p style={{ margin: "16px 0 0" }}><Link href="/mng/cms/settings/sgl" prefetch={false} className="sgl-btn sgl-btn--line">설정 열기</Link></p>
          </div>
        ) : (
          <article className="sgl-policy__body">
            {parsePolicy(text).map((b, i) =>
              b.kind === "p" ? <p key={i}>{b.lines.map((t, j) => <Fragment key={j}>{j > 0 && <br />}{t}</Fragment>)}</p>
              : b.kind === "ul" ? <ul key={i}>{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
              : b.kind === "h2" ? <h2 key={i}>{b.text}</h2>
              : <h3 key={i}>{b.text}</h3>)}
          </article>
        )}
      </div>
    </div>
  );
}
