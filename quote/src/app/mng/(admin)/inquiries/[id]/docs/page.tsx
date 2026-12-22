import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import PageHead from "@/components/PageHead";
import PrintButton from "@/components/PrintButton";
import { decodeId } from "@/lib/api";
import { sessionActor } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { AIRFARE_NOTICE, ARRANGE_ITEM_LABEL, ARRANGE_KEYS, FLOW_ARRANGE_LABEL, FLOW_DOCS, FLOW_DOC_ICON, FLOW_DOC_LABEL, PAY_KIND_LABEL, PAY_STATUS_LABEL, QUOTE_KIND_LABEL, SCHEDULE_TERMS, checkOutOf, dayShort, dayText, flowDocHref, flowExcelHref, flowHref, isInternalDoc, lineTotal, needsConfirm, periodText, won, type FlowDocKind } from "@/lib/inquiries/flow";
import { docSubject, flowDocData, type FlowDocData } from "@/lib/inquiries/flow-docs";
import { arrangePassports } from "@/lib/inquiries/passports";
import { oneOf } from "@/lib/period";

export const dynamic = "force-dynamic";
const PAGE_CSS = "@page { size: A4; margin: 12mm 13mm; }";
const TITLE: Record<Exclude<FlowDocKind, "pack">, string> = { quote: "견 적 서", booking: "예약서 (Booking Form)", confirm: "확 정 서", itinerary: "일 정 표" };

export async function generateMetadata({ params, searchParams }: PageProps<"/mng/inquiries/[id]/docs">): Promise<Metadata> {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const d = await flowDocData(decodeId(id), todayKst());
  // 브라우저가 PDF 파일 이름으로 쓴다
  return { title: d ? `${docSubject(d)} ${FLOW_DOC_LABEL[oneOf(sp.doc, FLOW_DOCS, "quote")]}` : "문의 문서" };
}

/**
 * 상담/예약 › 문의관리 › 문서: 문의 한 건의 견적서 · 수배서 · 확정서 · 일정표를 인쇄 · PDF 저장용으로 연다.
 * 견적서 · 확정서 · 일정표는 고객 문서, 수배서는 내부 문서(주황색 머리 + ‘내부용’ 표시)다. 현지 현금 수취 기록은 어느 문서에도 없다.
 * 수배서에만 일행의 여권번호 · 만료일이 실린다(2026-12-08 사용자 결정): 로그인한 세션에만 채우고, 여권번호를 실을 때마다 진행 이력에 남는다.
 * 그래서 문서로 가는 링크는 미리 읽지 않게 한다(`prefetch={false}`). Next 는 미리 읽기 헤더를 서버 컴포넌트 · proxy 에 보여 주지 않아 서버에서 가려낼 수 없다 — 링크 쪽에서만 막을 수 있다.
 * 견적서는 받은 양식의 순서를 따른다: 여행정보 → 요금안내(선택안별 총합계) → 상품정보 → 상세일정 → 참고사항 → 결제 안내 → 안내(일정 변경 조건 · 항공 요금 · 취소).
 */
