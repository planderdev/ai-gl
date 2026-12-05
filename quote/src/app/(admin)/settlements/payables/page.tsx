import PageHead from "@/components/PageHead";
import PayableBoard from "@/components/PayableBoard";
import SettlementTabs from "@/components/SettlementTabs";
import { listSettlements } from "@/lib/settlements/service";
import { listVouchers } from "@/lib/expenses/service";
import { payablesOf } from "@/lib/settlements/calc";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";

/** 정산관리 › 지급 내역: 거래처에 줄 돈을 한곳에 모아 지급요청·지급완료 처리 */
export default async function PayablesPage() {
  const [items, vouchers] = await Promise.all([listSettlements(), listVouchers()]);
  // 줄 → 묶인 지출결의서 번호
  const voucherOf = Object.fromEntries(vouchers.flatMap((v) => (v.links ?? []).map((l) => [`${l.settlementId}:${l.lineId}`, v.code])));
  const rows = payablesOf(items);
  const sum = (st: string) => rows.filter((p) => p.line.payStatus === st).reduce((a, p) => a + p.krw, 0);
  const unpaidJpy = rows.filter((p) => p.line.payStatus !== "paid").reduce((a, p) => a + p.foreign, 0);
  return (
    <>
      <PageHead
        crumb="정산관리"
        title="지급 내역"
        desc="모든 정산의 지급 항목을 한 줄씩 모았습니다. 왼쪽 거래처를 누르면 그 거래처에 줄 돈만 보이고, 줄을 골라 지급요청·지급완료를 한 번에 처리하거나, ‘결의서 만들기’로 거래처별 지출결의서를 올립니다. 금액·거래처를 고치려면 정산번호를 눌러 정산 상세에서 고칩니다."
        stats={[
          { label: "지급 항목", value: `${rows.length}줄` },
          { label: "미지급", value: krw(sum("unpaid")) },
          { label: "지급요청", value: krw(sum("requested")) },
          { label: "지급완료", value: krw(sum("paid")) },
          { label: "줄 돈 중 엔화분", value: `¥${krw(unpaidJpy)}` },
        ]}
        actions={<SettlementTabs current="payables" />}
      />
      <PayableBoard items={items} today={todayKst()} voucherOf={voucherOf} />
    </>
  );
}
