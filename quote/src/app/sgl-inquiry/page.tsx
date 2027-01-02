import { siteBase } from "@/lib/site-url";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formMember } from "@/lib/members/mypage";
import { inquiryFormAccess } from "@/lib/sgl/access";
import { inquiryChannelOf, todayKstIso } from "@/lib/sgl/config";
import { suit } from "../fonts/suit";
import { OwnInquiryForm } from "../sgl/_ui/Forms";
import { Icon } from "../sgl/_ui/icons";
import { LogoMark, TOUCH_ICONS } from "../sgl/_ui/Logo";
import "../sgl/sgl.css";

export const dynamic = "force-dynamic";

const TITLE = "골프여행 문의";
const DESCRIPTION = "일정·인원·희망 지역을 남겨 주시면 담당자가 맞는 골프여행과 견적을 안내해 드립니다.";
/** 공개 전(404)에는 소개 문구를 머리말에 싣지 않고, 검색에도 올리지 않는다 */
export async function generateMetadata(): Promise<Metadata> {
  const { config, allowed, preview } = await inquiryFormAccess();
  if (!allowed || preview) return { title: preview ? `[미리보기] ${TITLE}` : undefined, robots: { index: false, follow: false } };
  const title = `${config.brand} ${TITLE}`;
  return {
    metadataBase: siteBase(),
    title,
    description: DESCRIPTION,
    icons: TOUCH_ICONS,
    alternates: { canonical: "/sgl-inquiry" },
    openGraph: { title, description: DESCRIPTION, url: "/sgl-inquiry", siteName: config.brand, locale: "ko_KR", type: "website" },
  };
}
export const viewport: Viewport = { themeColor: "#ffffff" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/**
 * 자체 문의폼. 고객 사이트(/sgl)와 **따로** 여닫는다(설정 › 고객 사이트 › 문의폼 공개 — 꺼 두면 고객에게 404, 로그인한 관리자에게만 미리보기).
 * 인스타그램 · 카카오 채널 프로필에 거는 주소라 내비게이션 없이 폼 하나만 둔다. `?ch=insta|kakao|direct` 로 접수 채널을 정한다(없으면 홈페이지).
 * 고객 사이트가 열려 있으면 로고가 홈(`/`)으로 가는 링크가 된다 — 홈 화면의 문의폼 버튼으로 들어온 고객이 돌아갈 길. 닫혀 있거나 점검 중이면 글자 그대로 둔다(로그인 화면 · 점검 안내로 보내지 않는다).
 * 접수된 문의는 문의관리(/mng/inquiries)에 ‘문의폼’ 표시로 쌓인다. 브랜드 · 연락처 · 사업자 정보는 고객 사이트 설정을 쓴다.
 */
export default async function OwnInquiryPage({ searchParams }: Props) {
  const { config, allowed, preview, confirmNotice } = await inquiryFormAccess();
  if (!allowed) notFound();
  const channel = inquiryChannelOf(one((await searchParams).ch));
  // 처리방침 링크(푸터 · 동의 문구 아래)는 글이 있고 고객 사이트가 열려 있을 때만 — 닫혀 있으면 `/sgl/privacy` 도 고객에게 열리지 않는다
  const privacy = config.privacy && config.status === "open";
  return (
    <div className={`sgl ${suit.variable}`}>
      <header className="sgl-bar">
        {config.status === "open"
          ? <Link href="/" className="sgl-logo" aria-label={`${config.brand} 홈`}><LogoMark brand={config.brand} /></Link>
          : <span className="sgl-logo"><LogoMark brand={config.brand} /></span>}
        <a className="sgl-bar__tel" href={`tel:${config.tel}`}><Icon name="phone" size={18} /><span>{config.tel}</span></a>
      </header>
      <main className="sgl-page">
        <div className="sgl-narrow">
          <h1 className="sgl-h1" style={{ paddingTop: 48 }}>골프여행 문의</h1>
          <p className="sgl-sub" style={{ marginBottom: 32 }}>일정·인원·희망 지역을 남겨 주시면 담당자가 맞는 골프여행과 견적을 안내해 드립니다.</p>
          <div className="sgl-two">
            <section className="sgl-panel sgl-panel--plain" aria-label="문의 남기기">
              <OwnInquiryForm tel={config.tel} hours={config.hours} channel={channel} today={todayKstIso()} confirmNotice={confirmNotice} retention={config.inquiryRetention} me={await formMember()} policy={privacy} />
            </section>
            <aside>
              <div className="sgl-panel">
                <h2 className="sgl-h3">바로 연락하기</h2>
                <p className="sgl-muted" style={{ margin: 0 }}>상담 시간 {config.hours}</p>
                <div className="sgl-contact">
                  <a href={`tel:${config.tel}`}><Icon name="phone" size={20} /><span>{config.tel}<small>전화 상담</small></span></a>
                  {config.kakaoUrl && <a href={config.kakaoUrl} target="_blank" rel="noreferrer"><Icon name="chat" size={20} /><span>카카오톡 채널<small>채팅 상담</small></span></a>}
                </div>
              </div>
              <div className="sgl-panel">
                <h2 className="sgl-h3">이렇게 진행됩니다</h2>
                <ol className="sgl-flow">
                  <li><b>문의 남기기</b><span>이름과 연락처만 적어도 접수됩니다.</span></li>
                  <li><b>담당자 연락</b><span>고르신 방법(전화 · 카카오톡)으로 연락드립니다.</span></li>
                  <li><b>일정 · 견적 안내</b><span>원하시는 조건에 맞춰 일정과 견적을 안내합니다.</span></li>
                </ol>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <footer className="sgl-footer">
        <div className="sgl-footer__top">
          <span className="sgl-logo"><LogoMark brand={config.brand} /></span>
          {(config.instagramUrl || privacy) && (
            <nav className="sgl-footer__links" aria-label="바로가기">
              {config.instagramUrl && <a href={config.instagramUrl} target="_blank" rel="noreferrer">인스타그램</a>}
              {privacy && <Link href="/sgl/privacy" prefetch={false}>개인정보처리방침</Link>}
            </nav>
          )}
        </div>
        <p><span>{config.company}</span> · <span>대표 {config.ceo}</span> · <span>사업자등록번호 {config.bizNo}</span> · <span>관광사업 등록번호 {config.license}</span></p>
        <p>{config.address} · <span>고객센터 <a href={`tel:${config.tel}`}>{config.tel}</a> ({config.hours})</span></p>
        <p>© {config.brand}. All rights reserved.</p>
      </footer>
      {preview && (
        <aside className="sgl-preview" role="status">
          <b>관리자 미리보기</b>
          <span>고객에게는 아직 열리지 않습니다.</span>
          <Link href="/mng/cms/settings/sgl" prefetch={false}>공개 설정</Link>
        </aside>
      )}
    </div>
  );
}
