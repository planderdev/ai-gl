import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formMember } from "@/lib/members/mypage";
import { guardSite } from "@/lib/sgl/access";
import { findDeparture, loadCatalog } from "@/lib/sgl/catalog";
import { addDaysIso, arrangeScope, cancelPolicy, dateKo, depositOf, sized, won } from "@/lib/sgl/config";
import { findPoster, posterHref } from "@/lib/sgl/posters";
import { BookForm } from "../_ui/Forms";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "예약하기", robots: { index: false } };
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/**
 * 예약 작성: 상세에서 고른 일정·출발일·인원을 서버가 다시 확인하고 금액을 계산해 보여 준다.
 * 예약 대상은 여행상품(`sheet`) 아니면 ‘예약 받기’를 켠 포스터 상품(`poster`)이다. 포스터 상품의 금액은 포스터에 적은 1인 요금 × 인원(여행상품과 이어지지 않는다).
 */
export default async function BookPage({ searchParams }: Props) {
  const access = await guardSite();
  if (!access.allowed) return null;
  const sp = await searchParams;
  const { config } = access;
  const pax = (min: number, max: number) => Math.min(max, Math.max(min, Math.round(Number(one(sp.pax))) || min));
  const cancel = cancelPolicy(config);

  let v: { back: string; backLabel: string; title: string; photo: string; poster: boolean; sheetId: string; posterId: string; date: string; people: number; unit: number; rows: [string, string][]; scope: string; note: string };
  if (one(sp.poster)) {
    const p = await findPoster(one(sp.poster));
    if (!p) redirect("/#posters");
    const date = one(sp.date);
    if (!p.booking || !p.booking.departures.includes(date)) redirect(posterHref(p.id));
    const people = pax(config.minPax, config.maxPax), { nights, price } = p.booking;
    v = {
      back: posterHref(p.id), backLabel: p.title, title: p.title, photo: p.image, poster: true, sheetId: "", posterId: p.id, date, people, unit: price, scope: "", note: "",
      rows: [...(nights > 0 ? [["일정", `${nights}박 ${nights + 1}일`] as [string, string]] : []), ["가는 날", dateKo(date)], ...(nights > 0 ? [["오는 날", dateKo(addDaysIso(date, nights))] as [string, string]] : []), ...(p.region ? [["지역", p.region] as [string, string]] : [])],
    };
  } else {
    const catalog = await loadCatalog();
    const hit = findDeparture(catalog, one(sp.sheet), one(sp.date));
    if (!hit) redirect("/#stays");
    const { pkg, sheet, dep } = hit;
    const back = `/sgl/p/${encodeURIComponent(pkg.id)}?sheet=${encodeURIComponent(sheet.id)}&date=${dep.d}`;
    if (dep.s !== "o" || dep.p == null) redirect(back);
    const people = pax(config.minPax, config.maxPax);
    v = {
      back, backLabel: pkg.title, title: pkg.title, photo: sized(pkg.image, 700), poster: false, sheetId: sheet.id, posterId: "", date: dep.d, people, unit: dep.p, scope: arrangeScope(sheet.saleType),
      note: sheet.paxBasis && people !== sheet.paxBasis ? `${sheet.paxBasis}인 기준 요금입니다. 인원이 다르면 요금이 달라질 수 있으며, 담당자가 확정 금액을 안내해 드립니다.` : "",
      rows: [["일정", sheet.label], ["가는 날", dateKo(dep.d)], ["오는 날", dateKo(addDaysIso(dep.d, sheet.nights))], ["숙박", sheet.stay], ...(sheet.careFee ? [["현지 케어비", `1인 ${won(sheet.careFee.krw)} 별도 (${sheet.careFee.pay === "prepaid" ? "출발 전" : "현지에서"} 지불)`] as [string, string]] : [])],
    };
  }
  const total = v.unit * v.people;
  const deposit = depositOf(total, v.people, config);

  return (
    <div className="sgl-page">
      <div className="sgl-narrow">
        <nav className="sgl-crumb" aria-label="현재 위치"><Link href="/">홈</Link><span aria-hidden>›</span><Link href={v.back}>{v.backLabel}</Link><span aria-hidden>›</span><span>예약하기</span></nav>
        <h1 className="sgl-h1" style={{ marginBottom: 32 }}>예약하기</h1>
        <div className="sgl-two">
          <section className="sgl-panel sgl-panel--plain">
            <h2 className="sgl-h3">예약자 정보</h2>
            <BookForm sheetId={v.sheetId} posterId={v.posterId} date={v.date} people={v.people} tel={config.tel} cancelSummary={cancel} scope={v.scope} me={await formMember()} policy={config.privacy} />
          </section>
          <aside className="sgl-panel">
            {/* eslint-disable-next-line @next/next/no-img-element -- 포스터 이미지는 공개 여부를 확인하는 경로로 내보낸다 */}
            {v.poster ? <img src={v.photo} alt="" className="sgl-sum-photo" /> : <div className="sgl-sum-photo" style={{ backgroundImage: `url("${v.photo}")` }} />}
            <h2 className="sgl-h3">{v.title}</h2>
            <dl className="sgl-sum">
              {v.rows.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
              <div><dt>인원</dt><dd>{v.people}명</dd></div>
              <div><dt>1인 요금</dt><dd>{won(v.unit)}</dd></div>
              <div className="is-total"><dt>총 금액</dt><dd>{won(total)}</dd></div>
            </dl>
            {deposit != null && <p className="sgl-note">예약금 {won(deposit)}만 먼저 결제하고, 잔금은 출발 {config.balanceDueDays}일 전까지 내실 수 있습니다.</p>}
            {v.note && <p className="sgl-note">{v.note}</p>}
            {v.poster && <p className="sgl-note">포스터에 안내된 일정 · 포함 사항 기준 요금입니다. 예약을 접수하면 담당자가 자리를 확인해 안내해 드립니다.</p>}
            <p className="sgl-small" style={{ marginTop: 14 }}><Link href={v.back} className="sgl-linkbtn">{v.poster ? "출발일·인원 바꾸기" : "일정·인원 바꾸기"}</Link></p>
          </aside>
        </div>
      </div>
    </div>
  );
}
