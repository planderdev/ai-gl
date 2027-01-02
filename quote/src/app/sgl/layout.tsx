import { siteBase } from "@/lib/site-url";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentMember } from "@/lib/members/service";
import { memberAccess, siteAccess } from "@/lib/sgl/access";
import { suit } from "../fonts/suit";
import Chrome, { MemberNavLink } from "./_ui/Chrome";
import { LogoMark, TOUCH_ICONS } from "./_ui/Logo";
import "./sgl.css";

const TITLE = "SGL 일본 골프여행 | 상담 · 예약 · 결제";
const DESCRIPTION = "항공·숙박·그린피·차량을 한 번에. 다카마쓰·마쓰야마·벳부 골프여행의 출발일별 요금을 확인하고 상담부터 예약, 결제까지 한 곳에서 진행하세요.";
/** 공개 전(404)에는 사이트 소개 문구를 머리말에 싣지 않는다 */
export async function generateMetadata(): Promise<Metadata> {
  const { config, preview } = await siteAccess();
  if (config.status === "private") return { title: preview ? `[미리보기] ${TITLE}` : undefined, robots: { index: false, follow: false } };
  return {
    metadataBase: siteBase(),
    title: { default: TITLE, template: "%s | SGL 골프여행" },
    description: DESCRIPTION,
    icons: TOUCH_ICONS,
    openGraph: { title: TITLE, description: DESCRIPTION, url: "/", siteName: "SGL", locale: "ko_KR", type: "website" },
  };
}
export const viewport: Viewport = { themeColor: "#ffffff" };

/**
 * 고객 사이트 공통 틀: 관리자 설정의 공개 스위치·사이트 상태(정상/점검/비공개)와 연락처·사업자 정보를 따른다.
 * 공개 전에는 404, 로그인한 관리자에게만 미리보기 띠와 함께 보여 준다.
 */
export default async function SglLayout({ children }: { children: React.ReactNode }) {
  const { config, preview } = await siteAccess();
  if (!preview && config.status === "private") notFound();
  const fonts = suit.variable;
  if (!preview && config.status === "maintenance") return (
    <div className={`sgl ${fonts}`}>
      <main className="sgl-maint">
        <div>
          <h1 className="sgl-h1">잠시 점검 중입니다</h1>
          <p className="sgl-sub">더 나은 서비스를 위해 준비하고 있어요. 급한 문의는 고객센터 <a href={`tel:${config.tel}`}><b>{config.tel}</b></a> ({config.hours})로 연락해 주세요.</p>
        </div>
      </main>
    </div>
  );
  // 회원 로그인이 열려 있을 때만 머리줄에 로그인 · 내 정보 링크를 보인다. 화면 틀에는 상태 한 글자만 넘긴다(회원 정보는 넘기지 않는다)
  const member = (await memberAccess()).allowed ? ((await currentMember()) ? "in" : "out") : null;
  return (
    <div className={`sgl ${fonts}`}>
      <Chrome member={member} config={{ brand: config.brand, tel: config.tel, kakaoUrl: config.kakaoUrl }}>
        <main>{children}</main>
        <footer className="sgl-footer">
          <div className="sgl-footer__top">
            <span className="sgl-logo"><LogoMark brand={config.brand} /></span>
            <nav className="sgl-footer__links" aria-label="바로가기">
              <Link href="/#stays">골프여행 상품</Link>
              <Link href="/sgl/consult">상담 문의</Link>
              <Link href="/sgl/lookup">예약 조회 · 결제</Link>
              <MemberNavLink member={member} />
              {config.instagramUrl && <a href={config.instagramUrl} target="_blank" rel="noreferrer">인스타그램</a>}
              {/* 설정에 처리방침 글이 있을 때만(없으면 그 화면도 닫혀 있다) */}
              {config.privacy && <Link href="/sgl/privacy" prefetch={false}>개인정보처리방침</Link>}
            </nav>
          </div>
          <p><span>{config.company}</span> · <span>대표 {config.ceo}</span> · <span>사업자등록번호 {config.bizNo}</span> · <span>관광사업 등록번호 {config.license}</span></p>
          <p>{config.address} · <span>고객센터 <a href={`tel:${config.tel}`}>{config.tel}</a> ({config.hours})</span></p>
          <p>사진은 여행 분위기를 보여 주는 예시이며 실제 골프장·숙소와 다를 수 있습니다. © {config.brand}. All rights reserved.</p>
        </footer>
      </Chrome>
      {preview && (
        <aside className="sgl-preview" role="status">
          <b>관리자 미리보기</b>
          <span>{config.status === "maintenance" ? "고객에게는 점검 안내가 보입니다." : "고객에게는 아직 열리지 않습니다."}</span>
          <Link href="/mng/cms/settings/sgl" prefetch={false}>공개 설정</Link>
          <Link href="/mng" prefetch={false}>관리자 화면</Link>
        </aside>
      )}
    </div>
  );
}
