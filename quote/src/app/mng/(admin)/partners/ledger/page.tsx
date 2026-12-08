import Link from "next/link";
import AccountingTabs from "@/components/AccountingTabs";
import PageHead from "@/components/PageHead";
import { ledgerOf, listPartners, NO_SUPPLIER, PAY_TERMS_LABEL } from "@/lib/partners/service";
import { listSettlements } from "@/lib/settlements/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";
import { hrefOf, isDay, oneOf, str } from "@/lib/period";

export const dynamic = "force-dynamic";

/** 회계관리 › 거래처별 지급 현황: 정산의 지급 항목을 거래처로 모아 줄 돈·준 돈을 본다 */
export default async function PartnerLedgerPage({ searchParams }: PageProps<"/mng/partners/ledger">) {
  const sp = await searchParams;
  const from = isDay(sp.from) ? sp.from : "", to = isDay(sp.to) ? sp.to : "";
  const kind = oneOf(sp.kind, ["open", "all", "unregistered"] as const, "open"), q = str(sp.q).toLowerCase();
  // 명세서에 담을 줄: 지급 전 항목만(기본) / 지급완료 포함 전체. 두 가지 명세서(거래처 전달용 · 내부 확인용)에 같이 적용한다
  const scope = oneOf(sp.scope, ["open", "all"] as const, "open"), scopeLabel = scope === "open" ? "지급 전 항목만" : "지급완료 포함 전체";
  const [settlements, partners] = await Promise.all([listSettlements(), listPartners()]);
  const period = from || to ? { from: from || "0000-00-00", to: to || "9999-99-99" } : undefined;
  const all = ledgerOf(settlements, partners, period);
  const rows = all.filter((r) => (kind === "open" ? r.total - r.paid > 0 : kind === "unregistered" ? !r.partner && r.name !== NO_SUPPLIER : true) && (!q || [r.name, r.partner?.manager ?? "", r.partner?.kindLabel ?? "", ...r.categories].some((x) => x.toLowerCase().includes(q))));
  const sum = rows.reduce((a, r) => ({ total: a.total + r.total, paid: a.paid + r.paid, requested: a.requested + r.requested, unpaid: a.unpaid + r.unpaid, foreign: a.foreign + r.foreignOpen, lines: a.lines + r.lines }), { total: 0, paid: 0, requested: 0, unpaid: 0, foreign: 0, lines: 0 });
  const today = todayKst();
  /** 지급 명세서 엑셀 주소. forPartner: 거래처 전달용(환율 · 원화 환산 · 비고 없음), 아니면 내부 확인용 */
  const stmt = (name: string, forPartner?: boolean) => hrefOf("/api/partners/statement", { name, from, to, open: scope === "open" ? "1" : "", for: forPartner ? "partner" : "" });
  return (
    <>
      <PageHead
        crumb="회계"
        title="거래처별 지급 현황"
        desc={<>정산의 지급 항목을 지출거래처 이름으로 모았습니다. 거래처마다 지급 명세서(엑셀)를 두 가지로 내려받습니다. <b>거래처 전달용</b>은 거래처에 보내 거래처 청구서와 맞춰 보는 명세서라, 환율 · 원화 환산 · 비고 같은 내부 정보를 싣지 않고 금액을 그 줄의 화폐(엔화 줄은 엔화)로만 적습니다. <b>내부 확인용</b>은 송금 전에 우리 쪽에서 맞춰 보는 명세서이니 거래처에 보내지 마세요. 연락처·지급 계좌는 <Link href="/mng/cms/partners" className="underline">기준정보 › 거래처</Link>에 같은 이름으로 적어 두면 함께 나옵니다.</>}
        stats={[
          { label: "거래처", value: `${all.length}곳` },
          { label: "줄 돈이 남은 거래처", value: `${all.filter((r) => r.total - r.paid > 0).length}곳` },
          { label: "미지급 + 지급요청", value: krw(all.reduce((a, r) => a + r.total - r.paid, 0)) },
          { label: "그중 엔화분", value: `¥${krw(all.reduce((a, r) => a + r.foreignOpen, 0))}` },
          { label: "거래처 미등록", value: `${all.filter((r) => !r.partner && r.name !== NO_SUPPLIER).length}곳` },
        ]}
        actions={<AccountingTabs current="ledger" />}
      />
      <section className="admin-card min-w-0">
        <form className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3 text-sm">
          <select name="kind" defaultValue={kind} aria-label="범위"><option value="open">줄 돈이 남은 거래처</option><option value="all">전체 거래처</option><option value="unregistered">거래처 미등록만</option></select>
          <label className="flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">출발일 <input type="date" name="from" defaultValue={from} /> ~ <input type="date" name="to" defaultValue={to} /></label>
          <input name="q" defaultValue={str(sp.q)} placeholder="거래처 · 담당자 · 구분" className="w-48" aria-label="검색" />
          <select name="scope" defaultValue={scope} aria-label="명세서에 담을 줄" title="지급 명세서(거래처 전달용 · 내부 확인용)에 담을 줄입니다. 바꾼 뒤 ‘조회’를 누르세요."><option value="open">명세서: 지급 전 항목만</option><option value="all">명세서: 지급완료 포함 전체</option></select>
          <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
          {(from || to || q || kind !== "open" || scope !== "open") && <Link href="/mng/partners/ledger" className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>}
          <Link href={hrefOf("/mng/partners/ledger", { kind, q: str(sp.q), scope: scope === "open" ? "" : scope, from: `${today.slice(0, 7)}-01`, to: "" })} className="btn-ghost">이번 달 출발부터</Link>
          <span className="ml-auto text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{rows.length}</b>곳 · 지급할 금액 <b className="text-[var(--admin-text-strong)]">{krw(sum.total - sum.paid)}</b>원</span>
        </form>
        <div className="overflow-auto">
          <table className="admin-table min-w-[1260px]">
            <thead><tr><th>거래처</th><th>구분</th><th>담당자 · 연락처</th><th>결제 조건</th><th className="num">정산 · 줄</th><th className="num">합계</th><th className="num">지급완료</th><th className="num">지급요청</th><th className="num">미지급</th><th className="num">남은 엔화분</th><th>지급 계좌</th><th className="num" title={`엑셀로 내려받습니다 · ${scopeLabel}`}>지급 명세서</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td className="min-w-40 max-w-60"><b className="text-[var(--admin-text-strong)]">{r.partner ? <Link href={`/mng/cms/partners/${encodeURIComponent(r.partner.id)}`} className="hover:text-[var(--admin-primary)]">{r.name}</Link> : r.name}</b>{!r.partner && r.name !== NO_SUPPLIER && <Link href="/mng/cms/partners/new" className="admin-chip admin-chip--gray ml-1.5" title="기준정보에 같은 이름으로 등록하면 연락처·계좌가 함께 나옵니다">미등록</Link>}{r.partner && !r.partner.active && <span className="admin-chip admin-chip--gray ml-1.5">거래중지</span>}<span className="block text-xs tabular-nums text-[var(--admin-text-soft)]">출발 {r.firstDepart.slice(2)}{r.lastDepart !== r.firstDepart ? ` ~ ${r.lastDepart.slice(2)}` : ""}</span></td>
                  <td className="text-xs">{r.partner?.kindLabel && <b className="block text-[var(--admin-text-strong)]">{r.partner.kindLabel}</b>}<span className="text-[var(--admin-text-muted)]">{r.categories.join(" · ")}</span></td>
                  <td className="text-xs">{r.partner?.manager || r.partner?.phone ? <>{r.partner.manager}<span className="block tabular-nums text-[var(--admin-text-muted)]">{r.partner.phone}</span></> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="whitespace-nowrap text-xs">{PAY_TERMS_LABEL[r.partner?.payTerms ?? ""] ?? <span className="text-[var(--admin-text-soft)]">-</span>}{r.partner?.payDay && <span className="block text-[var(--admin-text-muted)]">{r.partner.payDay}</span>}</td>
                  <td className="num whitespace-nowrap">{r.settlements}건 · {r.lines}줄</td>
                  <td className="num">{krw(r.total)}</td>
                  <td className="num text-[var(--admin-success)]">{r.paid ? krw(r.paid) : "-"}</td>
                  <td className="num">{r.requested ? krw(r.requested) : "-"}</td>
                  <td className="num font-bold text-[var(--admin-text-strong)]">{r.unpaid ? krw(r.unpaid) : "-"}</td>
                  <td className="num">{r.foreignOpen ? `¥${krw(r.foreignOpen)}` : "-"}</td>
                  <td className="max-w-52 text-xs text-[var(--admin-text-muted)]">{r.partner?.bankInfo || "-"}</td>
                  <td className="num whitespace-nowrap">{r.name !== NO_SUPPLIER && <><a href={stmt(r.name, true)} className="admin-btn admin-btn--light admin-btn--xs" title={`지급 명세서(거래처 전달용) · ${scopeLabel} — 거래처에 보내 거래처 청구서와 맞춰 보는 명세서입니다. 환율 · 원화 환산 · 비고는 싣지 않습니다.`}><i className="ri-file-excel-2-line" /> 거래처 전달용</a>{" "}</>}<a href={stmt(r.name)} className="btn-ghost" title={`지급 명세서(내부 확인용) · ${scopeLabel} — 송금 전에 우리 쪽에서 맞춰 보는 명세서입니다. 환율 · 원화 환산 · 비고가 실려 있으니 거래처에 보내지 마세요.`}>내부 확인용</a></td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={12} className="py-10 text-center text-[var(--admin-text-muted)]">{all.length ? "조건에 맞는 거래처가 없습니다." : "아직 지급 항목이 없습니다. 정산을 등록하면 거래처별로 모입니다."}</td></tr>}
            </tbody>
            {rows.length > 0 && <tfoot><tr className="font-bold"><td colSpan={4} className="px-3.5">합계 {rows.length}곳</td><td className="num">{sum.lines}줄</td><td className="num">{krw(sum.total)}</td><td className="num">{krw(sum.paid)}</td><td className="num">{krw(sum.requested)}</td><td className="num">{krw(sum.unpaid)}</td><td className="num">{sum.foreign ? `¥${krw(sum.foreign)}` : "-"}</td><td colSpan={2} /></tr></tfoot>}
          </table>
        </div>
      </section>
    </>
  );
}