export default async function InquiryDocPage({ params, searchParams }: PageProps<"/mng/inquiries/[id]/docs">) {
  const [{ id: raw }, sp] = await Promise.all([params, searchParams]);
  const kind = oneOf(sp.doc, FLOW_DOCS, "quote");
  const d = await flowDocData(decodeId(raw), todayKst());
  if (!d) notFound();
  const id = d.inquiry.id;
  let passportFail = false;
  if (kind === "booking") d.passports = await arrangePassports(id, await sessionActor(), "print").catch(() => { passportFail = true; return undefined; });
  const pp = d.passports;
  const sheets: Exclude<FlowDocKind, "pack">[] = kind === "pack" ? ["confirm", "itinerary"] : [kind];
  const warn = "rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]";
  const note = "rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]";
  // 선택안이 둘 이상이면 결제용으로 발행했더라도 확인용 견적이다(고객이 아직 고르지 않았다)
  const quoteKind = d.alts.length > 1 && d.quoteKind ? "check" : d.quoteKind;
  return (
    <>
      <div className="doc-noprint flex flex-col gap-4">
        <PageHead
          crumb="상담/예약"
          title="문의 문서"
          desc={<><Link href={flowHref(id)} className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 진행 화면</Link> · {docSubject(d)} · {d.flow.title || "상품명 없음"}. {isInternalDoc(kind) ? "수배서는 현지 수배(컨펌 요청)용 내부 문서입니다. 고객에게 보내지 않습니다." : "고객에게 보내는 문서입니다. 수배 메모 · 담당자 · 결제 메모는 싣지 않습니다."} ‘인쇄 · PDF 저장’을 누르면 아래 문서만 인쇄됩니다.</>}
          actions={<>
            <nav className="flex flex-wrap gap-1.5" aria-label="문서 종류">{FLOW_DOCS.map((k) => <Link key={k} href={flowDocHref(id, k)} prefetch={false} aria-current={k === kind ? "page" : undefined} className={`admin-btn ${k === kind ? "admin-btn--primary" : "admin-btn--light"}`}><i className={FLOW_DOC_ICON[k]} /> {FLOW_DOC_LABEL[k]}</Link>)}</nav>
            <a href={flowExcelHref(id, kind)} download className="admin-btn admin-btn--light"><i className="ri-file-excel-2-line" /> 엑셀</a>
            <PrintButton />
          </>}
        />
        {needsConfirm(kind) && !d.issued && <p className={warn}><i className="ri-error-warning-line" /> 아직 출발 확정 전이라 ‘미리 보기 · 미확정’ 표시가 함께 인쇄됩니다. 진행 화면에서 ‘확정서로 변환하기’를 누르면 정식 문서가 됩니다.</p>}
        {needsConfirm(kind) && d.confirmStale && <p className={warn}><i className="ri-error-warning-line" /> 확정서 · 일정표를 발행({d.confirmVersion}판)한 뒤 문서에 나가는 내용이 바뀌었습니다. 아래 문서는 고친 내용입니다 — 고객에게 다시 보낼 때는 진행 화면의 확정서 탭에서 ‘다시 발행’을 눌러 기록을 남기세요.</p>}
        {kind === "quote" && !d.flow.quote.issuedAt && <p className={warn}><i className="ri-error-warning-line" /> 아직 발행하지 않은 견적서입니다. 진행 화면에서 ‘확인용 견적서 발행’(고객이 보고 고르는 견적) 또는 ‘결제용 견적서 발행’(최종 금액)을 누르면 발행 기록이 남습니다.</p>}
        {kind === "quote" && quoteKind === "check" && <p className={note}><i className="ri-information-line" /> 확인용 견적서입니다. 고객이 확인한 뒤 진행 화면에서 ‘결제용 견적서(최종)’를 발행해야 결제를 요청할 수 있습니다.{d.alts.length > 1 ? ` 선택안 ${d.alts.length}개의 총합계가 따로 나옵니다.` : ""}</p>}
        {kind === "quote" && !d.cancelLines.length && <p className={note}><i className="ri-information-line" /> 취소 · 환불 안내는 설정 › 취소/환불 설정에 취소 수수료 표를 넣으면 견적서에 함께 나옵니다. <Link href="/mng/cms/settings/cancellation" className="font-bold underline">취소/환불 설정 열기</Link></p>}
        {kind === "booking" && !d.paidOk && <p className={warn}><i className="ri-error-warning-line" /> 아직 입금이 확인되지 않은 건입니다. 수배는 결제(선금 또는 전액)가 확인된 뒤에 시작합니다 — 이 수배서에는 ‘결제 확인 전’ 표시가 함께 인쇄됩니다.</p>}
        {kind === "booking" && passportFail && <p className={warn}><i className="ri-error-warning-line" /> 여권 정보를 읽지 못해 여권번호 · 여권만료일 칸이 비어 있습니다. 새로 고쳐 다시 열어 주세요.</p>}
        {kind === "booking" && pp && !pp.ready && <p className={note}><i className="ri-lock-line" /> 여권 정보 저장이 아직 열려 있지 않아(환경 변수 PASSPORT_KEY) 여권번호 · 여권만료일 칸이 비어 있습니다.</p>}
        {kind === "booking" && pp && pp.shown > 0 && <p className={warn}><i className="ri-lock-2-line" /> 이 수배서에는 일행 {pp.shown}명의 <b>여권번호</b>가 실려 있습니다(고유식별정보). 이 화면을 열거나 엑셀로 받을 때마다 진행 이력에 남습니다. 현지 수배처에 보내는 용도로만 쓰고 다른 곳에 전달하지 마세요.</p>}
        {kind === "booking" && pp && pp.failed > 0 && <p className={warn}><i className="ri-error-warning-line" /> {pp.failed}명의 여권번호는 저장할 때와 열쇠(PASSPORT_KEY)가 달라 풀지 못해 빈칸으로 나갑니다.</p>}
        {kind === "booking" && pp && pp.ready && !pp.shown && !pp.failed && <p className={note}><i className="ri-information-line" /> 저장된 여권번호가 없어 여권번호 칸이 비어 있습니다. 진행 화면 수배서 탭의 ‘여권 정보’에서 넣으면 이 문서에 실립니다.</p>}
        {kind === "quote" && d.quoteStale && <p className={warn}><i className="ri-error-warning-line" /> 견적서를 발행한 뒤 총액이 바뀌었습니다({won(d.flow.quote.total ?? 0)} → {won(d.total)}). 진행 화면에서 다시 발행하세요.</p>}
        {!isInternalDoc(kind) && kind !== "itinerary" && !d.bank && <p className={note}><i className="ri-information-line" /> 입금 계좌는 설정 › 결제 설정에서 ‘예약 문서에 계좌 표시’를 켜야 문서에 나옵니다. <Link href="/mng/cms/settings/payment" className="font-bold underline">결제 설정 열기</Link></p>}
      </div>
      <style>{PAGE_CSS}</style>
      {sheets.map((k) => (
        <article key={k} className={`doc-sheet ${isInternalDoc(k) ? "doc-sheet--internal" : ""}`}>
          {isInternalDoc(k) && <p className="doc-internal"><i className="ri-lock-2-line" /> 내부용 · 현지 수배(컨펌 요청) 문서 — 고객에게 보내지 않습니다</p>}
          <header className="doc-head">
            <div><p className="doc-brand">{d.issuer.brand}</p><p className="doc-company">{d.issuer.company}</p></div>
            <div className="doc-head__title"><h1>{TITLE[k]}</h1><p>{needsConfirm(k) && !d.issued ? <b className="doc-draft">미리 보기 · 미확정</b> : null}{k === "booking" && !d.paidOk ? <b className="doc-draft">결제 확인 전</b> : null}{k === "quote" && quoteKind ? <b className="doc-kind">{QUOTE_KIND_LABEL[quoteKind]}{quoteKind === "pay" ? " · 최종" : ""}</b> : null} 발행일 {dayText(d.today)}{k === "quote" && d.flow.quote.version > 1 ? ` · ${d.flow.quote.version}판` : ""}{needsConfirm(k) && d.issued && d.confirmVersion > 1 ? ` · ${d.confirmVersion}판` : ""}</p></div>
          </header>
          {k === "quote" && <QuoteDoc d={d} final={quoteKind === "pay"} />}
          {k === "booking" && <BookingDoc d={d} />}
          {k === "confirm" && <ConfirmDoc d={d} />}
          {k === "itinerary" && <ItineraryDoc d={d} />}
          <footer className="doc-foot">
            <p><b>{d.issuer.company}</b>{d.issuer.ceo && ` · 대표 ${d.issuer.ceo}`}{d.issuer.bizNo && ` · 사업자등록번호 ${d.issuer.bizNo}`}{d.issuer.license && ` · 관광사업 등록번호 ${d.issuer.license}`}</p>
            <p>{[d.issuer.address, d.issuer.tel && `고객센터 ${d.issuer.tel}${d.issuer.hours ? ` (${d.issuer.hours})` : ""}`].filter(Boolean).join(" · ")}</p>
          </footer>
        </article>
      ))}
    </>
  );
}

