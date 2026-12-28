import { siteBase } from "@/lib/site-url";
import type { Metadata, Viewport } from "next";
import Image from "next/image";
import { dDayLabel, dDayOf, formatKstDate, nextRevealAt, ordinalLabel, parseKst, VIP_ANNUAL_FEE, VIP_SUPPORT_TEL } from "@/lib/sgl-vip/config";
import { loadVipBenefits } from "@/lib/sgl-vip/service";
import type { VipBenefit } from "@/types";
import { suit } from "../fonts/suit";
import ApplyForm from "./ApplyForm";
import { Icon, SglLogo } from "./Brand";
import { AdReel, HeroSwing } from "./Media";
import StickyCta from "./StickyCta";
import { DdayText, RevealCountdown } from "./Timers";
import "./sgl-vip.css";

/** 광고 유입을 CDN 캐시로 받되 일요일 혜택 공개가 1분 안에 반영되도록 한다 */
export const revalidate = 60;

const TITLE = "SGL VIP 가입 신청 | 12월 26일 오픈";
const DESCRIPTION = "SGL 인스타그램 운영 1주년, 감사의 마음을 담아 SGL VIP가 12월 26일 오픈했습니다. 연회비 10만원, 매주 일요일 VIP 혜택 공개. 지금 가입 신청하세요.";
export const metadata: Metadata = {
  // 링크 미리보기(카카오톡·인스타 DM)는 절대 주소가 필요하다. 운영 도메인을 연결하면 Vercel 이 이 값을 바꿔 준다
  metadataBase: siteBase(),
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/sgl-vip" },
  openGraph: { title: TITLE, description: DESCRIPTION, url: "/sgl-vip", siteName: "SGL", locale: "ko_KR", type: "website" },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};
export const viewport: Viewport = { themeColor: "#09090b" };

function BenefitCard({ benefit, index }: { benefit: VipBenefit; index: number }) {
  return (
    <article className="vip-card">
      {benefit.image && (
        <div className="vip-card__media">
          <Image src={benefit.image} alt={benefit.image_alt ?? ""} fill sizes="(min-width: 860px) 530px, 100vw" unoptimized={!benefit.image.startsWith("/")} />
        </div>
      )}
      <div className="vip-card__body">
        <p className="vip-tag">{ordinalLabel(index + 1)} 혜택</p>
        <h3 className="vip-card__title">{benefit.title}</h3>
        <p className="vip-card__highlight">{benefit.highlight}</p>
        {!!benefit.items?.length && (
          <ul className="vip-card__items">
            {benefit.items.map((item, i) => <li key={i}><Icon name="check" />{item}</li>)}
          </ul>
        )}
        {benefit.before_text && benefit.after_text && (
          <dl className="vip-compare">
            <div className="is-before"><dt>기존</dt><dd>{benefit.before_text}</dd></div>
            <div className="is-after"><dt>VIP</dt><dd>{benefit.after_text}</dd></div>
          </dl>
        )}
        {benefit.note && <p className="vip-card__note">{benefit.note}</p>}
      </div>
    </article>
  );
}

async function loadLanding() {
  const now = Date.now();
  const { revealed, scheduledAt } = await loadVipBenefits(now);
  const lastRevealAt = Math.max(...revealed.map((b) => parseKst(b.reveal_at)));
  return { benefits: revealed, reveal: scheduledAt ?? nextRevealAt(now, lastRevealAt), dday: dDayLabel(dDayOf(now)) };
}

/**
 * ‘SGL 블랙’ 구성(2026-12-22): 히어로 → 1주년 이야기 · 오픈 정보 → 혜택 카드 → 혜택 한눈에 보기 → 가입 순서 → 가입 신청 → 안내사항.
 * 2026-12-28 사용자 지시로 ‘사전신청’에서 ‘가입 신청’으로 바꿨다. 연회비는 이 화면에서 받지 않고 담당자가 따로 안내한다(2026-12-25 사용자 결정 그대로).
 * 문구는 광고 · 릴스에 나온 사실만 쓴다. 신청 폼의 동의 문구는 ApplyForm 에 있다.
 */
