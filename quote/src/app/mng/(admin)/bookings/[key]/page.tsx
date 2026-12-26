import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import BookingTabs from "@/components/BookingTabs";
import DealFlowBar from "@/components/DealFlowBar";
import PageHead from "@/components/PageHead";
import SettlementEditor from "@/components/SettlementEditor";
import StartSettlement from "@/components/StartSettlement";
import { decodeId } from "@/lib/api";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";
import { todayKst } from "@/lib/crawler/airseoul";
import { listVouchers, voucherCodeByLine } from "@/lib/expenses/service";
import { krw } from "@/lib/format";
import { flowHref } from "@/lib/inquiries/flow";
import { dealSteps } from "@/lib/ops/flow";
import { listPartners, staffNames } from "@/lib/partners/service";
import { dayLabel } from "@/lib/period";
import { products } from "@/lib/products/service";
import { STAGE_CHIP, STAGE_LABEL, stageOf } from "@/lib/settlements/calc";
import { listSettlements } from "@/lib/settlements/service";
import { tripDetail } from "@/lib/trips/detail";
import { findTrip } from "@/lib/trips/docs";
import { PROGRESS_CHIP, ledgerHref, progressSteps } from "@/lib/trips/labels";
import { TRIP_STATUS_CHIP, TRIP_STATUS_LABEL } from "@/lib/trips/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "예약 · 정산" };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** 예약 정보의 한 칸(이름 + 값). 값이 없으면 ‘-’ */
function KV({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="admin-label mb-1">{label}</dt><dd className="truncate font-semibold text-[var(--admin-text-strong)]">{children || <span className="font-normal text-[var(--admin-text-soft)]">-</span>}</dd></div>;
}

/**
 * 상담/예약 › 예약 현황 › 예약 한 건: 예약 정보와 **그 예약의 정산**(지급 항목 · 입금 내역 · 단계)을 한 화면에서 본다.
 * 정산을 따로 찾아 들어가지 않도록 예약 안에 담았다. 정산 편집 칸과 규칙(단계 잠금 · 지급완료 권한 · 결의서 묶임)은 정산 상세와 같은 화면(`SettlementEditor`) · 같은 API 를 쓴다.
 * key = 예약번호 또는 정산 id(예약 없이 정산 등록으로 만든 행사).
 */
export default async function BookingLedgerPage({ params }: PageProps<"/mng/bookings/[key]">) {
  const key = decodeId((await params).key);
  const t = await findTrip(key);
  if (!t) notFound();
  if (t.key !== key) redirect(ledgerHref(t.key)); // 정산 id · 정산번호로 들어오면 그 예약의 화면으로
  const [d, actor] = await Promise.all([tripDetail(t), currentActor()]);
  const st = d.settlement, b = d.booking;
  const [all, product, partners, staff, vouchers] = await Promise.all([
    st ? listSettlements() : [],
    (st?.productId ?? t.productId) ? products().get((st?.productId ?? t.productId)!).catch(() => null) : null,
    st ? listPartners() : [], st ? staffNames() : [], st ? listVouchers() : [],
  ]);
  const off = t.status === "cancelled", fromInquiry = !!t.inquiryId;
  const stage = st ? stageOf(st) : null;
  const canProfit = canActor(actor, "profit.view");
  const canStart = !st && !off && ISO.test(t.departDate) && t.people >= 1 && !!t.bookingId;
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title={<>{t.bookingId ? "예약" : "행사"} {t.code} <span className={`${TRIP_STATUS_CHIP[t.status]} align-middle`}>{TRIP_STATUS_LABEL[t.status]}</span>{stage && <span className={`${STAGE_CHIP[stage]} ml-1.5 align-middle`}>{STAGE_LABEL[stage]}</span>}</>}
        desc={<><Link href="/mng/bookings/status" className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 예약 현황</Link> · {t.productName || "상품명 없음"} · {t.customerName} · {t.departDate ? dayLabel(t.departDate) : "출발일 미정"}{t.returnDate ? ` ~ ${dayLabel(t.returnDate)}` : ""}. 예약 정보 아래에 이 예약의 정산(지급 항목 · 입금 내역)이 함께 있습니다.</>}
        stats={[
          { label: "인원", value: `${t.people}명` },
          { label: "판매금액", value: krw(t.saleAmount) },
          { label: "입금액", value: krw(t.paidAmount) },
          { label: "미수", value: off ? "-" : t.receivable > 0 ? krw(t.receivable) : t.saleAmount > 0 && t.receivable === 0 ? "완납" : krw(t.receivable) },
          ...(canProfit && d.totals ? [{ label: "수익", value: krw(d.totals.profit) }] : []),
        ]}
        actions={<BookingTabs current="status" />}
      />
      {/* 이 거래의 진행 띠: 문의 · 견적서 → 결제 → 수배 → 확정서 → 일정표 → 정산서. 걸음을 누르면 그 일을 하는 화면이 열린다 */}
      <DealFlowBar steps={dealSteps({ key: t.key, bookingId: t.bookingId, inquiryId: t.inquiryId, status: t.status, saleAmount: t.saleAmount, receivable: t.receivable, progress: t.progress, settlement: st ? { id: st.id, stage: stageOf(st) } : null })} here="settle" />
      <section className="admin-card">
        <div className="admin-card__head flex-wrap">
          <div><h2>예약 정보</h2><p className="admin-card__desc mt-1">{fromInquiry ? "문의 진행에서 입금이 확인되어 만들어진 예약입니다. 금액 · 일정 · 상태는 문의 진행 화면에서 고칩니다." : t.bookingId ? "예약 목록의 예약입니다. 예약자 · 금액 · 상태는 ‘예약 수정’에서 고칩니다." : "예약 없이 정산 등록으로 만든 행사입니다."}</p></div>
          <div className="flex flex-wrap items-center gap-1.5">
            {t.inquiryId && <Link href={flowHref(t.inquiryId)} className="admin-btn admin-btn--primary admin-btn--xs"><i className="ri-chat-check-line" /> 문의 진행</Link>}
            {t.bookingId && <Link href={t.href} className="admin-btn admin-btn--light admin-btn--xs"><i className="ri-edit-line" /> 예약 수정</Link>}
          </div>
        </div>
        <div className="admin-card__body flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm md:grid-cols-4">
            <KV label="예약자">{t.customerName}</KV>
            <KV label="연락처">{t.phone}</KV>
            <KV label="상품">{t.productName}</KV>
            <KV label="지역">{t.region}</KV>
            <KV label="출발 ~ 귀국">{t.departDate ? `${dayLabel(t.departDate)}${t.returnDate ? ` ~ ${dayLabel(t.returnDate)}` : ""}` : ""}</KV>
            <KV label="인원">{t.people ? `${t.people}명` : ""}</KV>
            <KV label="접수 경로">{t.channel}</KV>
            <KV label="예약일">{t.bookedAt}</KV>
            {b && <KV label="결제 방법">{[b.payMethod, b.payPlan].filter(Boolean).join(" · ")}</KV>}
            {b && <KV label="결제 상태">{[b.payStatus, b.payDate && b.payDate.slice(0, 10)].filter(Boolean).join(" · ")}</KV>}
            {t.manager && <KV label="담당">{t.manager}</KV>}
            {b?.companions && <KV label="일행">{b.companions}</KV>}
          </dl>
          {t.progress && (
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="admin-label">진행</span>
              {progressSteps(t.progress).map((x) => <span key={x.key} className={`${PROGRESS_CHIP[x.state]} ${x.state === "na" ? "opacity-60" : ""}`}>{x.label} {x.text}</span>)}
              <span className="text-xs text-[var(--admin-text-muted)]">문의 진행에서 입금 확인 · 수배 체크 · 확정서 발행을 하면 바뀝니다.</span>
            </div>
          )}
          {t.requestNote && <p className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2 text-sm"><span className="admin-label mr-2">요청 사항</span>{t.requestNote}</p>}
          {off && <p className="rounded-xl bg-[var(--admin-danger-soft)] px-3 py-2 text-sm text-[var(--admin-danger)]"><i className="ri-error-warning-line" /> 취소된 예약입니다{t.cancelDate ? ` (${t.cancelDate})` : ""}. 환불은 <Link href="/mng/settlements/refunds" className="font-bold underline">환불 현황</Link>에서 정리합니다.</p>}
        </div>
      </section>

      <section id="settlement" className="flex scroll-mt-20 flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-extrabold text-[var(--admin-text-strong)]"><i className="ri-calculator-line text-[var(--admin-primary)]" /> 정산 {st ? st.code : ""}</h2>
          {st && <Link href={`/mng/settlements/${st.id}`} className="text-xs text-[var(--admin-text-muted)] underline">정산 상세 화면으로 열기</Link>}
        </div>
        {st ? (
          <SettlementEditor
            key={st.updatedAt} initial={st} embedded backHref={ledgerHref(t.key)} today={todayKst()}
            suppliers={partners.filter((x) => x.active).map((x) => x.name).sort((x, y) => x.localeCompare(y, "ko"))}
            partnerActive={Object.fromEntries(partners.map((x) => [x.name, x.active]))}
            managers={[...new Set([...staff, ...all.map((x) => x.manager ?? "").filter(Boolean)])]}
            booking={st.bookingId ? { id: st.bookingId, cancelled: off, source: fromInquiry ? "inquiry" : undefined } : null}
            hasProduct={!!product} canStage={canActor(actor, "settlement.stage")} canPay={canActor(actor, "line.pay")} canProfit={canProfit}
            voucherOf={Object.fromEntries([...voucherCodeByLine(vouchers)].filter(([k]) => k.startsWith(`${st.id}:`)))}
          />
        ) : (
          <div className="admin-card"><div className="admin-card__body flex flex-col gap-3">
            <p className="text-sm text-[var(--admin-text-muted)]">아직 이 예약의 정산이 없습니다. {fromInquiry ? "문의 진행에서 입금을 확인하면 정산이 자동으로 만들어집니다(출발일 · 인원이 있어야 합니다)." : "결제완료 · 예약확정이 되면 정산 현황을 열 때 자동으로 만들어지고, 지금 바로 시작할 수도 있습니다."}</p>
            {canStart && !fromInquiry && <StartSettlement productId={product ? product.id : undefined} body={{ bookingId: t.bookingId!, customerName: t.customerName || "(이름 없음)", departDate: t.departDate, people: t.people, productName: t.productName, region: t.region, nights: t.nights, saleAmount: t.saleAmount, ...(t.paidAmount > 0 ? { paidAmount: t.paidAmount, ...(b && ISO.test(b.payDate.slice(0, 10)) ? { paidDate: b.payDate.slice(0, 10) } : {}) } : {}) }} />}
            {!canStart && !off && !fromInquiry && <p className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 출발일과 인원(1명 이상)이 있어야 정산을 시작할 수 있습니다. ‘예약 수정’에서 먼저 넣으세요.</p>}
            {fromInquiry && !off && <p className="text-sm"><Link href={flowHref(t.inquiryId!)} className="font-bold text-[var(--admin-primary)] underline">문의 진행 열기</Link></p>}
          </div></div>
        )}
      </section>
    </>
  );
}
