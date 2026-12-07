import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { decodeId } from "@/lib/api";
import { guardSite, siteAccess } from "@/lib/sgl/access";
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
 * 포스터 상품 상세: 이미지 한 장 + 상담 문의. 일정표 · 요금표 · 예약 버튼이 없다(금액과 출발일은 포스터와 상담으로 안내).
 * 공개 상태인 포스터만 열린다 — 숨김 · 임시저장은 관리자에게도 404(관리자는 등록 화면의 미리 보기로 본다).
 */
export default async function PosterPage({ params }: Props) {
  const access = await guardSite();
  if (!access.allowed) return null;
  const p = await findPoster(decodeId((await params).id));
  if (!p) notFound();
  const { config } = access;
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
          </aside>
        </div>
      </div>
    </div>
  );
}
