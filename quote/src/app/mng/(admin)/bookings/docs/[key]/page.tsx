import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PageHead from "@/components/PageHead";
import PrintButton from "@/components/PrintButton";
import { decodeId } from "@/lib/api";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { hrefOf, oneOf, str } from "@/lib/period";
import { arrangeScope } from "@/lib/sgl/config";
import { findTrip, tripDocument, type TripDoc } from "@/lib/trips/docs";
import { DOC_KINDS, DOC_LABEL, docHref, fullDay, shortDay, type DocKind } from "@/lib/trips/labels";
import { TRIP_STATUS_LABEL, type TripStatus } from "@/lib/trips/service";

export const dynamic = "force-dynamic";

/** 확정서는 '예약확정' 상태일 때만 그 이름으로 나간다. 그 전에는 '예약 확인서' */
const titleOf = (kind: DocKind, status: TripStatus) => (kind === "confirm" && status !== "confirmed" ? "예약 확인서" : DOC_LABEL[kind]);
const won = (v: number) => `${krw(v)}원`;
/** 인쇄 용지. 이 화면이 열려 있는 동안에만 적용된다 */
const PAGE_CSS = "@page { size: A4; margin: 12mm 13mm; }";

export async function generateMetadata({ params, searchParams }: PageProps<"/mng/bookings/docs/[key]">): Promise<Metadata> {
  const [{ key }, sp] = await Promise.all([params, searchParams]);
  const t = await findTrip(decodeId(key));
  // 브라우저가 PDF 파일 이름으로 쓴다
  return { title: t && t.status !== "cancelled" ? `${titleOf(oneOf(sp.doc, DOC_KINDS, "confirm"), t.status)} ${t.code}` : "예약 문서" };
}