function Summary({ d }: { d: FlowDocData }) {
  const f = d.flow;
  return (
    <section className="doc-section">
      <h2>예약정보</h2>
      <table className="doc-kv">
        <tbody>
          <tr><th>행사명</th><td>{f.code || f.title}</td><th>예약자명</th><td>{f.bookerName ? `${f.bookerName} 님` : ""}</td></tr>
          <tr><th>출발일</th><td>{dayText(f.departDate) || "미정"}</td><th>인원</th><td>{f.people > 0 ? `${f.people}명` : ""}</td></tr>
          <tr><th>도착일</th><td>{dayText(f.returnDate)}</td><th>행사기간</th><td>{periodText(f)}</td></tr>
          {f.code && f.title && <tr><th>상품명</th><td colSpan={3}>{f.title}</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
function Price({ d, title = "판매요금" }: { d: FlowDocData; title?: string }) {
  const f = d.flow;
  return (
    <section className="doc-section">
      <h2>{title}</h2>
      <table className="doc-table doc-grid">
        <thead><tr><th>판매항목</th><th>요금구분</th><th>구분</th><th className="doc-num">금액</th><th className="doc-num">인원</th><th className="doc-num">합계금액</th></tr></thead>
        <tbody>
          {f.priceLines.map((l) => <tr key={l.id}><td>{l.item}{d.alts.length > 1 && l.alt?.trim() ? <span className="doc-table__detail">{l.alt.trim()}</span> : null}</td><td>{l.fareType}</td><td>{l.paxType}</td><td className="doc-num">{won(l.unit)}</td><td className="doc-num">{l.qty}</td><td className="doc-num">{won(lineTotal(l))}</td></tr>)}
          {!f.priceLines.length && <tr><td colSpan={6}>&nbsp;</td></tr>}
          {f.discount > 0 && <tr><td colSpan={5} className="doc-num">할인{f.discountNote ? ` (${f.discountNote})` : ""}</td><td className="doc-num">−{won(f.discount)}</td></tr>}
          {d.alts.map((a) => <tr key={a.alt} className="doc-total"><td colSpan={5} className="doc-num">총합계{d.alts.length > 1 ? ` · ${a.alt}` : ""}{a.perPerson != null && a.total > 0 ? <span className="doc-muted"> (1인 {won(a.perPerson)})</span> : null}</td><td className="doc-num">{won(a.total)}</td></tr>)}
        </tbody>
      </table>
    </section>
  );
}
function Trip({ d, reservationNo }: { d: FlowDocData; reservationNo: boolean }) {
  const f = d.flow;
  return (
    <>
      <section className="doc-section">
        <h2>항공정보</h2>
        <table className="doc-table doc-grid">
          <thead><tr><th>구분</th><th>항공사</th><th>항공편</th><th>출발일자</th><th>출발시간</th><th>출발지</th><th>도착지</th><th>도착일자</th><th>도착시간</th></tr></thead>
          <tbody>
            {f.flights.map((x) => <tr key={x.id}><td>{x.label === "out" ? "출발편" : "도착편"}</td><td>{x.airline}</td><td>{x.flightNo}</td><td>{dayShort(x.date)}</td><td>{x.dep}</td><td>{x.from}</td><td>{x.to}</td><td>{dayShort(x.arrDate)}</td><td>{x.arr}</td></tr>)}
            {!f.flights.length && <tr><td colSpan={9}>{f.saleType === "land" ? "항공권은 고객이 직접 준비합니다" : " "}</td></tr>}
          </tbody>
        </table>
      </section>
      <section className="doc-section">
        <h2>숙박정보</h2>
        <table className="doc-table doc-grid">
          <thead><tr><th>호텔명</th><th>룸타입</th><th>체크인</th><th>박수</th><th>체크아웃</th><th>방수</th>{reservationNo && <th>호텔예약번호</th>}</tr></thead>
          <tbody>
            {f.stays.map((s) => <tr key={s.id}><td>{s.hotel}</td><td>{s.roomType}</td><td>{dayShort(s.checkIn)}</td><td>{s.nights || ""}</td><td>{dayShort(checkOutOf(s))}</td><td>{s.rooms || ""}</td>{reservationNo && <td>{s.reservationNo}</td>}</tr>)}
            {!f.stays.length && <tr><td colSpan={reservationNo ? 7 : 6}>&nbsp;</td></tr>}
          </tbody>
        </table>
      </section>
      <section className="doc-section">
        <h2>골프장정보</h2>
        <table className="doc-table doc-grid">
          <thead><tr><th>골프장명</th><th>라운딩일자</th><th>티업시간</th><th>홀수</th><th>비고</th></tr></thead>
          <tbody>
            {f.rounds.map((g) => <tr key={g.id}><td>{g.course}</td><td>{dayShort(g.date)}</td><td>{g.teeOff}</td><td>{g.holes ? `${g.holes}H` : ""}</td><td>{g.memo}</td></tr>)}
            {!f.rounds.length && <tr><td colSpan={5}>&nbsp;</td></tr>}
          </tbody>
        </table>
      </section>
    </>
  );
}
function Notes({ d }: { d: FlowDocData }) {
  const f = d.flow;
  if (!f.includes.length && !f.excludes.length) return null;
  return (
    <section className="doc-section doc-two">
      <div><h2>포함사항</h2><ul className="doc-list">{f.includes.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      <div><h2>불포함사항</h2><ul className="doc-list">{f.excludes.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
    </section>
  );
}
function Bank({ d }: { d: FlowDocData }) {
  return d.bank ? <tr><th>입금 계좌</th><td colSpan={3}>{[d.bank.name, d.bank.account, d.bank.holder && `예금주 ${d.bank.holder}`].filter(Boolean).join(" · ")}</td></tr> : null;
}

function QuoteDoc({ d, final }: { d: FlowDocData; final: boolean }) {
  const f = d.flow;
  const live = f.payments.filter((p) => p.status !== "cancelled");
  const hotels = [...new Set(f.stays.map((x) => [x.hotel, x.roomType].filter(Boolean).join(" ")).filter(Boolean))];
  const courses = [...new Set(f.rounds.map((g) => g.course).filter(Boolean))];
  const holes = f.rounds.reduce((a, g) => a + (g.holes || 0), 0);
  return (
    <>
      <p className="doc-lead">{f.bookerName ? <><b>{f.bookerName}</b> 님께 </> : null}{final ? "확인하신 내용으로 최종 견적(결제 금액)을 안내해 드립니다." : "아래와 같이 견적을 안내해 드립니다."}</p>
      <section className="doc-section">
        <h2>여행정보</h2>
        <table className="doc-kv">
          <tbody>
            <tr><th>상품명</th><td colSpan={3}>{f.title || f.code}</td></tr>
            <tr><th>여행기간</th><td colSpan={3}>{[dayText(f.departDate), dayText(f.returnDate)].filter(Boolean).join(" ~ ") || "미정"} {periodText(f)}</td></tr>
            <tr><th>예약자</th><td>{f.bookerName ? `${f.bookerName} 님` : ""}</td><th>인원</th><td>{f.people > 0 ? `${f.people}명` : ""}</td></tr>
          </tbody>
        </table>
      </section>
      <Price d={d} title="요금안내" />
      {(hotels.length > 0 || courses.length > 0 || f.includes.length > 0 || f.excludes.length > 0) && (
        <section className="doc-section">
          <h2>상품정보</h2>
          <table className="doc-kv">
            <tbody>
              {hotels.length > 0 && <tr><th>호텔</th><td>{hotels.join(" · ")}</td></tr>}
              {courses.length > 0 && <tr><th>이용 골프장</th><td>{courses.join(" · ")}{holes > 0 ? ` (총 ${holes}홀)` : ""}</td></tr>}
              {f.includes.length > 0 && <tr><th>포함사항</th><td><ol className="doc-list doc-list--num">{f.includes.map((x, i) => <li key={i}>{x}</li>)}</ol></td></tr>}
              {f.excludes.length > 0 && <tr><th>불포함사항</th><td><ol className="doc-list doc-list--num">{f.excludes.map((x, i) => <li key={i}>{x}</li>)}</ol></td></tr>}
            </tbody>
          </table>
        </section>
      )}
      {d.days.some((day) => day.lines.length > 0) && (
        <section className="doc-section doc-section--flow">
          <h2>상세일정</h2>
          <table className="doc-table doc-grid">
            <thead><tr><th>날짜</th><th>일정</th><th>식사</th></tr></thead>
            {d.days.map((day) => (
              <tbody key={day.n}>
                <tr>
                  <td className="doc-table__day">{day.n}일차{day.date && <span className="doc-table__detail">{dayShort(day.date)}</span>}</td>
                  <td><ul className="doc-lines">{day.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></td>
                  <td className="doc-table__stay"><ul className="doc-lines">{day.meals.map((m) => <li key={m}>{m}</li>)}</ul></td>
                </tr>
              </tbody>
            ))}
          </table>
        </section>
      )}
      {f.quoteNote.trim() && (
        <section className="doc-section">
          <h2>참고사항</h2>
          <p className="doc-pre">{f.quoteNote.trim()}</p>
        </section>
      )}
      {(live.length > 0 || d.bank) && (
        <section className="doc-section">
          <h2>결제 안내</h2>
          <table className="doc-kv">
            <tbody>
              {live.map((p) => <tr key={p.id}><th>{PAY_KIND_LABEL[p.kind]}</th><td>{won(p.amount)}</td><th>기한</th><td>{p.dueDate ? `${dayText(p.dueDate)}까지` : ""}{p.status === "paid" ? ` · ${PAY_STATUS_LABEL.paid}` : ""}</td></tr>)}
              <Bank d={d} />
            </tbody>
          </table>
        </section>
      )}
      <section className="doc-section doc-notice">
        <h2>안내</h2>
        <div>
          <h3>일정 변경</h3>
          <p>{SCHEDULE_TERMS.head}</p>
          <ol className="doc-list doc-list--num">{SCHEDULE_TERMS.items.map((x) => <li key={x}>{x}</li>)}</ol>
        </div>
        {d.airNotice && <div><h3>항공 요금</h3><p>{AIRFARE_NOTICE}</p></div>}
        {d.cancelLines.length > 0 && <div><h3>취소 · 환불</h3><ul className="doc-list">{d.cancelLines.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      </section>
    </>
  );
}
function ConfirmDoc({ d }: { d: FlowDocData }) {
  const f = d.flow;
  return (
    <>
      <p className="doc-lead">{f.bookerName ? <><b>{f.bookerName}</b> 님의 </> : null}{d.issued ? "예약이 아래와 같이 확정되었습니다." : "예약 내용을 아래와 같이 안내해 드립니다."}</p>
      <Summary d={d} />
      <Price d={d} />
      {d.total > 0 && (
        <section className="doc-section">
          <div className="doc-pay">
            <div><span>총합계</span><b>{won(d.total)}</b></div>
            <div><span>입금액</span><b>{won(d.pay.paid)}</b></div>
            <div className="is-key"><span>잔금</span><b>{won(d.pay.unpaid)}</b>{d.pay.unpaid === 0 ? <em>완납</em> : null}</div>
          </div>
          {d.pay.unpaid > 0 && d.bank && <table className="doc-kv doc-kv--tight"><tbody><Bank d={d} /></tbody></table>}
        </section>
      )}
      <Trip d={d} reservationNo />
      <section className="doc-section">
        <h2>예약일행</h2>
        <table className="doc-table doc-grid">
          <thead><tr><th>NO</th><th>한글명</th><th>영문명</th><th>성별</th><th>구분</th><th>연락처</th></tr></thead>
          <tbody>
            {f.travelers.map((p, i) => <tr key={p.id}><td>{i + 1}</td><td>{p.nameKo}</td><td>{[p.surname, p.given].filter(Boolean).join(" ")}</td><td>{p.gender === "M" ? "남" : p.gender === "F" ? "여" : ""}</td><td>{p.type}</td><td>{p.phone}</td></tr>)}
            {!f.travelers.length && <tr><td colSpan={6}>&nbsp;</td></tr>}
          </tbody>
        </table>
      </section>
      <Notes d={d} />
    </>
  );
}
function ItineraryDoc({ d }: { d: FlowDocData }) {
  const f = d.flow;
  return (
    <>
      <section className="doc-section">
        <table className="doc-kv">
          <tbody>
            <tr><th>행사명</th><td>{f.code || f.title}</td><th>예약자명</th><td>{f.bookerName}{f.people > 1 ? ` 외 ${f.people - 1}명` : ""}</td></tr>
            <tr><th>여행기간</th><td>{[dayText(f.departDate), dayText(f.returnDate)].filter(Boolean).join(" ~ ")}</td><th>행사기간</th><td>{periodText(f)}</td></tr>
          </tbody>
        </table>
      </section>
      {f.itinerary.head.trim() && <p className="doc-lead doc-pre"><b>{f.itinerary.head.trim()}</b></p>}
      <section className="doc-section doc-section--flow">
        <table className="doc-table doc-grid">
          <thead><tr><th>날짜</th><th>일정</th><th>비고</th></tr></thead>
          {d.days.map((day) => (
            <tbody key={day.n}>
              <tr>
                <td className="doc-table__day">{day.n}일차{day.date && <span className="doc-table__detail">{dayShort(day.date)}</span>}</td>
                <td><ul className="doc-lines">{day.lines.map((l, i) => <li key={i}>{l}</li>)}</ul></td>
                <td className="doc-table__stay"><ul className="doc-lines">{day.meals.map((m) => <li key={m}>{m}</li>)}</ul></td>
              </tr>
            </tbody>
          ))}
          {!d.days.length && <tbody><tr><td colSpan={3} className="doc-table__empty">&nbsp;</td></tr></tbody>}
        </table>
      </section>
      {f.itinerary.notes.some((n) => n.text.trim()) && (
        <section className="doc-section">
          <table className="doc-kv">
            <tbody>{f.itinerary.notes.filter((n) => n.text.trim()).map((n, i) => <tr key={i}><th>{n.label}</th><td className="doc-pre">{n.text.trim()}</td></tr>)}</tbody>
          </table>
        </section>
      )}
    </>
  );
}
function BookingDoc({ d }: { d: FlowDocData }) {
  const f = d.flow;
  const people = f.travelers.length ? f.travelers : [{ id: "booker", nameKo: f.bookerName, surname: "", given: "", gender: "" as const, phone: f.bookerPhone }];
  const pp = d.passports?.items ?? {};
  return (
    <>
      <section className="doc-section">
        <table className="doc-kv">
          <tbody>
            <tr><th>기간(Period)</th><td>{[dayText(f.departDate), dayText(f.returnDate)].filter(Boolean).join(" ~ ")} {periodText(f)}</td><th>대리점(Agent)</th><td>{f.agent}</td></tr>
            <tr><th>인원(PAX)</th><td>{f.people > 0 ? `${f.people}명` : ""}</td><th>담당(연락처)</th><td>{f.manager}</td></tr>
            <tr><th>항공(Airline)</th><td><ul className="doc-lines">{f.flights.map((x) => <li key={x.id}><span className="doc-tag">{x.label === "out" ? "출발" : "도착"}</span>{[x.airline, x.flightNo].filter(Boolean).join(" ")} · {dayShort(x.date)} · {x.from} {x.dep} → {x.to} {x.arr}</li>)}{!f.flights.length && f.saleType === "land" && <li>손님 발권</li>}</ul></td><th>보험(Insurance)</th><td>{f.booking.insurance}</td></tr>
            <tr><th>호텔(Hotel)</th><td><ul className="doc-lines">{f.stays.map((s) => <li key={s.id}>{s.hotel} · {s.nights ? `${s.nights}Night` : ""} {s.roomType}{s.rooms ? ` × ${s.rooms}실` : ""} · {dayShort(s.checkIn)} ~ {dayShort(checkOutOf(s))}</li>)}</ul></td><th>식사(Meal)</th><td>{f.booking.meal}</td></tr>
            <tr><th>상품명(Type)</th><td>{[f.code, f.title].filter(Boolean).join(" · ")}</td><th>상품가(Price)</th><td><ul className="doc-lines">{f.priceLines.map((l) => <li key={l.id}>{[l.item, l.fareType].filter(Boolean).join(" · ")} {won(l.unit)} / 1인{l.qty ? ` × ${l.qty}` : ""}</li>)}</ul></td></tr>
            <tr><th>골프팩(Golf Pack)</th><td colSpan={3}>{f.booking.golfPack && <p>{f.booking.golfPack}</p>}<ul className="doc-lines">{f.rounds.map((g) => <li key={g.id}>{dayShort(g.date)} · {g.course} {g.holes ? `${g.holes}H` : ""}{g.teeOff ? ` · 티업 ${g.teeOff}` : ""}{g.memo ? ` · ${g.memo}` : ""}</li>)}</ul></td></tr>
            <tr><th>옵션(Option)</th><td colSpan={3}>{f.booking.option}</td></tr>
            <tr><th>참고사항(Remark)</th><td colSpan={3} className="doc-pre">{f.booking.remark}</td></tr>
            <tr><th>수배 체크</th><td colSpan={3}>{ARRANGE_KEYS.map((k) => `${ARRANGE_ITEM_LABEL[k]}: ${FLOW_ARRANGE_LABEL[f.arrange[k]]}`).join(" · ")}{f.arrange.memo.trim() && <span className="doc-table__memo">{f.arrange.memo.trim()}</span>}</td></tr>
          </tbody>
        </table>
      </section>
      <section className="doc-section">
        <h2>Name list</h2>
        <table className="doc-table doc-grid">
          <thead><tr><th>한글이름</th><th>성(Surname)</th><th>이름(Given name)</th><th>성별</th><th>생년월일</th><th>여권번호</th><th>여권만료일</th><th>대표자 연락처</th></tr></thead>
          <tbody>{people.map((p, i) => <tr key={p.id}><td>{p.nameKo}</td><td>{p.surname}</td><td>{p.given}</td><td>{p.gender === "M" ? "남" : p.gender === "F" ? "여" : ""}</td><td></td><td>{pp[p.id]?.no}</td><td>{pp[p.id]?.expiry}</td><td>{p.phone || (i === 0 ? f.bookerPhone : "")}</td></tr>)}</tbody>
        </table>
        <p className="doc-small doc-noprint">여권번호 · 여권만료일은 진행 화면 수배서 탭의 ‘여권 정보’에 넣은 값이 실립니다. 생년월일은 시스템에 저장하지 않습니다 — 필요한 경우 엑셀로 받아 직접 적어 보내세요.</p>
      </section>
    </>
  );
}
