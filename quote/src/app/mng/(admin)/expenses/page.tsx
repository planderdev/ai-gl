import Link from "next/link";
import AccountingTabs from "@/components/AccountingTabs";
import ExpenseBoard from "@/components/ExpenseBoard";
import PageHead from "@/components/PageHead";
import { listVouchers, loadAccounts } from "@/lib/expenses/service";
import { VOUCHER_STATUSES } from "@/lib/expenses/labels";
import { oneOf } from "@/lib/period";
import { listPartners } from "@/lib/partners/service";
import { listSettlements } from "@/lib/settlements/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { currentActor } from "@/lib/auth/access";
import { canActor } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

/** 회계관리 › 지출결의서: 거래처에 보낼 돈을 결의서로 올려 결재 → 지급까지 따라간다 */
export default async function ExpensesPage({ searchParams }: PageProps<"/mng/expenses">) {
  const status = oneOf((await searchParams).status, ["", "open", ...VOUCHER_STATUSES] as const, "open"); // 머리줄 알림은 ?status=submitted 로 들어온다
  const [items, partners, settlements, actor, accounts] = await Promise.all([listVouchers(), listPartners(), listSettlements(), currentActor(), loadAccounts()]);
  const sum = (st: string) => items.filter((v) => v.status === st).reduce((a, v) => a + v.amountKrw, 0);
  const count = (st: string) => items.filter((v) => v.status === st).length;
  // 거래처 자동완성: 등록한 거래처 + 정산에 적힌 지출거래처
  const names = new Map(partners.filter((p) => p.active).map((p) => [p.name, p.bankInfo]));
  for (const s of settlements) for (const l of s.lines) { const k = l.supplier.trim(); if (k && !names.has(k)) names.set(k, ""); }
  return (
    <>
      <PageHead
        crumb="회계"
        title="지출결의서"
        desc={<>거래처에 보낼 돈을 결의서 한 장으로 올리고 <b>작성 → 결재상신 → 결재완료 → 지급완료</b> 순서로 넘깁니다. 행사 경비는 <Link href="/mng/settlements/payables" className="underline">정산관리 › 지급 내역</Link>에서 줄을 골라 ‘결의서 만들기’를 누르면 거래처별로 한 장씩 만들어지고, 지급완료로 넘기면 그 줄도 함께 지급완료가 됩니다. 마감된 정산에 묶인 결의서는 정산 마감을 취소한 뒤에 지급처리·지급취소할 수 있습니다. 임차료처럼 행사와 무관한 지출은 여기서 직접 적습니다. 사용계정은 <Link href="/mng/cms/settings/accounting" className="underline">설정 › 회계 설정</Link>의 계정과목 목록에서 고릅니다.</>}
        stats={[
          { label: "전체", value: `${items.length}장` },
          { label: `작성 ${count("draft")}장`, value: krw(sum("draft")) },
          { label: `결재상신 ${count("submitted")}장`, value: krw(sum("submitted")) },
          { label: `결재완료(지급 대기) ${count("approved")}장`, value: krw(sum("approved")) },
          { label: `지급완료 ${count("paid")}장`, value: krw(sum("paid")) },
        ]}
        actions={<AccountingTabs current="expenses" />}
      />
      <ExpenseBoard key={status} initialStatus={status} accountOptions={accounts.list} canApprove={canActor(actor, "voucher.approve")} canPay={canActor(actor, "voucher.pay")} me={actor && !actor.pending ? actor.id : ""} items={items} codes={Object.fromEntries(settlements.map((s) => [s.id, s.code]))} closed={settlements.filter((s) => s.closed).map((s) => s.id)} partners={[...names.entries()].map(([name, bankInfo]) => ({ name, bankInfo })).sort((a, b) => a.name.localeCompare(b.name, "ko"))} today={todayKst()} />
    </>
  );
}
