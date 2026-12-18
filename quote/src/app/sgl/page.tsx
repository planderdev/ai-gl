import Link from "next/link";
import { collectionById } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { guardSite, inquiryFormAccess } from "@/lib/sgl/access";
import { loadCatalog } from "@/lib/sgl/catalog";
import { HERO_SLIDES, PAY_METHOD_LABEL, todayKstIso, won } from "@/lib/sgl/config";
import { listPosters, posterHref } from "@/lib/sgl/posters";
import { buildSections } from "@/lib/sgl/section-rules";
import { listSectionRules } from "@/lib/sgl/sections";
import { Emblem } from "./_ui/emblems";
import HomeSections from "./_ui/HomeSections";
import HoleMap from "./_ui/HoleMap";
import { Icon } from "./_ui/icons";
import Landing from "./_ui/Landing";
import Rail from "./_ui/Rail";
import { monthlyLows, THEME_CONDITIONS } from "./_ui/themes";
import Ticket from "./_ui/Ticket";

/** 관리자에서 고친 상품·요금·설정이 곧바로 보이도록 요청마다 그린다(카탈로그는 30초 메모리 보관) */
export const dynamic = "force-dynamic";

/** 관리자 FAQ(콘텐츠관리) 중 노출 상태인 것. 답변은 HTML 로 저장돼 있어 글자만 뽑아 보여 준다 */
async function loadFaqs() {
  try {
    const items = await listItems(collectionById("faqs")!);
    return items.filter((f) => f.visibility === "visible").slice(0, 6).map((f) => ({ id: f.id, q: String(f.question ?? ""), a: String(f.answer ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim() }));
  } catch { return []; }
}

export default async function SglHome() {
  if (!(await guardSite()).allowed) return null;
  // 포스터 상품 · 주제 구역을 읽지 못해도 첫 화면은 뜬다
  const [{ config, packages }, faqs, posters, inquiry, rules] = await Promise.all([loadCatalog(), loadFaqs(), listPosters().catch(() => []), inquiryFormAccess().catch(() => null), listSectionRules().catch(() => [])]);
  // 주제 구역(사이트관리 › 홈 주제 구역): 놓을 상품이 없는 구역은 빠진다. ‘자리’에 따라 출발 티켓의 위 · 아래로 나뉜다
  const sections = buildSections(rules, packages, THEME_CONDITIONS);
  // 문의폼 버튼은 문의폼이 고객에게 열려 있을 때만 단다(꺼져 있으면 고객에게 404 라 — 관리자 미리보기로만 열리는 동안에도 달지 않는다)
  const inquiryOpen = !!inquiry && inquiry.allowed && !inquiry.preview;
  // 마지막 히어로 장의 설명에는 지금 판매 중인 지역을 적는다
  const regions = [...new Set(packages.map((p) => p.region))];
  const slides = HERO_SLIDES.map((s, i) => (i === 2 && regions.length ? { ...s, desc: `${regions.join(" · ")}의 골프 코스` } : s));
  const tickets = monthlyLows(packages);
  const pay = config.methods.map((m) => PAY_METHOD_LABEL[m]).join(" · ");

  // .sgl-home: 맨 위에 있을 때 머리줄의 아래 선을 감춘다(sgl.css)
  return (
    <div className="sgl-home">
      <Landing packages={packages} slides={slides} today={todayKstIso()} minPax={config.minPax} maxPax={config.maxPax} />

      <HomeSections sections={sections.filter((x) => x.place === "above")} />

      {tickets.length > 0 && (
        <section className="sgl-sec" id="tickets">
          <div className="sgl-sec__head"><div><h2 className="sgl-h2">달마다 가장 낮은 요금으로 떠나는 날</h2><p className="sgl-sub">달마다 1인 요금이 낮은 상품과, 그 상품이 그달에 가장 저렴한 출발일이에요</p></div></div>
          <Rail label="달마다 가장 낮은 요금의 출발일">{tickets.map((t) => <Ticket key={`${t.pkg.id}|${t.dep.d}`} pick={t} />)}</Rail>
        </section>
      )}

      <HomeSections sections={sections.filter((x) => x.place !== "above")} />

      {posters.length > 0 && (
        <section className="sgl-sec" id="posters">
          <div className="sgl-sec__head"><div><h2 className="sgl-h2">포스터 상품</h2><p className="sgl-sub">일정과 요금은 포스터에서 확인하시고, 출발일 · 인원에 맞는 안내는 상담으로 받아 보세요.</p></div></div>
          <Rail label="포스터 상품">
            {posters.map((p) => (
              <Link key={p.id} href={posterHref(p.id)} className="sgl-poster">
                {/* eslint-disable-next-line @next/next/no-img-element -- 비공개 저장소의 이미지를 공개 여부를 확인하는 경로로 내보낸다 */}
                <img src={p.image} alt={p.alt} loading="lazy" />
                <span className="sgl-poster__body"><b>{p.title}</b>{(p.region || p.period) && <small>{[p.region, p.period].filter(Boolean).join(" · ")}</small>}{p.booking && <span className="is-price">1인 {won(p.booking.price)} · 예약 가능</span>}</span>
              </Link>
            ))}
          </Rail>
        </section>
      )}

      <section className="sgl-sec" id="how">
        <div className="sgl-sec__head"><div><h2 className="sgl-h2">상담부터 결제까지, 한 곳에서</h2><p className="sgl-sub">원하시는 방법으로 시작하세요. 일정이 정해졌다면 바로 예약하셔도 됩니다.</p></div></div>
        <ul className="sgl-steps">
          <li><Emblem name="talk" size={52} /><div><h3>상담</h3><p>일정·인원·예산을 알려 주시면 담당자가 맞는 상품과 출발일을 안내해 드립니다. {config.hours}</p></div></li>
          <li><Emblem name="booking" size={52} /><div><h3>예약</h3><p>상품 화면에서 출발일별 요금을 확인하고 인원을 골라 예약합니다. {config.notice.booking}</p></div></li>
          <li><Emblem name="pay" size={52} /><div><h3>결제</h3><p>{pay ? `${pay}로 결제할 수 있습니다. ` : "결제 방법은 담당자가 안내해 드립니다. "}{config.notice.payment}</p></div></li>
        </ul>
      </section>

      <section className="sgl-sec" id="consult">
        <div className="sgl-cta">
          <HoleMap />
          <div><h2 className="sgl-h2">원하는 일정이 따로 있으신가요?</h2><p>단체, 다른 출발일, 골프장 지정처럼 화면에 없는 조건도 상담으로 맞춰 드립니다.</p></div>
          <div className="sgl-cta__acts">
            <Link href="/sgl/consult" className="sgl-btn sgl-btn--full">상담 신청하기</Link>
            <a href={`tel:${config.tel}`} className="sgl-btn sgl-btn--line sgl-btn--full"><Icon name="phone" size={18} /> {config.tel}</a>
            {config.kakaoUrl && <a href={config.kakaoUrl} target="_blank" rel="noreferrer" className="sgl-btn sgl-btn--line sgl-btn--full"><Icon name="chat" size={18} /> 카카오톡 상담</a>}
          </div>
        </div>
      </section>

      {faqs.length > 0 && (
        <section className="sgl-sec" id="faq">
          <div className="sgl-sec__head"><h2 className="sgl-h2">자주 묻는 질문</h2></div>
          <div className="sgl-faq">
            {faqs.map((f) => <details key={f.id}><summary>{f.q}<Icon name="chevron" size={20} /></summary><div className="sgl-faq__a"><p>{f.a}</p></div></details>)}
          </div>
        </section>
      )}

      {inquiryOpen && <Link href="/sgl-inquiry" className="sgl-fab"><Icon name="chat" size={20} /> 문의하기</Link>}
    </div>
  );
}