/** 예약관리 › 예약 문서: 예약(행사) 한 건의 예약 확정서 · 여행 일정표를 인쇄·PDF 저장용으로 연다. 고객에게 나가는 문서라 원가·마진·지급 금액은 없다 */
export default async function BookingDocPage({ params, searchParams }: PageProps<"/mng/bookings/docs/[key]">) {
  const [{ key: raw }, sp] = await Promise.all([params, searchParams]);
  const kind = oneOf(sp.doc, DOC_KINDS, "confirm");
  const memo = str(sp.memo) !== "off";
  const today = todayKst();
  const d = await tripDocument(decodeId(raw), { today, memo });
  if (!d) notFound();
  const t = d.trip;
  const cancelled = t.status === "cancelled";
  const title = titleOf(kind, t.status);
  const here = (k: DocKind, m = memo) => hrefOf(docHref(t.key), { doc: k === "confirm" ? undefined : k, memo: m ? undefined : "off" });
  const note = "rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]";
  const warn = "rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]";
  return (
    <>
      <div className="doc-noprint flex flex-col gap-4">
        <PageHead
          crumb="상담/예약"
          title="예약 문서"
          desc={<><Link href="/mng/bookings/status" className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 예약 현황</Link> · <Link href={t.href} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.code}</Link>{t.settlementId && t.bookingId ? <> · 정산 <Link href={`/mng/settlements/${t.settlementId}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{t.settlementCode}</Link></> : null} · {t.productName || "상품명 없음"}. 고객에게 보내는 문서라 원가·마진·거래처 지급 금액은 싣지 않습니다.{cancelled ? "" : " ‘인쇄 · PDF 저장’을 누르면 아래 종이만 인쇄됩니다."}</>}
          actions={<>
            <nav className="flex flex-wrap gap-1.5" aria-label="문서 종류">{DOC_KINDS.map((k) => <Link key={k} href={here(k)} aria-current={k === kind ? "page" : undefined} className={`admin-btn ${k === kind ? "admin-btn--primary" : "admin-btn--light"}`}><i className={k === "confirm" ? "ri-file-list-3-line" : "ri-route-line"} /> {DOC_LABEL[k]}</Link>)}</nav>
            {!cancelled && <PrintButton />}
          </>}
        />
        {!cancelled && kind === "confirm" && t.status !== "confirmed" && <p className={warn}><i className="ri-error-warning-line" /> 아직 ‘{TRIP_STATUS_LABEL[t.status]}’ 상태라 문서 제목이 ‘예약 확인서’로 나옵니다. {arrangeScope(d.outline?.saleType) || "골프장·숙소"} 예약까지 끝나 상태를 ‘예약확정’으로 바꾸면 ‘예약 확정서’가 됩니다.</p>}
        {!cancelled && !d.linked && <p className={warn}><i className="ri-error-warning-line" /> 여행상품과 이어지지 않은 예약이라 일정과 포함·불포함 사항을 채우지 못했습니다(빈칸으로 나옵니다). {t.bookingId ? <>예약의 <Link href={t.href} className="font-bold underline">상품(여행상품) ID</Link>를 채우면 나타납니다.</> : "여행상품에서 만든 정산이면 자동으로 채워집니다."}</p>}
        {!cancelled && d.linked && !t.departDate && <p className={warn}><i className="ri-error-warning-line" /> 출발일이 없어 일정을 만들지 못했습니다.</p>}
        {!cancelled && kind === "confirm" && d.missing.length > 0 && <p className={note}><i className="ri-information-line" /> 설정이 비어 있어 문서에 빈칸으로 나가는 항목이 있습니다 — {d.missing.join(" / ")}. <Link href="/mng/cms/settings/payment" className="font-bold underline">결제 설정 열기</Link></p>}
        {!cancelled && kind === "itinerary" && d.hasMemo && <p className={note}><i className="ri-information-line" /> {memo ? "라운딩 현황에 적은 메모가 일정표에 함께 나갑니다. 수배용 메모처럼 고객에게 보이지 않아야 하는 내용이면 빼고 인쇄하세요." : "라운딩 메모를 빼고 보는 중입니다."} <Link href={here(kind, !memo)} className="font-bold underline">{memo ? "메모 빼기" : "메모 넣기"}</Link></p>}
      </div>
      {cancelled ? (
        <section className="admin-card"><div className="admin-card__body py-12 text-center text-[var(--admin-text-muted)]"><p className="text-base font-bold text-[var(--admin-text-strong)]">취소된 예약입니다</p><p className="mt-2">취소된 예약은 확정서·일정표를 만들지 않습니다.</p></div></section>
      ) : (
        <>
          <style>{PAGE_CSS}</style>
          <article className="doc-sheet">
            <header className="doc-head">
              <div><p className="doc-brand">{d.issuer.brand}</p><p className="doc-company">{d.issuer.company}</p></div>
              <div className="doc-head__title"><h1>{title}</h1><p>발행일 {fullDay(today)}</p></div>
            </header>
            {kind === "confirm" ? <ConfirmDoc d={d} /> : <ItineraryDoc d={d} />}
            <footer className="doc-foot">
              <p><b>{d.issuer.company}</b>{d.issuer.ceo && ` · 대표 ${d.issuer.ceo}`}{d.issuer.bizNo && ` · 사업자등록번호 ${d.issuer.bizNo}`}{d.issuer.license && ` · 관광사업 등록번호 ${d.issuer.license}`}</p>
              <p>{[d.issuer.address, d.issuer.tel && `고객센터 ${d.issuer.tel}${d.issuer.hours ? ` (${d.issuer.hours})` : ""}`].filter(Boolean).join(" · ")}</p>
            </footer>
          </article>
        </>
      )}
    </>
  );
}

/** 두 문서 공용: 예약 내용 표 */
function Summary({ d }: { d: TripDoc }) {
  const t = d.trip;
  return (
    <section className="doc-section">
      <h2>예약 내용</h2>
      <table className="doc-kv">
        <tbody>
          <tr><th>예약번호</th><td>{t.code}</td><th>예약 상태</th><td>{TRIP_STATUS_LABEL[t.status]}</td></tr>
          <tr><th>예약자</th><td>{t.customerName ? `${t.customerName} 님` : ""}</td><th>인원</th><td>{t.people > 0 ? `${t.people}명` : ""}</td></tr>
          <tr><th>출발일</th><td>{fullDay(t.departDate) || "미정"}</td><th>귀국일</th><td>{fullDay(t.returnDate)}{t.nights > 0 && t.returnDate ? ` · ${t.nights}박 ${t.nights + 1}일` : ""}</td></tr>
          <tr><th>상품명</th><td colSpan={3}>{t.productName}</td></tr>
        </tbody>
      </table>
    </section>
  );
}

function ConfirmDoc({ d }: { d: TripDoc }) {
  const t = d.trip;
  const rounds = d.days.flatMap((day) => day.events.filter((e) => e.kind === "golf").map((e) => ({ ...e, date: day.date })));
  const hasPlan = d.flights.length > 0 || d.stays.length > 0 || rounds.length > 0;
  return (
    <>
      <p className="doc-lead">{t.customerName ? <><b>{t.customerName}</b> 님의 </> : null}{t.status === "confirmed" ? "예약이 아래와 같이 확정되었습니다." : "예약 내용을 아래와 같이 안내해 드립니다."}</p>
      <Summary d={d} />
      {hasPlan && (
        <section className="doc-section">
          <h2>일정 요약</h2>
          <table className="doc-kv">
            <tbody>
              {d.flights.length > 0 && <tr><th>항공</th><td><ul className="doc-lines">{d.flights.map((f) => <li key={f.label}><span className="doc-tag">{f.label}</span>{shortDay(f.date)} · {f.airline} {f.flightNo} · {f.from} {f.dep} → {f.to} {f.arr}</li>)}</ul></td></tr>}
              {d.stays.length > 0 && <tr><th>숙박</th><td><ul className="doc-lines">{d.stays.map((s) => <li key={`${s.checkIn}|${s.hotel}`}>{s.hotel} · {shortDay(s.checkIn)} ~ {shortDay(s.checkOut)} · {s.nights}박</li>)}</ul></td></tr>}
              {rounds.length > 0 && <tr><th>골프</th><td><ul className="doc-lines">{rounds.map((r, i) => <li key={i}>{shortDay(r.date)} · {r.title} · {r.detail}{r.time ? ` · 티오프 ${r.time}` : ""}</li>)}</ul></td></tr>}
            </tbody>
          </table>
          {d.outline?.note && <p className="doc-small">{d.outline.note}</p>}
        </section>
      )}
      <section className="doc-section">
        <h2>결제 내역</h2>
        <div className="doc-pay">
          <div><span>판매금액</span><b>{t.saleAmount > 0 ? won(t.saleAmount) : "-"}</b></div>
          <div><span>입금액</span><b>{won(t.paidAmount)}</b></div>
          <div className="is-key"><span>잔금</span><b>{t.saleAmount > 0 ? won(Math.max(0, t.receivable)) : "-"}</b>{t.receivable < 0 ? <em>초과 입금 {won(-t.receivable)}</em> : t.saleAmount > 0 && t.receivable === 0 ? <em>완납</em> : null}</div>
        </div>
        {t.receivable > 0 && (
          <table className="doc-kv doc-kv--tight">
            <tbody>
              <tr><th>입금 계좌</th><td>{d.bank ? [d.bank.name, d.bank.account, d.bank.holder && `예금주 ${d.bank.holder}`].filter(Boolean).join(" · ") : ""}</td></tr>
              {d.balanceDue && <tr><th>잔금 기한</th><td>{fullDay(d.balanceDue)}까지</td></tr>}
            </tbody>
          </table>
        )}
      </section>
      {d.outline && (
        <section className="doc-section doc-two">
          <div><h2>포함 사항</h2><ul className="doc-list">{d.outline.includes.map((x) => <li key={x}>{x}</li>)}</ul></div>
          <div><h2>불포함 사항</h2><ul className="doc-list">{d.outline.excludes.map((x) => <li key={x}>{x}</li>)}</ul></div>
        </section>
      )}
      {d.notices.length > 0 && (
        <section className="doc-section doc-notice">
          <h2>안내 사항</h2>
          {d.notices.map((n) => <div key={n.title}><h3>{n.title}</h3><ul className="doc-list">{n.lines.map((x) => <li key={x}>{x}</li>)}</ul></div>)}
        </section>
      )}
    </>
  );
}

function ItineraryDoc({ d }: { d: TripDoc }) {
  return (
    <>
      <Summary d={d} />
      <section className="doc-section doc-section--flow">
        <h2>일정</h2>
        <table className="doc-table">
          <thead><tr><th>일차</th><th>날짜</th><th>시간</th><th>일정</th><th>숙박</th></tr></thead>
          {d.days.map((day) => {
            const rows = day.events.length ? day.events : [null];
            return (
              <tbody key={day.date}>
                {rows.map((e, i) => (
                  <tr key={i}>
                    {i === 0 && <td rowSpan={rows.length} className="doc-table__day">{day.n}일차</td>}
                    {i === 0 && <td rowSpan={rows.length} className="doc-table__date">{shortDay(day.date)}</td>}
                    <td className="doc-table__time">{e ? e.time || (e.kind === "golf" ? <span className="doc-muted">티오프 미정</span> : "") : ""}</td>
                    <td>{e && <><b><i className={e.kind === "flight" ? "ri-plane-line" : e.kind === "return" ? "ri-home-4-line" : "ri-flag-2-line"} /> {e.title}</b>{e.detail && <span className="doc-table__detail">{e.detail}</span>}{e.memo && <span className="doc-table__memo">{e.memo}</span>}</>}</td>
                    {i === 0 && <td rowSpan={rows.length} className="doc-table__stay">{day.stay}</td>}
                  </tr>
                ))}
              </tbody>
            );
          })}
          {!d.days.length && <tbody><tr><td colSpan={5} className="doc-table__empty">&nbsp;</td></tr></tbody>}
        </table>
        {d.outline?.note && <p className="doc-small">{d.outline.note}</p>}
        {d.flights.length > 0 && <p className="doc-small">항공편 시간은 항공사 사정에 따라 바뀔 수 있습니다.</p>}
      </section>
    </>
  );
}
