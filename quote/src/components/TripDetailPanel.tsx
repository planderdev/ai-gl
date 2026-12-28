import Link from "next/link";
import type { ReactNode } from "react";
import type { ArrangeStatus, SettlementCategory } from "@/types";
import RevealPanel from "@/components/RevealPanel";
import { CATEGORIES, CATEGORY_LABEL, PAY_LABEL, RECEIPT_METHOD_LABEL, STAGE_LABEL, TIMING_LABEL, lineKrw, stageOf } from "@/lib/settlements/calc";
import type { TripDetail } from "@/lib/trips/detail";
import { ARRANGE_CHIP, ARRANGE_LABEL, DETAIL_TABS, DETAIL_TAB_LABEL, REFUND_LABEL, arrangeDayLabel, docHref, type DetailTab } from "@/lib/trips/labels";
import { TRIP_STATUS_CHIP, TRIP_STATUS_LABEL } from "@/lib/trips/service";
import { dayLabel, hrefOf } from "@/lib/period";
import { jpy, krw } from "@/lib/format";

/**
 * 예약 현황 › 고른 예약의 하단 상세. 한 화면에서 판매요금 · 일행 · 입금/환불 · 지급 항목 · 라운딩/숙박 · 변경 이력을 탭으로 본다.
 * 읽기 전용이다. 고치는 일은 예약 상세 · 정산 상세 · 라운딩 현황으로 보낸다.
 */
const PAY_CHIP = { unpaid: "admin-chip admin-chip--gray", requested: "admin-chip admin-chip--warning", paid: "admin-chip admin-chip--success" } as const;
const STAGE_CHIP = { open: "admin-chip admin-chip--gray", confirmed: "admin-chip", closed: "admin-chip admin-chip--success" } as const;
const won = (v: number) => `${krw(v)}원`;
/** 수배 상태(보기 전용): 상태 배지와 바꾼 날 */
const Arrange = ({ status, day }: { status: ArrangeStatus; day: string }) => { const d = arrangeDayLabel(status, day); return <><span className={ARRANGE_CHIP[status]}>{ARRANGE_LABEL[status]}</span>{d && <span className="mt-0.5 block pl-2.5 text-xs tabular-nums text-[var(--admin-text-soft)]">{d}</span>}</>; };

