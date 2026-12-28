import PageHead from "@/components/PageHead";
import SettlementBoard, { type ProductOption } from "@/components/SettlementBoard";
import SettlementTabs from "@/components/SettlementTabs";
import { listSettlements, syncPaidBookings } from "@/lib/settlements/service";
import { sumOf } from "@/lib/settlements/calc";
import { productGroups, products } from "@/lib/products/service";
import { staffNames } from "@/lib/partners/service";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";

/** 상담/예약 › 정산 현황: 예약(행사)별 판매·입금·지급·수익 */
export default async function SettlementsPage() {
  const sync = await syncPaidBookings();
  const [items, list, groups, user, staff] = await Promise.all([listSettlements(), products().list(), productGroups().list(), currentActor(), staffNames()]);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const options: ProductOption[] = list
    .map((p) => ({ id: p.id, name: p.name, region: p.region, group: groupName.get(p.groupId ?? "") ?? "미분류", dateFrom: p.dateFrom, dateTo: p.dateTo, nights: p.nights, land: p.saleType === "land" }))
    .sort((a, b) => a.region.localeCompare(b.region, "ko") || a.group.localeCompare(b.group, "ko") || a.name.localeCompare(b.name, "ko"));
  const g = sumOf("전체", items), canProfit = canActor(user, "profit.view");
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="정산 현황"
        desc="예약 한 건마다 고객에게 받은 돈(판매·입금)과 호텔·골프장·차량·식비·항공으로 나갈 돈(지급 항목)을 맞춰 수익을 봅니다. 정산을 등록하면 여행상품의 그 출발일 원가가 지급 항목으로 들어오고, 결제된 고객 사이트 예약은 자동으로 정산이 만들어집니다."
        stats={[
          { label: `정산 ${items.length}건 (정산중 · 확정 · 마감)`, value: `${items.filter((s) => !s.confirmed && !s.closed).length} · ${items.filter((s) => s.confirmed && !s.closed).length} · ${items.filter((s) => s.closed).length}` },
          { label: "판매금액", value: krw(g.sale) },
          ...(canProfit ? [{ label: "수익", value: `${krw(g.profit)}${g.profitRate != null ? ` (${(g.profitRate * 100).toFixed(1)}%)` : ""}` }] : []), // 건별 경비 · 수익은 수익을 볼 수 있는 역할만
          { label: "미수금", value: krw(g.receivable) },
          { label: "미지급", value: krw(g.unpaid) },
        ]}
        actions={<SettlementTabs current="list" />}
      />
      {sync.created > 0 && <p className="rounded-xl bg-[var(--admin-success-soft)] px-3 py-2 text-sm text-[var(--admin-success)]"><i className="ri-check-line" /> 결제된 고객 사이트 예약 {sync.created}건을 정산으로 만들었습니다.</p>}
      <SettlementBoard items={items} products={options} today={todayKst()} user={user?.name ?? ""} canStage={canActor(user, "settlement.stage")} canProfit={canProfit} cancelled={sync.cancelled} managers={staff} />
    </>
  );
}
