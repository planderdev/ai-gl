import type { Metadata } from "next";
import Link from "next/link";
import { MEMBER_PATHS } from "@/lib/members/labels";
import { myInquiries, type MyInquiry } from "@/lib/members/mypage";
import { dateKo } from "@/lib/sgl/config";
import { Icon } from "../../_ui/icons";
import { MeShell, requireMember } from "../../_ui/MeShell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "문의 내역", robots: { index: false } };

const CHIP: Record<MyInquiry["state"], string> = { received: "", talking: "is-talk", quoted: "is-talk", confirmed: "is-confirmed", closed: "is-cancelled" };
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * 문의 내역: 로그인한 채 남긴 상담 문의(고객 사이트 상담 폼 · 문의폼)의 접수 내용과 진행 단계.
 * 회원이 접수할 때 적은 내용만 다시 보여 주고, 담당자가 문의관리에서 고친 칸(상품내용 · 출발날짜 · 비고) · 견적 · 결제 기록은 싣지 않는다(`myInquiries`).
 * 진행 상태만 문의관리를 따라간다. 답변은 전화 · 카카오톡으로 드린다 — 여기서 주고받지 않는다.
 */
export default async function MyInquiriesPage() {
  const ctx = await requireMember(MEMBER_PATHS.inquiries);
  if (!ctx) return null;
  const { me, tel } = ctx;
  const list = await myInquiries(me.id);
  return (
    <MeShell me={me} active="inquiries">
      <section className="sgl-me__section" aria-labelledby="me-asks">
        <div className="sgl-me__bar">
          <h2 className="sgl-h3" id="me-asks">상담 문의 {list.length > 0 && <span className="sgl-me__count">{list.length}</span>}</h2>
          <Link className="sgl-btn sgl-btn--line sgl-btn--sm" href="/sgl/consult">새 상담 문의</Link>
        </div>
        {list.length === 0 ? (
          <div className="sgl-empty">
            <b>남긴 문의가 아직 없어요</b>로그인한 채 상담 문의를 남기면 접수 내용과 진행 상황이 여기에 담깁니다.
            <p className="sgl-me__cta"><Link className="sgl-btn" href="/sgl/consult">상담 문의하기</Link></p>
          </div>
        ) : (
          <div className="sgl-asks">
            {list.map((q, i) => (
              <details key={q.key} className="sgl-ask" open={i === 0}>
                <summary>
                  <span className={`sgl-status ${CHIP[q.state]}`}>{q.label}</span>
                  <span className="sgl-ask__title">{q.title}</span>
                  <span className="sgl-ask__date">{q.at}</span>
                  <Icon name="chevron" size={18} className="sgl-ask__mark" />
                </summary>
                <div className="sgl-ask__body">
                  {q.hint && <p className="sgl-note" style={{ marginTop: 0 }}>{q.hint}</p>}
                  <dl className="sgl-member__facts">
                    {q.region && <div><dt>여행지</dt><dd>{q.region}</dd></div>}
                    {q.when && <div><dt>희망 출발</dt><dd>{isDay(q.when) ? `${q.when.slice(0, 4)}년 ${dateKo(q.when)}` : q.when}</dd></div>}
                    {q.people != null && <div><dt>인원</dt><dd>{q.people}명</dd></div>}
                    {q.plan && <div><dt>희망 일정</dt><dd>{q.plan}</dd></div>}
                    {q.contact && <div><dt>연락 방법</dt><dd>{q.contact}</dd></div>}
                  </dl>
                  {q.message && <p className="sgl-ask__msg">{q.message}</p>}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>
      <p className="sgl-small" style={{ marginTop: 28 }}>답변은 남겨 주신 연락처로 전화 · 카카오톡으로 드립니다. 급하시면 고객센터 <a href={`tel:${tel}`}><b>{tel}</b></a>로 연락해 주세요. 로그인하지 않고 남긴 문의는 여기에 보이지 않습니다.</p>
    </MeShell>
  );
}
