import Link from "next/link";
import { notFound } from "next/navigation";
import PageHead from "@/components/PageHead";
import SettlementEditor from "@/components/SettlementEditor";
import SettlementTabs from "@/components/SettlementTabs";
import { decodeId } from "@/lib/api";
import { getSettlement, listSettlements } from "@/lib/settlements/service";
import { golfCourses, hotels, vehicleRules } from "@/lib/masters/service";
import { products } from "@/lib/products/service";
import { listPartners, staffNames } from "@/lib/partners/service";
import { recordCollection } from "@/lib/store/collection";
import { todayKst } from "@/lib/crawler/airseoul";
import { airlineName } from "@/lib/format";
import type { SglBooking } from "@/lib/sgl/bookings";
import { currentActor } from "@/lib/auth/access";
import { can } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

/** 정산관리 › 정산 상세(예약 한 건) */
export default async function SettlementPage({ params }: PageProps<"/settlements/[id]">) {
  const s = await getSettlement(decodeId((await params).id));
  if (!s) notFound();
  const [all, h, g, v, product, booking, partners, staff, actor] = await Promise.all([
    listSettlements(), hotels().list(), golfCourses().list(), vehicleRules().list(),
    s.productId ? products().get(s.productId) : null,
    s.bookingId ? recordCollection<SglBooking>("cms-bookings").get(s.bookingId).catch(() => null) : null,
    listPartners(), staffNames(), currentActor(),
  ]);
  // 거래처 자동완성: 기준정보의 거래처 + 단가에 등록된 호텔·골프장·차량 + 다른 정산에서 쓴 거래처 + 이 원가표의 항공사
  const suppliers = [...new Set([...partners.filter((x) => x.active).map((x) => x.name), ...all.flatMap((x) => x.lines.map((l) => l.supplier)), ...h.map((x) => x.name), ...g.filter((x) => !x.id.startsWith("golf-pkg-")).map((x) => x.name), ...v.map((x) => x.name), ...(product ? [airlineName(product.airline)] : [])].map((x) => x?.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ko"));
  return (
    <>
      <PageHead
        crumb="정산관리"
        title={<>정산 {s.code}</>}
        desc={<><Link href="/settlements" className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 정산 현황</Link> · {s.productName || "상품명 없음"} · {s.customerName} · {s.departDate} ~ {s.returnDate}</>}
        actions={<SettlementTabs current="list" />}
      />
      <SettlementEditor key={s.updatedAt} initial={s} suppliers={suppliers} managers={[...new Set([...staff, ...all.map((x) => x.manager ?? "").filter(Boolean)])]} today={todayKst()} booking={s.bookingId ? { id: s.bookingId, cancelled: booking?.status === "cancelled" } : null} hasProduct={!!product} canStage={can(actor?.role, "settlement.stage")} />
    </>
  );
}
