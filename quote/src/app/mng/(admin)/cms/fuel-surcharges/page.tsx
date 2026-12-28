import { Fragment } from "react";
import Link from "next/link";
import PageHead from "@/components/PageHead";
import CmsRowActions from "@/components/CmsRowActions";
import TaxApplyButton from "@/components/TaxApplyButton";
import { carrierNames, listSurcharges } from "@/lib/surcharges/service";
import { BASIS_LABEL, checkProducts, PHASE_CHIP, PHASE_LABEL, phaseOf, routeKey, routeText, roundTripKrw, TAX_CHECK_CHIP, TAX_CHECK_LABEL, type Surcharge, type TaxCheck } from "@/lib/surcharges/labels";
import { products } from "@/lib/products/service";
import { hrefOf, isDay, monthLabel, oneOf, str } from "@/lib/period";
import { todayKst } from "@/lib/crawler/airseoul";
import { krw } from "@/lib/format";

export const dynamic = "force-dynamic";
const ID = "fuel-surcharges";

/**
 * 부가정보 › 유류할증료: 항공사 · 노선별로 적용 기간과 금액을 모아 보고, 여행상품의 월별 유택과 맞춰 본다.
 * 등록 · 수정 · 삭제는 CMS 공통 화면(`/mng/cms/fuel-surcharges/<id>`)이 하고, 이 화면은 목록만 대신한다.
 * 여행상품은 읽기만 하고, 사람이 ‘여행상품에 반영’을 누른 달만 `/api/surcharges/apply` 가 바꾼다.
 */
