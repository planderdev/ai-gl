import Link from "next/link";
import AccountingTabs from "@/components/AccountingTabs";
import DepositBoard from "@/components/DepositBoard";
import PageHead from "@/components/PageHead";
import { depositState, listDeposits, matchedOf } from "@/lib/deposits/service";
import { listSettlements } from "@/lib/settlements/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";

/** 회계관리 › 은행 입금: 통장 입금을 적어 두고 정산과 연결한다 */
export default async function DepositsPage() {
  const [items, settlements] = await Promise.all([listDeposits(), listSettlements()]);
  const today = todayKst(), ym = today.slice(0, 7);
  // 정산 상세에서 입금 줄을 직접 지운 경우: 연결은 남아 있지만 정산에는 없는 줄
  const present = new Set(settlements.flatMap((s) => s.receipts.map((r) => r.id)));
  const missing = items.flatMap((d) => d.matches.filter((m) => !present.has(m.receiptId)).map((m) => m.receiptId));
  const todo = items.filter((d) => ["open", "partial"].includes(depositState(d)));
  const month = items.filter((d) => d.date.startsWith(ym));
  return (
    <>
      <PageHead
        crumb="회계"
        title="은행 입금"
        desc={<>통장에 들어온 돈을 적어 두고 <b>정산 연결</b>을 누르면 그 정산의 입금 내역에 한 줄이 생기고 미수가 줄어듭니다. 한 입금을 여러 정산에 나눠 넣을 수 있고, 이자·환급처럼 예약과 무관한 돈은 ‘기타 입금’으로 표시합니다. 정산별 입금 합계는 <Link href="/mng/settlements/receipts" className="underline">정산관리 › 입금 현황</Link>에서 봅니다.</>}
        stats={[
          { label: "등록한 입금", value: `${items.length}건` },
          { label: `연결할 입금 ${todo.length}건`, value: krw(todo.reduce((a, d) => a + d.amount - matchedOf(d), 0)) },
          { label: "이번 달 입금", value: krw(month.reduce((a, d) => a + d.amount, 0)) },
          { label: "이번 달 연결한 금액", value: krw(month.reduce((a, d) => a + matchedOf(d), 0)) },
        ]}
        actions={<AccountingTabs current="deposits" />}
      />
      <DepositBoard items={items} today={today} missing={missing} candidates={settlements.map((s) => ({ id: s.id, code: s.code, customerName: s.customerName, productName: s.productName, departDate: s.departDate, saleAmount: s.saleAmount, paidAmount: s.paidAmount, closed: s.closed }))} />
    </>
  );
}
