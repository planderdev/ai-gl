import type { Metadata } from "next";
import Link from "next/link";
import PageHead from "@/components/PageHead";
import { requirePage } from "@/lib/auth/access";
import { todayKst } from "@/lib/crawler/airseoul";
import { LOCAL_CURRENCIES, LOCAL_CURRENCY_LABEL, dayShort, flowHref, localCashSum, localMoney, won } from "@/lib/inquiries/flow";
import { listLocalCash } from "@/lib/inquiries/flow-service";
import { hrefOf, isDay, monthStart, oneOf, shiftDays, str } from "@/lib/period";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "현지 현금 수취" };
const MAX_ROWS = 500;

/**
 * 상담/예약 › 현지 현금 수취(관리자 전용): 현지에서 현금으로 받은 금액(공식 결제금액 + 알파)을 건별로 본다.
 * 메뉴도 `localfee.view` 가 있는 역할에만 보이고, 이 화면도 서버에서 막는다. 기록은 문의 진행 화면의 결제 탭에서 넣는다.
 * 이 금액은 견적 · 매출 · 정산 · 고객 문서 어디에도 들어가지 않는다.
 */
export default async function LocalCashPage({ searchParams }: PageProps<"/inquiries/local-cash">) {
  const actor = await requirePage("localfee.view");
  const sp = await searchParams;
  const today = todayKst();
  const from = isDay(sp.from) ? sp.from : monthStart(shiftDays(today, -60)), to = isDay(sp.to) ? sp.to : today;
  const currency = oneOf(sp.currency, ["", ...LOCAL_CURRENCIES] as const, ""), q = str(sp.q).toLowerCase();
  const all = await listLocalCash();
  const scoped = all.filter((x) => (!currency || x.currency === currency) && (!q || [x.bookerName, x.title, x.item, x.memo].some((v) => v.toLowerCase().includes(q))));
  const rows = scoped.filter((x) => x.date >= from && x.date <= to);
  // 기간 밖(더 오래됐거나 수취일을 앞날로 적은 기록)이 있으면 알리고, 그 기록까지 한 번에 여는 주소를 만든다
  const outside = scoped.length - rows.length;
  const wide = outside ? hrefOf("/inquiries/local-cash", { from: scoped.reduce((a, x) => (x.date < a ? x.date : a), from), to: scoped.reduce((a, x) => (x.date > a ? x.date : a), to), currency: currency || undefined, q: str(sp.q) || undefined }) : "";
  const sums = localCashSum(rows), trips = new Set(rows.map((x) => x.inquiryId));
  // 건(문의)마다 한 번만 센 공식 결제금액
  const official = [...trips].reduce((a, id) => a + (rows.find((x) => x.inquiryId === id)?.total ?? 0), 0);
  return (
    <>
      <PageHead
        crumb="상담/예약"
        title="현지 현금 수취"
        desc={<>골프장 점심비처럼 <b>현지에서 현금으로 받은 금액</b>(공식 결제금액 + 알파)을 건별로 모아 봅니다. 관리자 계정에만 보이는 화면이고, 이 금액은 견적 · 매출 · 정산 · 고객 문서에 들어가지 않습니다. 기록은 문의 진행 화면의 <b>결제</b> 탭에서 넣고 지웁니다.</>}
        stats={[
          ...LOCAL_CURRENCIES.map((c) => ({ label: `수취 합계(${LOCAL_CURRENCY_LABEL[c]})`, value: localMoney(c, sums.find((x) => x.currency === c)?.amount ?? 0) })),
          { label: "수취 건수", value: `${rows.length.toLocaleString()}건` },
          { label: "행사 수", value: `${trips.size.toLocaleString()}건` },
          { label: "공식 결제금액(해당 행사)", value: won(official) },
        ]}
      />
      {actor.pending && <p className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-error-warning-line" /> 아직 관리자 계정을 지정하지 않아(관리자 지정 전) <b>모든 계정에 이 화면이 보입니다</b>. 환경 변수 LOGIN_ADMIN_IDS 에 관리자 계정(대표님 · 부장님)을 넣으면 그 계정에만 메뉴와 화면이 보입니다.</p>}
      <section className="admin-card">
        <form className="flex flex-wrap items-center gap-2 border-b border-[var(--admin-border)] p-3 text-sm">
          <label className="flex items-center gap-1.5 text-xs text-[var(--admin-text-muted)]">수취일 <input type="date" name="from" defaultValue={from} /> ~ <input type="date" name="to" defaultValue={to} /></label>
          <select name="currency" defaultValue={currency} aria-label="통화"><option value="">통화 전체</option>{LOCAL_CURRENCIES.map((c) => <option key={c} value={c}>{LOCAL_CURRENCY_LABEL[c]}</option>)}</select>
          <input name="q" defaultValue={str(sp.q)} placeholder="예약자 · 상품 · 내역" className="w-52" aria-label="검색" />
          <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
          <Link href={hrefOf("/inquiries/local-cash", { from: monthStart(today), to: today })} className="btn-ghost">이번 달</Link>
          {(sp.from || sp.to || currency || q) && <Link href="/inquiries/local-cash" className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>}
          <span className="ml-auto text-[var(--admin-text-muted)]"><b className="text-[var(--admin-text-strong)]">{rows.length.toLocaleString()}</b>건{outside > 0 && <> · <Link href={wide} className="font-bold text-[var(--admin-primary)] underline">기간 밖 {outside.toLocaleString()}건 함께 보기</Link></>}</span>
        </form>
        {rows.length > MAX_ROWS && <p className="border-b border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-3 py-2 text-sm text-[var(--admin-text-muted)]">조건에 맞는 {rows.length.toLocaleString()}건 가운데 최근 {MAX_ROWS}건만 보여 줍니다. 합계는 전체 기준입니다.</p>}
        <div className="max-h-[70vh] overflow-auto">
          <table className="admin-table min-w-[980px]">
            <thead className="sticky top-0 z-10"><tr><th>수취일</th><th>예약자</th><th>상품</th><th>출발일</th><th>내역</th><th className="text-right">수취 금액</th><th className="text-right">공식 결제금액</th><th className="text-right">입금 확인</th><th>메모</th><th>기록</th></tr></thead>
            <tbody>
              {rows.slice(0, MAX_ROWS).map((x) => (
                <tr key={`${x.inquiryId}-${x.id}`}>
                  <td className="whitespace-nowrap tabular-nums">{dayShort(x.date)}</td>
                  <td className="whitespace-nowrap font-bold"><Link href={flowHref(x.inquiryId)} className="text-[var(--admin-primary)]">{x.bookerName || "(이름 없음)"}</Link></td>
                  <td className="max-w-[220px] truncate" title={x.title}>{x.title}</td>
                  <td className="whitespace-nowrap tabular-nums">{dayShort(x.departDate)}</td>
                  <td>{x.item}</td>
                  <td className="whitespace-nowrap text-right font-bold tabular-nums">{localMoney(x.currency, x.amount)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums">{won(x.total)}</td>
                  <td className="whitespace-nowrap text-right tabular-nums text-[var(--admin-text-muted)]">{won(x.paid)}</td>
                  <td className="text-[13px] text-[var(--admin-text-muted)]">{x.memo}</td>
                  <td className="whitespace-nowrap text-xs text-[var(--admin-text-muted)]">{x.at.slice(0, 10)} {x.by}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={10} className="py-10 text-center text-[var(--admin-text-muted)]">이 기간에 기록한 현지 현금 수취가 없습니다. 문의 진행 화면의 결제 탭에서 ‘수취 기록’으로 넣습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