export default async function FuelSurchargePage({ searchParams }: PageProps<"/mng/cms/fuel-surcharges">) {
  const sp = await searchParams;
  const today = todayKst();
  const day = isDay(sp.day) ? sp.day : today;
  const show = oneOf(sp.show, ["live", "all"] as const, "live");
  const check = oneOf(sp.check, ["", "all"] as const, "");
  const airline = str(sp.airline).toUpperCase(), q = str(sp.q).toLowerCase();
  const [all, nameOf, sheets] = await Promise.all([listSurcharges(), carrierNames(), products().list().catch(() => [])]);
  const query = { day: day === today ? undefined : day, show: show === "live" ? undefined : show, airline: airline || undefined, q: str(sp.q) || undefined };

  const phase = (s: Surcharge) => phaseOf(s, day);
  const rows = all
    .filter((s) => !airline || s.airline === airline)
    .filter((s) => show === "all" || phase(s) === "now" || phase(s) === "next")
    .filter((s) => !q || [s.airline, nameOf(s.airline), s.region, s.origin, s.arrive, s.leave, s.memo].some((v) => v.toLowerCase().includes(q)));
  // 노선별로 묶는다: 항공사 이름 → 노선 순, 묶음 안에서는 시작일이 늦은 줄이 위
  const byRoute = new Map<string, Surcharge[]>();
  for (const s of rows) byRoute.set(routeKey(s), [...(byRoute.get(routeKey(s)) ?? []), s]);
  const groups = [...byRoute.values()]
    .map((list) => list.sort((a, b) => b.start.localeCompare(a.start) || b.updatedAt.localeCompare(a.updatedAt)))
    .sort((a, b) => nameOf(a[0].airline).localeCompare(nameOf(b[0].airline), "ko") || routeText(a[0]).localeCompare(routeText(b[0])));
  const airlines = [...new Set(all.map((s) => s.airline).filter(Boolean))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "ko"));

  // 여행상품의 유택과 맞춰 보기(이번 달부터). 기준 자료가 없는 달은 건수로만 알리고, ‘모두 보기’에서 편다
  const checks = checkProducts(sheets, all, today.slice(0, 7));
  const count = (st: string) => checks.filter((c) => c.state === st).length;
  const shown = checks.filter((c) => check === "all" || c.state !== "none").sort((a, b) => Number(b.state === "diff") - Number(a.state === "diff") || a.productName.localeCompare(b.productName, "ko") || a.month.localeCompare(b.month));
  const noRef = count("none");
  // ‘여행상품에 반영’: 금액이 다르거나 여행상품이 미정인 달만. 화면에서 본 값(from · expect)을 함께 보내 그사이 바뀐 줄은 서버가 건너뛴다
  const itemOf = (c: TaxCheck) => ({ productId: c.productId, month: c.month, from: c.sheetTax, expect: c.refKrw ?? 0 });
  const change = (c: TaxCheck) => `${typeof c.sheetTax === "number" ? krw(c.sheetTax) : c.sheetTax} → ${krw(c.refKrw)}`;
  const todo = checks.filter((c) => c.applicable);

  return (
    <>
      <PageHead
        crumb="부가정보"
        title="유류할증료"
        desc={<>항공사가 알려 준 유류할증료와 택스를 노선 · 적용 기간별로 적어 두는 기준 자료입니다. 금액은 1인 기준이고, 편도로 적은 줄은 두 배로 <b>왕복 합계</b>를 냅니다 — 여행상품의 월별 <b>유택</b>(유류할증 + 택스)과 같은 기준입니다. 여행상품 계산이 이 자료를 스스로 읽어 가지는 않습니다. 아래 ‘여행상품의 유택과 맞춰 보기’에서 금액이 다른 달을 찾아 <b>여행상품에 반영</b>을 누르면 그 달 유택이 기준 금액으로 바뀝니다.</>}
        stats={[
          { label: "등록", value: `${all.length}줄 · 노선 ${new Set(all.map(routeKey)).size}개` },
          { label: day === today ? "오늘 적용 중" : `${day} 적용 중`, value: `${all.filter((s) => phase(s) === "now").length}줄` },
          { label: "적용 예정", value: `${all.filter((s) => phase(s) === "next").length}줄` },
          { label: "여행상품과 다른 달", value: `${count("diff")}개` },
        ]}
        actions={<>
          <Link href="/mng/cms/carriers" className="admin-btn admin-btn--light"><i className="ri-plane-line" /> 교통편</Link>
          <a href={`/api/cms/${ID}/export`} className="admin-btn admin-btn--light"><i className="ri-file-excel-2-line" /> 엑셀 다운로드</a>
          <Link href={`/mng/cms/${ID}/new`} className="admin-btn admin-btn--primary"><i className="ri-add-line" /> 유류할증료 등록</Link>
        </>}
      />

      <section className="admin-card">
        <div className="admin-card__head">
          <form className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex items-center gap-1.5 text-[var(--admin-text-muted)]">기준일 <input type="date" name="day" defaultValue={day} /></label>
            <select name="airline" defaultValue={airline} aria-label="항공사"><option value="">항공사 전체</option>{airlines.map((a) => <option key={a} value={a}>{nameOf(a)} ({a})</option>)}</select>
            <select name="show" defaultValue={show} aria-label="보기"><option value="live">적용 중 · 예정만</option><option value="all">지난 금액 · 중지 포함</option></select>
            <input name="q" defaultValue={str(sp.q)} placeholder="지역 · 공항 · 비고 검색" aria-label="검색" className="w-48" />
            <button className="admin-btn admin-btn--light admin-btn--xs">조회</button>
            {(query.day || query.show || query.airline || query.q) && <Link href={`/mng/cms/${ID}`} className="text-xs text-[var(--admin-text-muted)] underline">초기화</Link>}
          </form>
          <span className="text-xs text-[var(--admin-text-muted)]">노선 {groups.length}개 · {rows.length}줄</span>
        </div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table min-w-[980px]">
            <thead><tr><th>적용 기간</th><th>상태</th><th>금액 기준</th><th className="num">유류할증료</th><th className="num">택스</th><th className="num">왕복 합계(1인)</th><th>비고</th><th>수정일</th><th className="num">관리</th></tr></thead>
            <tbody>
              {groups.map((list) => { const h = list[0]; return (
                <Fragment key={routeKey(h)}>
                  <tr>
                    <th colSpan={9} scope="rowgroup" className="!bg-[var(--admin-surface-muted)] !py-2 text-left">
                      <span className="font-bold text-[var(--admin-text-strong)]">{h.airline ? nameOf(h.airline) : "(항공사 없음)"}</span>
                      {h.airline && nameOf(h.airline) !== h.airline && <span className="ml-1.5 text-xs font-semibold text-[var(--admin-text-muted)]">{h.airline}</span>}
                      <span className="ml-3 font-semibold tabular-nums text-[var(--admin-text-strong)]">{routeText(h)}</span>
                      {[...new Set(list.map((s) => s.region).filter(Boolean))].map((r) => <span key={r} className="admin-chip admin-chip--gray ml-2 !min-h-5 !px-1.5 !text-[11px]">{r}</span>)}
                    </th>
                  </tr>
                  {list.map((s) => { const ph = phase(s); return (
                    <tr key={s.id} className={ph === "past" || ph === "off" ? "opacity-60" : ""}>
                      <td className="whitespace-nowrap tabular-nums"><Link href={`/mng/cms/${ID}/${encodeURIComponent(s.id)}`} className="font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]">{s.start || "처음부터"} ~ {s.end || "계속"}</Link></td>
                      <td className="whitespace-nowrap"><span className={PHASE_CHIP[ph]}>{PHASE_LABEL[ph]}</span></td>
                      <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{BASIS_LABEL[s.basis]}</td>
                      <td className="num">{krw(s.fuelKrw)}</td>
                      <td className="num">{s.taxKrw ? krw(s.taxKrw) : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                      <td className="num font-bold text-[var(--admin-text-strong)]">{krw(roundTripKrw(s))}</td>
                      <td className="max-w-72 truncate text-[var(--admin-text-muted)]" title={s.memo}>{s.memo || <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                      <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{s.updatedAt.slice(0, 10) || "-"}</td>
                      <td className="num"><CmsRowActions collectionId={ID} id={s.id} singular="유류할증료" /></td>
                    </tr>
                  ); })}
                </Fragment>
              ); })}
              {!groups.length && <tr><td colSpan={9} className="py-10 text-center text-[var(--admin-text-muted)]">{all.length ? <>이 조건에 맞는 줄이 없습니다. <Link href={hrefOf(`/mng/cms/${ID}`, { show: "all" })} className="underline">지난 금액 · 중지 포함해서 보기</Link></> : <>아직 적어 둔 유류할증료가 없습니다. ‘유류할증료 등록’으로 항공사 · 노선 · 적용 기간 · 금액을 넣으세요.</>}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-card" aria-label="여행상품의 유택과 맞춰 보기">
        <div className="admin-card__head">
          <div>
            <h2 className="text-base font-bold text-[var(--admin-text-strong)]">여행상품의 유택과 맞춰 보기</h2>
            <p className="mt-1 text-xs text-[var(--admin-text-muted)]">항공 포함 여행상품에 적힌 {monthLabel(today.slice(0, 7))}부터의 월별 유택을, 같은 항공사 · 노선의 그 달 1일 기준 금액(왕복 합계)과 견줍니다. ‘여행상품에 반영’을 누른 달만 여행상품의 유택이 기준 금액으로 바뀝니다.</p>
          </div>
          <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-xs text-[var(--admin-text-muted)]"><span>다름 {count("diff")} · 여행상품 미정 {count("undecided")} · 같음 {count("same")}{noRef ? <> · 기준 없음 {noRef} <Link href={hrefOf(`/mng/cms/${ID}`, { ...query, check: check === "all" ? undefined : "all" })} scroll={false} className="underline">{check === "all" ? "접기" : "모두 보기"}</Link></> : null}</span>
            {checks.length > 0 && <TaxApplyButton primary min={2} items={todo.map(itemOf)} label={`다름 · 미정 ${todo.length}건 모두 반영`} confirmText={`여행상품 ${new Set(todo.map((c) => c.productId)).size}장의 유택 ${todo.length}건을 기준 금액으로 바꿉니다.\n${todo.slice(0, 8).map((c) => `· ${c.productName} ${monthLabel(c.month)}: ${change(c)}`).join("\n")}${todo.length > 8 ? `\n· 그 밖에 ${todo.length - 8}건` : ""}`} />}
          </span>
        </div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table min-w-[1040px]">
            <thead><tr><th>여행상품</th><th>항공사 · 노선</th><th>달</th><th className="num">여행상품 유택</th><th className="num">기준 왕복 합계</th><th className="num">차이</th><th>맞춰 본 결과</th><th className="num">반영</th></tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={`${c.productId}|${c.month}`}>
                  <td className="min-w-56 max-w-96"><Link href={`/mng/products/${encodeURIComponent(c.productId)}`} className="block truncate font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]" title={c.productName}>{c.productName}</Link></td>
                  <td className="whitespace-nowrap text-[var(--admin-text-muted)]">{nameOf(c.airline)} · <span className="tabular-nums">{routeText(c.leg)}</span></td>
                  <td className="whitespace-nowrap tabular-nums">{monthLabel(c.month)}</td>
                  <td className="num">{typeof c.sheetTax === "number" ? krw(c.sheetTax) : c.sheetTax}</td>
                  <td className="num">{c.ref && c.refKrw != null ? <Link href={`/mng/cms/${ID}/${encodeURIComponent(c.ref.id)}`} className="hover:text-[var(--admin-primary)] hover:underline" title={`${c.ref.start || "처음부터"} ~ ${c.ref.end || "계속"} 적용`}>{krw(c.refKrw)}</Link> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="num whitespace-nowrap">{c.diff ? <b className="text-[var(--admin-danger)]">{c.diff > 0 ? "+" : "−"}{krw(Math.abs(c.diff))}</b> : c.diff === 0 ? "0" : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                  <td className="whitespace-nowrap"><span className={TAX_CHECK_CHIP[c.state]}>{TAX_CHECK_LABEL[c.state]}</span></td>
                  <td className="num whitespace-nowrap">{c.applicable ? <TaxApplyButton key={`${c.sheetTax}|${c.refKrw}`} items={[itemOf(c)]} label="여행상품에 반영" confirmText={`${c.productName}\n${monthLabel(c.month)} 유택을 ${change(c)} 으로 바꿉니다.`} /> : <span className="text-[var(--admin-text-soft)]">-</span>}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={8} className="py-10 text-center text-[var(--admin-text-muted)]">{!checks.length ? "이번 달부터의 유택이 적힌 항공 포함 여행상품이 없습니다." : !all.length ? `유류할증료를 넣으면 여행상품 ${new Set(checks.map((c) => c.productId)).size}장의 월별 유택과 맞춰 봅니다.` : "기준 자료와 맞는 항공사 · 노선의 여행상품이 없습니다. ‘모두 보기’로 기준이 없는 여행상품을 확인하세요."}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
