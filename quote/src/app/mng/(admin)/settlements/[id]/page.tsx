import Link from "next/link";
import { notFound } from "next/navigation";
import DealFlowBar from "@/components/DealFlowBar";
import PageHead from "@/components/PageHead";
import SettlementEditor from "@/components/SettlementEditor";
import SettlementTabs from "@/components/SettlementTabs";
import { decodeId } from "@/lib/api";
import { dealSteps } from "@/lib/ops/flow";
import { stageOf } from "@/lib/settlements/calc";
import { getSettlement, listSettlements } from "@/lib/settlements/service";
import { findTrip } from "@/lib/trips/docs";
import { listVouchers, voucherCodeByLine } from "@/lib/expenses/service";
import { products } from "@/lib/products/service";
import { listPartners, staffNames } from "@/lib/partners/service";
import { recordCollection } from "@/lib/store/collection";
import { todayKst } from "@/lib/crawler/airseoul";
import type { SglBooking } from "@/lib/sgl/bookings";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

/** 상담/예약 › 정산 현황 › 정산 상세(예약 한 건). 예약에 붙은 정산은 예약 화면(`/mng/bookings/[key]`) 안에서도 같은 편집 화면으로 연다 */
export default async function SettlementPage({ params }: PageProps<"/mng/settlements/[id]">) {
  const s = await getSettlement(decodeId((await params).id));
  if (!s) notFound();
  const [all, trip, product, booking, partners, staff, actor, vouchers] = await Promise.all([
    listSettlements(),
    findTrip(s.id).catch(() => null), // 이 정산의 예약(행사) — 진행 띠에 쓴다. 읽지 못하면 띠만 빠진다
    s.productId ? products().get(s.productId) : null,
    s.bookingId ? recordCollection<SglBooking>("cms-bookings").get(s.bookingId).catch(() => null) : null,
    listPartners(), staffNames(), currentActor(), listVouchers(),
  ]);
  // 이 정산의 줄 → 묶인 지출결의서 번호. 서버(updateSettlement)와 같은 계산이다: 묶인 줄의 지급 상태·요청일·지급일은 결의서로만 바뀐다
  const voucherOf = Object.fromEntries([...voucherCodeByLine(vouchers)].filter(([k]) => k.startsWith(`${s.id}:`)));
  // 지출거래처는 부가정보 › 거래처에 등록된 곳에서 고른다(거래중인 곳만 추천). 등록되지 않은 이름은 화면이 ‘미등록’으로 표시하고 바로 등록할 수 있게 한다
  const suppliers = partners.filter((x) => x.active).map((x) => x.name).sort((a, b) => a.localeCompare(b, "ko"));
  const partnerActive = Object.fromEntries(partners.map((x) => [x.name, x.active]));
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title={<>정산 {s.code}</>}
        desc={<><Link href="/mng/settlements" className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 정산 현황</Link> · {s.productName || "상품명 없음"} · {s.customerName} · {s.departDate} ~ {s.returnDate}</>}
        actions={<SettlementTabs current="list" />}
      />
      {trip && <DealFlowBar steps={dealSteps({ key: trip.key, bookingId: trip.bookingId, inquiryId: trip.inquiryId, status: trip.status, saleAmount: trip.saleAmount, receivable: trip.receivable, progress: trip.progress, settlement: { id: s.id, stage: stageOf(s) } })} here="settle" />}
      <SettlementEditor key={s.updatedAt} initial={s} suppliers={suppliers} partnerActive={partnerActive} managers={[...new Set([...staff, ...all.map((x) => x.manager ?? "").filter(Boolean)])]} today={todayKst()} booking={s.bookingId ? { id: s.bookingId, cancelled: booking?.status === "cancelled", source: booking?.source } : null} hasProduct={!!product} canStage={canActor(actor, "settlement.stage")} canPay={canActor(actor, "line.pay")} canProfit={canActor(actor, "profit.view")} voucherOf={voucherOf} />
    </>
  );
}
