import { Fragment } from "react";
import Link from "next/link";
import PageHead from "@/components/PageHead";
import SettlementTabs from "@/components/SettlementTabs";
import { listSettlements, syncPaidBookings } from "@/lib/settlements/service";
import { STAGE_LABEL, stageOf } from "@/lib/settlements/calc";
import { receivableKindOf, receivableLeft as left } from "@/lib/trips/dashboard";
import { dayLabel, hrefOf, inPeriod, md, oneOf, periodOf, shiftDays, str } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import type { Settlement } from "@/types";

export const dynamic = "force-dynamic";
const KINDS = [["due", "미수"], ["done", "완납"], ["over", "과납"], ["nosale", "판매금액 없음"], ["all", "전체"]] as const;
const GROUPS = [["", "묶지 않음"], ["manager", "담당자별"], ["region", "지역별"], ["month", "출발 월별"]] as const;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);

/**
 * 정산관리 › 미수 현황: 출발일 기간의 정산을 미수·완납·과납으로 나눠 본다.
 * 구분은 `receivableKindOf` 한 곳에서 정한다(첫 화면 ‘오늘의 할 일’의 미수 건수도 같은 함수로 센다).
 * 판매금액을 아직 적지 않은 정산(판매 0 · 입금 0)은 완납으로 세지 않고 ‘판매금액 없음’으로만 본다.
 */