function Item({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <div className={wide ? "col-span-2 md:col-span-4" : ""}><dt className="text-xs font-bold text-[var(--admin-text-muted)]">{label}</dt><dd className="mt-1 break-words text-sm font-semibold text-[var(--admin-text-strong)]">{children}</dd></div>;
}
const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-xl bg-[var(--admin-surface-muted)] px-4 py-6 text-center text-sm text-[var(--admin-text-muted)]">{children}</p>;
const Note = ({ children }: { children: ReactNode }) => <p className="mt-4 text-xs text-[var(--admin-text-muted)]"><i className="ri-information-line" /> {children}</p>;
const GRID = "grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4";

export default function TripDetailPanel({ d, tab, cat, query, showProfit }: { d: TripDetail; tab: DetailTab; cat: string; query: Record<string, string | undefined>; showProfit: boolean }) {
  const { trip: t, booking: b, settlement: st, totals, arrange } = d;
  const to = (q: Record<string, string | undefined>) => hrefOf("/mng/bookings/status", { ...query, sel: t.key, ...q });
  const off = t.status === "cancelled";
  const stage = st ? stageOf(st) : null;
  const lines = st?.lines ?? [];
  const cats = CATEGORIES.filter((c) => lines.some((l) => l.category === c));
  const pick = cats.includes(cat as SettlementCategory) ? (cat as SettlementCategory) : "";
  const shown = pick ? lines.filter((l) => l.category === pick) : [...lines].sort((x, y) => CATEGORIES.indexOf(x.category) - CATEGORIES.indexOf(y.category));
  const counts: Partial<Record<DetailTab, number>> = { money: st?.receipts.length ?? 0, costs: lines.length, log: b?.logs.length ?? 0 };
  const settleLink = st ? <Link href={`${t.ledgerHref}#settlement`} className="font-bold text-[var(--admin-primary)] hover:underline">정산 {st.code}</Link> : null;

  return (
    <RevealPanel watch={t.key} className="admin-card">
      <div className="admin-card__head flex-wrap">
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2"><span>{t.code}</span><span className={TRIP_STATUS_CHIP[t.status]}>{TRIP_STATUS_LABEL[t.status]}</span>{stage && <span className={STAGE_CHIP[stage]}>{STAGE_LABEL[stage]}</span>}</h2>
          <p className="admin-card__desc mt-1">{t.productName || "(상품명 없음)"} · {t.customerName} · {t.departDate ? dayLabel(t.departDate) : "출발일 미정"}{t.returnDate ? ` ~ ${dayLabel(t.returnDate)}` : ""} · {t.people}명</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={t.ledgerHref} className="admin-btn admin-btn--primary admin-btn--xs"><i className="ri-calculator-line" /> 예약 · 정산</Link>
          {t.inquiryId && <Link href={`/mng/inquiries/${encodeURIComponent(t.inquiryId)}`} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-chat-check-line" /> 문의 진행</Link>}
          {t.bookingId && <Link href={t.href} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-edit-line" /> 예약 수정</Link>}
          {!off && <Link href={docHref(t.key)} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-file-list-3-line" /> 확정서</Link>}
          {!off && <Link href={docHref(t.key, "itinerary")} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-route-line" /> 일정표</Link>}
          <Link href={hrefOf("/mng/bookings/status", query)} scroll={false} className="admin-btn admin-btn--light admin-btn--xs" aria-label="상세 닫기"><i className="ri-close-line" /> 닫기</Link>
        </div>
      </div>
      <nav className="flex flex-wrap gap-1.5 border-b border-[var(--admin-border)] px-5 py-3" aria-label="예약 상세 탭">
        {DETAIL_TABS.map((k) => (
          <Link key={k} href={to({ tab: k === "sale" ? undefined : k })} scroll={false} aria-current={k === tab ? "true" : undefined} className={`admin-chip ${k === tab ? "" : "admin-chip--gray"}`}>
            {DETAIL_TAB_LABEL[k]}{counts[k] ? <span className="tabular-nums opacity-70">{counts[k]}</span> : null}
          </Link>
        ))}
      </nav>
      <div className="admin-card__body max-h-[42vh] overflow-auto">
        {tab === "sale" && (
          <>
            <dl className={GRID}>
              <Item label="판매금액">{won(t.saleAmount)}{st && <span className="ml-1.5 text-xs font-medium text-[var(--admin-text-muted)]">정산 기준</span>}</Item>
              <Item label="인원">{t.people}명</Item>
              <Item label="1인 요금">{b?.unitPrice ? won(b.unitPrice) : "-"}</Item>
              <Item label="일정">{t.nights ? `${t.nights}박 ${t.nights + 1}일` : "-"}</Item>
              <Item label="입금액">{won(t.paidAmount)}</Item>
              <Item label="미수">{off ? "-" : t.receivable > 0 ? <span className="text-[var(--admin-danger)]">{won(t.receivable)}</span> : t.receivable < 0 ? <span className="text-[var(--admin-warning)]">초과 {won(-t.receivable)}</span> : t.saleAmount > 0 ? <span className="text-[var(--admin-success)]">완납</span> : "-"}</Item>
              <Item label="결제 구분">{b?.payPlan || "-"}</Item>
              <Item label="결제 수단 · 상태">{b ? [b.payMethod, b.payStatus].filter(Boolean).join(" · ") || "-" : "-"}</Item>
              {!!b && (b.deposit > 0 || b.balance > 0) && <><Item label="예약금">{won(b.deposit)}</Item><Item label="잔금">{won(b.balance)}</Item></>}
              {!!b?.payDue && <Item label="결제 요청 금액">{won(b.payDue)}</Item>}
              {!!b?.bankDeadline && <Item label="입금 기한">{b.bankDeadline}</Item>}
            </dl>
            {!!b && !!st && b.totalPrice > 0 && b.totalPrice !== t.saleAmount && <Note>예약에 적힌 총 금액은 {won(b.totalPrice)}입니다. 정산이 붙은 예약은 합계에 정산의 판매금액을 씁니다.</Note>}
            {!b && <Note>정산 등록으로 직접 만든 행사라 예약 기록(1인 요금 · 결제 수단)이 없습니다.</Note>}
          </>
        )}

        {tab === "party" && (
          <>
            <dl className={GRID}>
              <Item label="예약자">{t.customerName || "-"}</Item>
              <Item label="연락처">{t.phone || "-"}</Item>
              <Item label="이메일">{b?.email || "-"}</Item>
              <Item label="인원">{t.people}명</Item>
              <Item label="접수 경로">{t.channel || "-"}</Item>
              <Item label="담당자">{t.manager || "-"}</Item>
              <Item label="예약일">{t.bookedAt ? dayLabel(t.bookedAt) : "-"}</Item>
              <Item label="지역">{t.region || "-"}</Item>
              <Item label="동행자" wide><span className="whitespace-pre-wrap font-medium">{b?.companions || "적힌 동행자가 없습니다"}</span></Item>
              <Item label="요청 사항" wide><span className="whitespace-pre-wrap font-medium">{t.requestNote || "없음"}</span></Item>
            </dl>
            <Note>여권 · 생년월일 같은 탑승자 정보는 받지 않습니다. 일행 이름은 예약 상세의 ‘동행자’ 칸에 적습니다.</Note>
          </>
        )}

        {tab === "money" && (
          <div className="space-y-5">
            {st ? (st.receipts.length ? (
              <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
                <table className="admin-table">
                  <thead><tr><th>입금일</th><th className="num">금액</th><th>수단</th><th>메모</th></tr></thead>
                  <tbody>{[...st.receipts].sort((x, y) => x.date.localeCompare(y.date)).map((r) => <tr key={r.id}><td className="whitespace-nowrap tabular-nums">{r.date ? dayLabel(r.date) : "-"}</td><td className="num font-semibold text-[var(--admin-text-strong)]">{krw(r.amount)}</td><td className="whitespace-nowrap">{r.method ? RECEIPT_METHOD_LABEL[r.method] : "미지정"}</td><td className="text-[var(--admin-text-muted)]">{r.memo || ""}</td></tr>)}</tbody>
                  <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td className="px-3.5 py-3 text-sm">입금 합계</td><td className="num px-3.5">{krw(st.paidAmount)}</td><td colSpan={2} className="px-3.5 text-sm font-medium text-[var(--admin-text-muted)]">판매금액 {krw(st.saleAmount)} · {off ? "취소" : t.receivable > 0 ? `미수 ${krw(t.receivable)}` : t.receivable < 0 ? `초과 ${krw(-t.receivable)}` : "완납"}</td></tr></tfoot>
                </table>
              </div>
            ) : <Empty>정산에 입력된 입금 내역이 없습니다. 입금은 {settleLink} 에서 넣습니다.</Empty>) : <Empty>아직 정산이 없어 입금 내역이 따로 없습니다. 예약에 기록된 결제 금액은 {won(t.paidAmount)}입니다.</Empty>}
            {!!b && (
              <dl className={GRID}>
                <Item label="결제 수단">{b.payMethod || "-"}</Item>
                <Item label="결제된 금액(예약 기록)">{won(b.payAmount)}</Item>
                <Item label="결제 일시">{b.payDate || "-"}</Item>
                <Item label="입금자명">{b.depositor || "-"}</Item>
              </dl>
            )}
            {(off || t.refundStatus !== "none") && (
              <dl className={`${GRID} rounded-xl bg-[var(--admin-surface-muted)] p-4`}>
                <Item label="취소일">{t.cancelDate ? dayLabel(t.cancelDate) : "-"}</Item>
                <Item label="환불 상태">{REFUND_LABEL[t.refundStatus]}</Item>
                <Item label="환불 금액">{t.refundAmount ? won(t.refundAmount) : "-"}</Item>
                <Item label="환불일">{t.refundDate ? dayLabel(t.refundDate) : "-"}</Item>
                {!!t.cancelReason && <Item label="취소 사유" wide><span className="whitespace-pre-wrap font-medium">{t.cancelReason}</span></Item>}
                {!!b?.refundMemo && <Item label="환불 메모" wide><span className="whitespace-pre-wrap font-medium">{b.refundMemo}</span></Item>}
              </dl>
            )}
            {st && st.receipts.length > 0 && <Note>입금 입력 · 수정은 {settleLink} 에서, 환불 처리는 예약 상세에서 합니다.</Note>}
          </div>
        )}

        {tab === "costs" && (!st || !totals ? <Empty>아직 정산이 없어 지급 항목이 없습니다. <Link href="/mng/settlements" className="font-bold text-[var(--admin-primary)] hover:underline">정산 현황</Link>에서 정산을 등록하면 여행상품의 그 출발일 원가가 지급 항목으로 들어옵니다.</Empty> : !lines.length ? <Empty>이 정산에 지급 항목이 없습니다. {settleLink} 에서 넣습니다.</Empty> : (
          <div className="space-y-3">
            <p className="flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm text-[var(--admin-text-muted)]">
              {showProfit && <span>총경비 <b className="tabular-nums text-[var(--admin-text-strong)]">{krw(totals.cost)}</b></span>}
              <span>지급완료 <b className="tabular-nums text-[var(--admin-text-strong)]">{krw(totals.paid)}</b></span>
              <span>미지급 <b className={`tabular-nums ${totals.unpaid > 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}`}>{krw(totals.unpaid)}</b>{totals.unpaidJpy > 0 && <span className="ml-1 text-xs">({jpy(totals.unpaidJpy)})</span>}</span>
              {totals.income > 0 && <span>기타수익 <b className="tabular-nums text-[var(--admin-text-strong)]">{krw(totals.income)}</b></span>}
              {showProfit && <span>수익 <b className={`tabular-nums ${totals.profit < 0 ? "text-[var(--admin-danger)]" : "text-[var(--admin-text-strong)]"}`}>{krw(totals.profit)}</b>{totals.profitRate != null && <span className="ml-1 text-xs">({(totals.profitRate * 100).toFixed(1)}%)</span>}</span>}
            </p>
            <div className="flex flex-wrap gap-1.5">
              <Link href={to({ tab: "costs" })} scroll={false} aria-current={!pick ? "true" : undefined} className={`admin-chip ${!pick ? "" : "admin-chip--gray"}`}>전체 <span className="tabular-nums opacity-70">{lines.length}</span></Link>
              {cats.map((c) => <Link key={c} href={to({ tab: "costs", cat: c })} scroll={false} aria-current={pick === c ? "true" : undefined} className={`admin-chip ${pick === c ? "" : "admin-chip--gray"}`}>{CATEGORY_LABEL[c]} <span className="tabular-nums opacity-70">{lines.filter((l) => l.category === c).length}</span></Link>)}
            </div>
            <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
              <table className="admin-table min-w-[980px]">
                <thead><tr><th>구분</th><th>거래처</th><th>내역</th><th className="num">단가</th><th className="num">수량</th><th className="num">환율</th><th className="num">원화 금액</th><th>지급 방식</th><th>지급 상태</th><th>지급일</th></tr></thead>
                <tbody>
                  {shown.map((l) => (
                    <tr key={l.id}>
                      <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{CATEGORY_LABEL[l.category]}</td>
                      <td className="min-w-32 font-semibold text-[var(--admin-text-strong)]">{l.supplier || <span className="font-normal text-[var(--admin-text-soft)]">미정</span>}</td>
                      <td className="min-w-48">{l.item}{!!l.memo && <span className="block text-xs text-[var(--admin-text-muted)]">{l.memo}</span>}</td>
                      <td className="num whitespace-nowrap">{l.currency === "JPY" ? jpy(l.unitAmount) : krw(l.unitAmount)}</td>
                      <td className="num">{l.qty}</td>
                      <td className="num text-[var(--admin-text-muted)]">{l.currency === "JPY" ? l.exchangeRate : "-"}</td>
                      <td className="num font-semibold text-[var(--admin-text-strong)]">{krw(lineKrw(l))}</td>
                      <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{l.category === "income" ? "-" : TIMING_LABEL[l.timing]}</td>
                      <td className="whitespace-nowrap">{l.category === "income" ? <span className="text-[var(--admin-text-soft)]">-</span> : <span className={PAY_CHIP[l.payStatus]}>{PAY_LABEL[l.payStatus]}</span>}</td>
                      <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{l.payDate ? dayLabel(l.payDate) : l.payRequestDate ? `요청 ${dayLabel(l.payRequestDate)}` : "-"}</td>
                    </tr>
                  ))}
                </tbody>
                {showProfit && <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td colSpan={6} className="px-3.5 py-3 text-sm">{pick ? `${CATEGORY_LABEL[pick]} 합계` : <>총경비 <span className="font-normal text-[var(--admin-text-soft)]">(기타수익 제외)</span></>}</td><td className="num px-3.5">{krw(pick ? totals.byCategory[pick] : totals.cost)}</td><td colSpan={3} className="px-3.5 text-sm font-medium text-[var(--admin-text-muted)]">{pick ? "" : `지급 ${totals.paidLines}/${totals.payLines}줄 완료`}</td></tr></tfoot>}
              </table>
            </div>
            <Note>지급 항목 수정 · 지급 처리는 {settleLink} 과 회계 › 지급 내역에서 합니다.</Note>
          </div>
        ))}

        {tab === "arrange" && arrange && (arrange.reason ? <Empty>{arrange.reason === "cancelled" ? "취소된 예약이라 일정을 뽑지 않습니다." : arrange.reason === "nodate" ? "출발일이 없어 일정을 뽑을 수 없습니다." : "여행상품과 이어져 있지 않아 일정을 알 수 없습니다. 예약 상세의 ‘상품(여행상품) ID’를 채우면 날짜별 골프장 · 호텔이 나옵니다."}</Empty> : !arrange.rounds.length && !arrange.stays.length ? <Empty>여행상품에 이 출발일의 골프 · 숙박 일정이 없습니다.</Empty> : (
          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-bold text-[var(--admin-text-strong)]">라운딩 <span className="font-medium text-[var(--admin-text-muted)]">{arrange.rounds.length}회</span></h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
                <table className="admin-table">
                  <thead><tr><th>라운딩일</th><th>골프장</th><th>홀 · 방식</th><th>티오프</th><th>수배 상태</th><th>메모</th></tr></thead>
                  <tbody>
                    {arrange.rounds.map((r) => <tr key={r.id}><td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{dayLabel(r.date)}</td><td className="font-semibold text-[var(--admin-text-strong)]">{r.courseName}</td><td className="whitespace-nowrap text-[var(--admin-text-muted)]">{r.holes}H{r.style ? ` · ${r.style}` : ""}</td><td className="whitespace-nowrap tabular-nums">{r.teeOff || <span className="text-[var(--admin-text-soft)]">미정</span>}</td><td className="whitespace-nowrap"><Arrange status={r.arrange} day={r.arrangeDate} /></td><td className="text-[var(--admin-text-muted)]">{r.memo}</td></tr>)}
                    {!arrange.rounds.length && <tr><td colSpan={6} className="py-6 text-center text-[var(--admin-text-muted)]">라운딩이 없습니다</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-bold text-[var(--admin-text-strong)]">숙박 <span className="font-medium text-[var(--admin-text-muted)]">{arrange.stays.length}건</span></h3>
              <div className="overflow-x-auto rounded-xl border border-[var(--admin-border)]">
                <table className="admin-table">
                  <thead><tr><th>체크인</th><th>체크아웃</th><th className="num">박</th><th>호텔</th><th>수배 상태</th><th>메모</th></tr></thead>
                  <tbody>
                    {arrange.stays.map((x) => <tr key={x.id}><td className="whitespace-nowrap tabular-nums font-bold text-[var(--admin-text-strong)]">{dayLabel(x.checkIn)}</td><td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{dayLabel(x.checkOut)}</td><td className="num">{x.nights}</td><td className="font-semibold text-[var(--admin-text-strong)]">{x.hotelName}</td><td className="whitespace-nowrap"><Arrange status={x.arrange} day={x.arrangeDate} /></td><td className="text-[var(--admin-text-muted)]">{x.memo}</td></tr>)}
                    {!arrange.stays.length && <tr><td colSpan={6} className="py-6 text-center text-[var(--admin-text-muted)]">숙박이 없습니다</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
            <p className="text-xs text-[var(--admin-text-muted)] xl:col-span-2"><i className="ri-information-line" /> 여행상품의 일정에 출발일을 대입한 값입니다. 수배 상태 · 티오프 시간 · 메모는 <Link href={hrefOf("/mng/bookings/rounds", { from: t.departDate, to: t.returnDate || t.departDate })} className="font-bold text-[var(--admin-primary)] hover:underline">라운딩·숙박 현황</Link>에서 바꿉니다.</p>
          </div>
        ))}

        {tab === "log" && (
          <div className="space-y-5">
            {b?.logs.length ? (
              <ol className="space-y-2">
                {b.logs.map((x, i) => <li key={i} className="flex items-baseline gap-3 text-sm"><span className="w-36 shrink-0 tabular-nums text-[var(--admin-text-muted)]">{x.at || "-"}</span><b className="text-[var(--admin-text-strong)]">{x.label}</b></li>)}
              </ol>
            ) : <Empty>{b ? "기록된 상태 변경 이력이 없습니다." : "정산 등록으로 직접 만든 행사라 예약 상태 이력이 없습니다."}</Empty>}
            <dl className={GRID}>
              <Item label="예약일">{t.bookedAt ? dayLabel(t.bookedAt) : "-"}</Item>
              <Item label="정산 단계">{stage ? STAGE_LABEL[stage] : "정산 없음"}</Item>
              <Item label="정산확정일">{st?.confirmedAt ? dayLabel(st.confirmedAt) : "-"}</Item>
              <Item label="정산마감일">{st?.closedAt ? dayLabel(st.closedAt) : "-"}</Item>
              {!!b?.adminMemo && <Item label="운영 메모(예약)" wide><span className="whitespace-pre-wrap font-medium">{b.adminMemo}</span></Item>}
              {!!st?.memo && <Item label="정산 메모" wide><span className="whitespace-pre-wrap font-medium">{st.memo}</span></Item>}
            </dl>
          </div>
        )}
      </div>
    </RevealPanel>
  );
}
