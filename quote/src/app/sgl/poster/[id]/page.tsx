import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { decodeId } from "@/lib/api";
import { guardSite, siteAccess } from "@/lib/sgl/access";
import { dateKo, won } from "@/lib/sgl/config";
import { findPoster } from "@/lib/sgl/posters";
import { Icon } from "../../_ui/icons";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!(await siteAccess()).allowed) return {};
  const p = await findPoster(decodeId((await params).id)).catch(() => null);
  return p ? { title: p.title, description: p.summary || `${p.title} — 포스터로 보는 골프여행 상품` } : {};
}

/**
 * 포스터 상품 상세: 이미지 한 장 + 상담 문의. ‘예약 받기’를 켜고 1인 요금 · 출발일을 적은 포스터(`booking`)에는 출발일 · 인원을 골라 예약으로 가는 칸이 함께 보인다.
 * 일정표 · 요금표는 없다(일정과 포함 사항은 포스터 그림으로 안내).
 * 공개 상태인 포스터만 열린다 — 숨김 · 임시저장은 관리자에게도 404(관리자는 등록 화면의 미리 보기로 본다).
 */
export default async function PosterPage({ params }: Props) {
  const access = await guardSite();
  if (!access.allowed) return null;
  const p = await findPoster(decodeId((await params).id));
  if (!p) notFound();
  const { config } = access;
  const bk = p.booking;
  const meta = [p.region, p.period].filter(Boolean).join(" · ");
  return (
    <div className="sgl-page">
      <div className="sgl-narrow">
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/sgl">홈</Link><span aria-hidden>›</span><Link href="/sgl#posters">포스터 상품</Link><span aria-hidden>›</span><span>{p.title}</span></nav>
        <h1 className="sgl-h1">{p.title}</h1>
        {meta && <p className="sgl-sub" style={{ marginBottom: 26 }}>{meta}</p>}
        <div className="sgl-two" style={{ marginTop: meta ? 0 : 26 }}>
          <section className="sgl-poster-view">
            {/* eslint-disable-next-line @next/next/no-img-element -- 비공개 저장소의 이미지를 공개 여부를 확인하는 경로로 내보낸다 */}
            <img src={p.image} alt={p.alt} />
          </section>
          <aside>
            {bk ? (
              <div className="sgl-panel">
                <h2 className="sgl-h3">예약하기</h2>
                {p.summary && <p style={{ margin: "0 0 14px", whiteSpace: "pre-line" }}>{p.summary}</p>}
                <dl className="sgl-sum">
                  <div><dt>1인 요금</dt><dd>{won(bk.price)}</dd></div>
                  {bk.nights > 0 && <div><dt>일정</dt><dd>{bk.nights}박 {bk.nights + 1}일</dd></div>}
                </dl>
                {/* 금액은 예약 화면과 접수할 때 서버가 포스터 기록에서 다시 계산한다(여기서는 출발일 · 인원만 고른다) */}
                <form action="/sgl/book" method="get" className="sgl-form" style={{ marginTop: 18 }}>
                  <input type="hidden" name="poster" value={p.id} />
                  <div><label className="sgl-label" htmlFor="poster-date">출발일</label><select id="poster-date" name="date" className="sgl-input" required defaultValue={bk.departures[0]}>{bk.departures.map((d) => <option key={d} value={d}>{dateKo(d)}</option>)}</select></div>
                  <div><label className="sgl-label" htmlFor="poster-pax">인원</label><select id="poster-pax" name="pax" className="sgl-input" defaultValue={config.minPax}>{Array.from({ length: Math.max(1, config.maxPax - config.minPax + 1) }, (_, i) => config.minPax + i).map((n) => <option key={n} value={n}>{n}명</option>)}</select></div>
                  <button type="submit" className="sgl-btn sgl-btn--full">예약하기 <Icon name="arrow" size={18} /></button>
                </form>
                <p className="sgl-muted" style={{ margin: "14px 0 18px" }}>포스터에 안내된 일정 · 포함 사항 기준 1인 요금입니다. 다른 출발일이나 {config.maxPax}명을 넘는 인원은 상담으로 문의해 주세요. 상담 시간 {config.hours}</p>
                <div style={{ display: "grid", gap: 10 }}>
                  <Link href={`/sgl/consult?poster=${encodeURIComponent(p.id)}`} className="sgl-btn sgl-btn--line sgl-btn--full">상담 문의하기</Link>
                  <a href={`tel:${config.tel}`} className="sgl-btn sgl-btn--line sgl-btn--full"><Icon name="phone" size={18} /> {config.tel}</a>
                  {config.kakaoUrl && <a href={config.kakaoUrl} target="_blank" rel="noreferrer" className="sgl-btn sgl-btn--line sgl-btn--full"><Icon name="chat" size={18} /> 카카오톡 상담</a>}
                </div>
              </div>
            ) : (
              <div className="sgl-panel">
                <h2 className="sgl-h3">상담으로 안내해 드립니다</h2>
                {p.summary && <p style={{ margin: "0 0 14px", whiteSpace: "pre-line" }}>{p.summary}</p>}
                <p className="sgl-muted" style={{ margin: "0 0 18px" }}>출발일 · 인원에 따른 요금과 예약 가능 여부는 상담으로 확인해 드립니다. 상담 시간 {config.hours}</p>
                <div style={{ display: "grid", gap: 10 }}>
                  <Link href={`/sgl/consult?poster=${encodeURIComponent(p.id)}`} className="sgl-btn sgl-btn--full">상담 문의하기 <Icon name="arrow" size={18} /></Link>
                  <a href={`tel:${config.tel}`} className="sgl-btn sgl-btn--line sgl-btn--full"><Icon name="phone" size={18} /> {config.tel}</a>
                  {config.kakaoUrl && <a href={config.kakaoUrl} target="_blank" rel="noreferrer" className="sgl-btn sgl-btn--line sgl-btn--full"><Icon name="chat" size={18} /> 카카오톡 상담</a>}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