export default async function ReceivablesPage({ searchParams }: PageProps<"/mng/settlements/receivables">) {
  const sp = await searchParams;
  const today = todayKst();
  const p = periodOf(sp, { from: shiftDays(today, -180), to: shiftDays(today, 180) });
  const kind = oneOf(sp.kind, ["due", "done", "over", "nosale", "all"] as const, "due");
  const group = oneOf(sp.group, ["", "manager", "region", "month"] as const, "");
  const q = str(sp.q).toLowerCase();
  await syncPaidBookings().catch(() => null);
  const inRange = (await listSettlements()).filter((s) => inPeriod(s.departDate, p)).filter((s) => !q || [s.code, s.customerName, s.productName, s.manager ?? "", s.region].some((v) => v.toLowerCase().includes(q)));
  const list = inRange.filter((s) => kind === "all" || receivableKindOf(s) === kind).sort((a, b) => a.departDate.localeCompare(b.departDate) || a.code.localeCompare(b.code));
  const keyOf = (s: Settlement) => (group === "manager" ? s.manager || "담당자 미지정" : group === "region" ? s.region || "지역 미지정" : group === "month" ? s.departDate.slice(0, 7) : "");
  const groups = new Map<string, Settlement[]>();
  for (const s of list) groups.set(keyOf(s), [...(groups.get(keyOf(s)) ?? []), s]);
  const sum = (x: Settlement[]) => ({ people: x.reduce((a, s) => a + s.people, 0), sale: x.reduce((a, s) => a + s.saleAmount, 0), paid: x.reduce((a, s) => a + s.paidAmount, 0), left: x.reduce((a, s) => a + left(s), 0) });
  const total = sum(list);
  const due = inRange.filter((s) => receivableKindOf(s) === "due");
  const soon = due.filter((s) => { const d = daysBetween(today, s.departDate); return d >= 0 && d <= 14; });
  const past = due.filter((s) => s.departDate < today);
  const href = (x: Record<string, string>) => hrefOf("/mng/settlements/receivables", { from: p.from, to: p.to, kind: kind === "due" ? undefined : kind, group: group || undefined, q: str(sp.q) || undefined, ...x });
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="미수 현황"
        desc="미수금 = 판매금액 − 입금 합계. 출발일이 이 기간에 드는 정산을 미수·완납·과납으로 나눠 봅니다. 판매금액을 아직 적지 않은 정산은 완납으로 세지 않고 ‘판매금액 없음’으로 따로 봅니다. 미수를 정리하려면 정산번호를 눌러 ‘판매·입금’ 탭에 입금을 넣거나, 은행 입금 화면에서 입금을 연결합니다."
        stats={[
          { label: "미수 정산", value: `${due.length}건` },
          { label: "미수금 합계", value: krw(due.reduce((a, s) => a + left(s), 0)) },
          { label: "14일 안에 출발", value: `${soon.length}건 · ${krw(soon.reduce((a, s) => a + left(s), 0))}` },
          { label: "출발이 지난 미수", value: `${past.length}건 · ${krw(past.reduce((a, s) => a + left(s), 0))}` },
        ]}
        actions={<SettlementTabs current="receivables" />}
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-[var(--admin-text-muted)]">구분</span>
        {KINDS.map(([k, l]) => <Link key={k} href={href({ kind: k === "due" ? "" : k })} aria-current={kind === k ? "true" : undefined} className={`admin-chip ${kind === k ? "" : "admin-chip--gray"}`}>{l}</Link>)}
        <span className="ml-3 text-sm text-[var(--admin-text-muted)]">묶기</span>
        {GROUPS.map(([k, l]) => <Link key={k || "none"} href={href({ group: k })} aria-current={group === k ? "true" : undefined} className={`admin-chip ${group === k ? "" : "admin-chip--gray"}`}>{l}</Link>)}
      </div>
      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            {kind !== "due" && <input type="hidden" name="kind" value={kind} />}{group && <input type="hidden" name="group" value={group} />}
            <span className="text-[var(--admin-text-muted)]">출발일</span><input type="date" name="from" defaultValue={p.from} aria-label="시작일" /> ~ <input type="date" name="to" defaultValue={p.to} aria-label="종료일" />
            <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 · 담당자 검색" className="w-52" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
          </form>
          <span className="text-xs text-[var(--admin-text-muted)]">{list.length}건</span>
        </div>
        <div className="admin-card__body admin-card__body--flush max-h-[70vh] overflow-auto">
          <table className="admin-table min-w-[1180px]">
            <thead className="sticky top-0 z-10"><tr><th>출발 ~ 도착</th><th>정산번호</th><th>상품 · 예약자</th><th className="num">인원</th><th className="num">판매금액</th><th className="num">입금액</th><th className="num">잔액</th><th>구분</th><th>담당자</th><th>단계</th></tr></thead>
            <tbody>
              {[...groups.entries()].sort(([a], [b]) => a.localeCompare(b, "ko")).map(([k, items]) => { const g = sum(items); return (
                <Fragment key={k || "all"}>
                  {group && <tr className="bg-[var(--admin-surface-muted)]"><td colSpan={3} className="font-bold text-[var(--admin-text-strong)]">{group === "month" ? `${k.slice(2, 4)}년 ${Number(k.slice(5, 7))}월 출발` : k} <span className="font-normal text-[var(--admin-text-muted)]">{items.length}건</span></td><td className="num font-bold">{g.people}</td><td className="num font-bold">{krw(g.sale)}</td><td className="num font-bold">{krw(g.paid)}</td><td className="num font-bold">{krw(g.left)}</td><td colSpan={3} /></tr>}
                  {items.map((s) => { const l = left(s), k = receivableKindOf(s), d = daysBetween(today, s.departDate); return (
                    <tr key={s.id}>
                      <td className="whitespace-nowrap tabular-nums"><span className="text-[var(--admin-text-strong)]">{dayLabel(s.departDate)}</span><span className="text-[var(--admin-text-soft)]"> ~ {md(s.returnDate)}</span>{l > 0 && d >= 0 && d <= 14 && <span className="admin-chip admin-chip--danger ml-1.5 !min-h-5 !px-1.5 !text-[11px]">{d === 0 ? "오늘" : `D-${d}`}</span>}{l > 0 && d < 0 && <span className="admin-chip admin-chip--warning ml-1.5 !min-h-5 !px-1.5 !text-[11px]">출발 지남</span>}</td>
                      <td className="whitespace-nowrap"><Link href={`/mng/settlements/${s.id}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{s.code}</Link></td>
                      <td className="min-w-56 max-w-96"><span className="block truncate" title={s.productName}>{s.productName || "(상품명 없음)"}</span><span className="text-xs text-[var(--admin-text-muted)]">{s.customerName}{s.region ? ` · ${s.region}` : ""}</span></td>
                      <td className="num">{s.people}</td><td className="num">{krw(s.saleAmount)}</td><td className="num">{krw(s.paidAmount)}</td>
                      <td className={`num font-bold ${l > 0 ? "text-[var(--admin-danger)]" : l < 0 ? "text-[var(--admin-warning)]" : ""}`}>{krw(l)}</td>
                      <td className="whitespace-nowrap">{k === "due" ? <span className="admin-chip admin-chip--danger">미수</span> : k === "over" ? <span className="admin-chip admin-chip--warning">과납</span> : k === "done" ? <span className="admin-chip admin-chip--success">완납</span> : <span className="admin-chip admin-chip--gray" title="판매금액을 아직 적지 않은 정산">판매금액 없음</span>}</td>
                      <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{s.manager || "-"}</td>
                      <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{STAGE_LABEL[stageOf(s)]}</td>
                    </tr>
                  ); })}
                </Fragment>
              ); })}
              {!list.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">{kind === "due" ? "이 기간에 미수금이 남은 정산이 없습니다." : "조건에 맞는 정산이 없습니다."}</td></tr>}
            </tbody>
            {list.length > 0 && <tfoot><tr className="bg-[var(--admin-surface-muted)] font-bold"><td colSpan={3} className="px-3.5 py-3 text-sm">합계 {list.length}건</td><td className="num px-3.5">{total.people}</td><td className="num px-3.5">{krw(total.sale)}</td><td className="num px-3.5">{krw(total.paid)}</td><td className="num px-3.5">{krw(total.left)}</td><td colSpan={3} /></tr></tfoot>}
          </table>
        </div>
      </section>
    </>
  );
}