export default async function SglVipPage() {
  const { benefits, reveal, dday } = await loadLanding();

  return (
    <div className={`vip ${suit.variable}`}>
      <section className="vip-hero">
        <header className="vip-top">
          <SglLogo className="vip-top__logo" />
          <span className="vip-top__dday"><DdayText initial={dday} /></span>
        </header>
        <div className="vip-hero__copy">
          <p className="vip-pill">인스타그램 운영 1주년</p>
          <h1>
            <span className="vip-hero__date">12.26</span>
            <span className="vip-hero__title">SGL VIP 오픈</span>
          </h1>
          <p className="vip-hero__lead">일본 골프여행을 즐기시는 분들께 특별한 소식이 있습니다.</p>
        </div>
        <div className="vip-hero__media"><HeroSwing /></div>
        <div className="vip-hero__cta">
          <a id="vip-hero-cta" className="vip-btn" href="#apply">가입 신청하기 <Icon name="chevron" /></a>
          <p className="vip-hero__foot">신청하시면 담당자가 연회비와 가입 방법을 안내해 드립니다.</p>
        </div>
      </section>

      <section className="vip-sec vip-sec--coal">
        <div className="vip-wrap">
          <header className="vip-head">
            <p className="vip-eyebrow">감사의 마음을 담아</p>
            <h2>오는 12월, SGL 인스타그램이 <br className="vip-only-mobile" />운영 1주년을 맞이합니다.</h2>
          </header>
          <figure className="vip-panel">
            <div className="vip-panel__media"><Image src="/sgl-vip/tree-sky.jpg" alt="" fill sizes="(min-width: 860px) 570px, 100vw" /></div>
            <figcaption><span>그동안 함께한 팀원들과 모든 팔로워분들께 감사드립니다.</span><span>그 감사한 마음을 담아, <b>SGL VIP</b>를 엽니다.</span></figcaption>
          </figure>
          <dl className="vip-facts">
            <div><dt>오픈</dt><dd>12월 26일</dd></div>
            <div><dt>연회비</dt><dd>{VIP_ANNUAL_FEE}</dd></div>
            <div><dt>혜택 공개</dt><dd>매주 일요일</dd></div>
          </dl>
        </div>
      </section>

      <section className="vip-sec vip-benefits">
        <div className="vip-wrap">
          <header className="vip-head">
            <h2>
              <span className="vip-head__lead">매주 일요일,<br />VIP 혜택을 하나씩 공개합니다.</span>
              <span className="vip-goldname">SGL VIP</span>
            </h2>
          </header>
          <div className="vip-benefits__list">
            {benefits.map((b, i) => <BenefitCard key={b.id} benefit={b} index={i} />)}
            {reveal && (
              <aside className="vip-lock">
                <Image className="vip-lock__bg" src="/sgl-vip/onsen.jpg" alt="" fill sizes="(min-width: 860px) 1080px, 100vw" />
                <div className="vip-lock__copy">
                  <p className="vip-tag"><Icon name="lock" /> {ordinalLabel(benefits.length + 1)} 혜택</p>
                  <h3>다음 혜택은 <br className="vip-only-mobile" />{formatKstDate(reveal)} 공개</h3>
                  <p>가입 신청하시면 공개되는 혜택과 가입 방법을 담당자가 함께 안내해 드려요.</p>
                </div>
                <RevealCountdown target={reveal} />
              </aside>
            )}
          </div>
        </div>
      </section>

      {benefits.length > 1 && (
        <section className="vip-sec vip-recap">
          <div className="vip-wrap">
            <header className="vip-head">
              <h2>공개된 VIP 혜택 <br className="vip-only-mobile" />한눈에 보기</h2>
            </header>
            <div className="vip-table">
              <table>
                <colgroup><col className="is-no" /><col /><col /></colgroup>
                <thead>
                  <tr><th scope="col">순서</th><th scope="col">혜택</th><th scope="col">VIP 전용</th></tr>
                </thead>
                <tbody>
                  {benefits.map((b, i) => (
                    <tr key={b.id}><th scope="row">{i + 1}</th><td>{b.title}</td><td className="is-vip">{b.highlight}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <a className="vip-btn" href="#apply">가입 신청하기 <Icon name="chevron" /></a>
          </div>
        </section>
      )}

      <section className="vip-sec vip-sec--coal vip-flow">
        <div className="vip-wrap vip-flow__grid">
          <div>
            <header className="vip-head">
              <p className="vip-eyebrow">가입 순서</p>
              <h2>SGL VIP는 <br className="vip-only-mobile" />이렇게 시작됩니다.</h2>
            </header>
            <ol className="vip-steps">
              <li><span>지금</span><h3>가입 신청</h3><p>이 페이지에서 연락처를 남겨주세요.</p></li>
              <li><span>신청 후</span><h3>담당자 안내</h3><p>연회비 {VIP_ANNUAL_FEE}과 가입 방법을 안내해 드립니다.</p></li>
              <li><span>연회비 확인 후</span><h3>SGL VIP 시작</h3><p>공개된 VIP 혜택을 이용하실 수 있습니다.</p></li>
            </ol>
          </div>
          <div className="vip-flow__reel">
            <AdReel />
            <p>30초 영상으로 다시 보기</p>
          </div>
        </div>
      </section>

      <section className="vip-sec vip-apply" id="apply">
        <Image className="vip-apply__bg" src="/sgl-vip/fairway.jpg" alt="" fill sizes="100vw" />
        <div className="vip-wrap vip-apply__grid">
          <div className="vip-apply__copy">
            <p className="vip-eyebrow">가입 신청</p>
            <h2>SGL VIP, <br className="vip-only-mobile" />지금 신청하세요.</h2>
            <p>남겨주신 연락처로 담당자가 연회비와 가입 방법을 상세히 안내해 드립니다.</p>
          </div>
          <div className="vip-formcard"><ApplyForm /></div>
        </div>
      </section>

      <section className="vip-notes">
        <div className="vip-wrap vip-notes__grid">
          <div>
            <h2>가입 신청 안내</h2>
            <ul>
              <li>이 페이지에서는 결제가 진행되지 않습니다. 연회비는 담당자가 따로 안내해 드립니다.</li>
              <li>남겨주신 연락처로 담당자가 VIP 혜택과 가입 방법을 안내해 드립니다.</li>
              <li>신청 철회와 개인정보 삭제 요청은 <span className="vip-nowrap">고객센터(<a href={`tel:${VIP_SUPPORT_TEL}`}>{VIP_SUPPORT_TEL}</a>)</span>로 연락해 주세요.</li>
            </ul>
          </div>
          <div>
            <h2>SGL VIP 안내</h2>
            <ul>
              <li>SGL VIP는 12월 26일에 오픈했으며, 연회비는 {VIP_ANNUAL_FEE}입니다.</li>
              <li>VIP 혜택은 매주 일요일 이 페이지에서 하나씩 공개합니다.</li>
              <li>혜택마다 대상 상품과 조건이 다릅니다. 각 혜택에 적힌 내용을 함께 확인해 주세요.</li>
            </ul>
          </div>
        </div>
      </section>

      <footer className="vip-footer">
        <div className="vip-wrap">
          <SglLogo className="vip-footer__logo" />
          <p><span>주식회사 에스지엘</span> · <span>대표 방윤식</span> · <span>사업자등록번호 695-86-02339</span> · <span>관광사업 등록번호 2020-제주광역-2331</span></p>
          <p>제주특별자치도 제주시 전농로 119, 909호 · <span>고객센터 <a href={`tel:${VIP_SUPPORT_TEL}`}>{VIP_SUPPORT_TEL}</a> (09:00~18:00)</span></p>
          <p>© SGL. All rights reserved.</p>
        </div>
      </footer>

      <StickyCta dday={dday} fee={VIP_ANNUAL_FEE} />
    </div>
  );
}
