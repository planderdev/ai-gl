import type { Metadata } from "next";
import Link from "next/link";
import OpsFlowStrip from "@/components/OpsFlowStrip";
import PageHead from "@/components/PageHead";
import { URGENCY_CHIP, URGENCY_LABEL } from "@/lib/agent/guide";
import { todayKst } from "@/lib/crawler/airseoul";
import { pendingHref } from "@/lib/trips/dashboard";
import { countsOf, isOpsStage, OPS_DESC, OPS_ICON, OPS_LABEL, OPS_LINKS, OPS_STAGES, opsHref, type OpsItem, type OpsProductData, type OpsStage } from "@/lib/ops/flow";
import { buildOpsFlow } from "@/lib/ops/service";
import { syncPaidBookings } from "@/lib/settlements/service";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "운영 흐름" };

/** 전체 보기에서 단계마다 보여 주는 줄 수(나머지는 ‘모두 보기’로 그 단계만 연다) */
const TOP = 5;

/** 거래 한 줄: 할 일 · 근거 · 고객 · 요약. 문의 진행으로 가는 줄이 있어 미리 읽지 않는다(수배서 탭의 여권 열람 기록과 얽히지 않게) */
function Row({ item }: { item: OpsItem }) {
  return (
    <li>
      <Link href={item.href} prefetch={false} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm hover:bg-[var(--admin-surface-muted)]">
        <span className={URGENCY_CHIP[item.urgency]}>{URGENCY_LABEL[item.urgency]}</span>
        <b className="font-semibold text-[var(--admin-text-strong)]">{item.action}</b>
        {item.why && <span className="text-[var(--admin-text-muted)]">{item.why}</span>}
        <span className="ml-auto flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 text-right text-[13px]">
          <span><span className="font-semibold">{item.name || "(이름 없음)"}</span> <span className="text-[var(--admin-text-muted)]">· {item.summary}</span></span>
          {item.chips.map((c) => <span key={c} className="admin-chip admin-chip--gray !min-h-5 !px-1.5 !text-[11px]">{c}</span>)}
        </span>
      </Link>
    </li>
  );
}

function ProductBody({ p }: { p: OpsProductData | null }) {
  if (!p) return <p className="px-1 py-4 text-sm text-[var(--admin-text-muted)]">여행상품을 읽지 못했습니다. 잠시 뒤 새로 고쳐 보세요.</p>;
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {[["판매 중인 여행상품", `${p.selling}장`, "출발 기간이 남은 여행상품"], ["전체 여행상품", `${p.sheets}장`, `상품군 ${p.groups}개`], ["곧 끝남", `${p.ending.length}장`, "30일 안에 출발 기간 종료"], ["기간 지남", `${p.ended}장`, "출발 기간이 끝난 여행상품"]].map(([label, value, sub]) => (
          <div key={label} className="rounded-xl bg-[var(--admin-surface-muted)] px-2 py-2.5"><dt className="text-xs font-bold text-[var(--admin-text-muted)]">{label}</dt><dd className="text-lg font-extrabold tabular-nums text-[var(--admin-text-strong)]">{value}</dd><dd className="text-[11px] text-[var(--admin-text-soft)]">{sub}</dd></div>
        ))}
      </dl>
      {p.ending.length > 0 ? (
        <ul className="divide-y divide-[var(--admin-border)] rounded-xl border border-[var(--admin-border)]">
          {p.ending.map((x) => (
            <li key={x.id}><Link href={`/mng/products/${encodeURIComponent(x.id)}`} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm hover:bg-[var(--admin-surface-muted)]"><span className="admin-chip admin-chip--warning">곧 끝남</span><b className="font-semibold text-[var(--admin-text-strong)]">출발 기간 늘리기 · 새 시즌 여행상품 만들기</b><span className="text-[var(--admin-text-muted)]">{x.dateTo} 까지</span><span className="ml-auto text-[13px]"><span className="font-semibold">{x.name}</span> <span className="text-[var(--admin-text-muted)]">· {x.region}</span></span></Link></li>
          ))}
        </ul>
      ) : <p className="text-sm text-[var(--admin-text-muted)]"><i className="ri-checkbox-circle-line" /> {p.sheets ? "출발 기간이 곧 끝나는 여행상품이 없습니다." : "아직 여행상품이 없습니다. 새 여행상품을 만들거나 기존 엑셀을 가져오세요."}</p>}
    </div>
  );
}

/**
 * 운영 흐름: 상품 등록 → 예약 문의 → 견적서 발송 → 결제 확인 → 수배 → 확정서 · 일정표 → 정산서를 한 화면에 놓는다.
 * 거래(문의 한 건 · 예약 한 건)마다 지금 있는 단계와 다음에 할 일을 보여 주고, 줄을 누르면 그 일을 하는 화면이 열린다.
 * 읽기만 한다 — 자리와 할 일은 `ops/flow.ts` · 업무 에이전트의 `guideOf` 가 정한다. `?stage=quote` 처럼 주소로 한 단계만 열 수 있다.
 */
export default async function OpsFlowPage({ searchParams }: PageProps<"/mng/flow">) {
  const sp = await searchParams;
  const focus: OpsStage | null = isOpsStage(sp.stage) ? sp.stage : null;
  const today = todayKst();
  // 정산 현황 · 첫 화면과 같은 순서: 결제된 예약을 정산으로 맞춘 뒤 읽는다(정산 단계의 건수가 정산 현황과 어긋나지 않게)
  await syncPaidBookings().catch(() => null);
  const flow = await buildOpsFlow(today);
  const deals = flow.stages.reduce((a, s) => a + s.count, 0), now = flow.stages.reduce((a, s) => a + s.now, 0);
  const of = (stage: OpsStage) => flow.stages.find((s) => s.stage === stage);
  const shown = focus ? [focus] : [...OPS_STAGES];
  return (
    <>
      <PageHead
        crumb="운영 흐름"
        title="운영 흐름"
        desc={<>상품 등록 → 예약 문의 → 견적서 발송 → 결제 확인 → 수배 → 확정서 · 일정표 → 정산서. 거래마다 <b>지금 어느 단계인지</b>와 <b>다음에 할 일</b>을 한 화면에서 봅니다. 줄을 누르면 그 일을 하는 화면이 열립니다. <Link href="/mng/guide#flow" className="font-bold text-[var(--admin-primary)]">쓰는 법</Link></>}
        stats={[
          { label: "진행 중인 거래", value: `${deals.toLocaleString()}건` },
          { label: "지금 챙길 일", value: `${now.toLocaleString()}건` },
          { label: "출발 준비(확정서 단계)", value: `${(of("confirm")?.count ?? 0).toLocaleString()}건` },
          { label: "정산할 행사", value: `${(of("settle")?.count ?? 0).toLocaleString()}건` },
        ]}
        actions={<><Link href="/mng/inquiries" className="admin-btn admin-btn--primary"><i className="ri-customer-service-2-line" /> 문의관리</Link><Link href="/mng/cms/bookings/new" className="admin-btn admin-btn--light"><i className="ri-add-line" /> 예약 등록</Link><Link href="/mng/agent" className="admin-btn admin-btn--light"><i className="ri-compass-3-line" /> 업무 에이전트</Link></>}
      />
      {flow.failed.length > 0 && <p role="status" className="rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-4 py-3 text-sm text-[var(--admin-text-muted)]"><i className="ri-error-warning-line mr-1 text-[var(--admin-warning)]" aria-hidden />지금 읽지 못한 자료가 있습니다: <b className="text-[var(--admin-text-strong)]">{flow.failed.join(" · ")}</b>. 그 자료에서 나오는 거래는 빠져 있습니다. 잠시 뒤 새로 고쳐 보세요.</p>}
      <OpsFlowStrip counts={countsOf(flow)} current={focus} />
      {focus && <p className="text-sm"><Link href={opsHref()} className="font-bold text-[var(--admin-primary)]"><i className="ri-arrow-left-line" /> 전체 흐름 보기</Link></p>}
      <div className={focus ? "flex flex-col gap-4" : "grid gap-4 xl:grid-cols-2"}>
        {shown.map((stage) => {
          const data = of(stage), items = data?.items ?? [], list = focus ? items : items.slice(0, TOP);
          return (
            <section key={stage} id={stage} className="admin-card scroll-mt-20">
              <div className="admin-card__head flex-wrap gap-2">
                <div className="min-w-0">
                  <h2 className="flex items-center gap-2"><span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--admin-primary)] text-xs font-extrabold text-white">{OPS_STAGES.indexOf(stage) + 1}</span><i className={`${OPS_ICON[stage]} text-[var(--admin-primary)]`} aria-hidden />{OPS_LABEL[stage]}{data && <span className="admin-chip admin-chip--gray">{data.count}건</span>}{!!data?.now && <span className="admin-chip admin-chip--warning">지금 챙길 일 {data.now}</span>}</h2>
                  <p className="admin-card__desc mt-1">{OPS_DESC[stage]}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">{OPS_LINKS[stage].map((l) => <Link key={l.href} href={l.href} className="admin-btn admin-btn--light admin-btn--xs"><i className={l.icon} /> {l.label}</Link>)}</div>
              </div>
              <div className="admin-card__body">
                {stage === "product" ? <ProductBody p={flow.product} /> : items.length ? (
                  <>
                    <ul className="divide-y divide-[var(--admin-border)] rounded-xl border border-[var(--admin-border)]">{list.map((i) => <Row key={i.key} item={i} />)}</ul>
                    {!focus && items.length > list.length && <p className="mt-2"><Link href={opsHref(stage)} className="admin-btn admin-btn--light admin-btn--xs">{items.length}건 모두 보기 <i className="ri-arrow-right-s-line" /></Link></p>}
                  </>
                ) : <p className="text-sm text-[var(--admin-text-muted)]"><i className="ri-checkbox-circle-line" /> 이 단계에 있는 거래가 없습니다.</p>}
              </div>
            </section>
          );
        })}
      </div>
      {(flow.staleInquiries > 0 || flow.staleBookings > 0) && (
        <p className="rounded-xl border border-[var(--admin-border)] px-4 py-3 text-sm text-[var(--admin-text-muted)]">
          <i className="ri-archive-line mr-1" aria-hidden />위 단계에 넣지 않은 거래가 있습니다 —
          {flow.staleInquiries > 0 && <> 출발일이 지났거나 오래 멈춘 문의 <b className="text-[var(--admin-text-strong)]">{flow.staleInquiries.toLocaleString()}건</b>(<Link href="/mng/agent" className="font-bold text-[var(--admin-primary)] underline">업무 에이전트에서 정리</Link>)</>}
          {flow.staleInquiries > 0 && flow.staleBookings > 0 && " ·"}
          {flow.staleBookings > 0 && <> 출발일이 지난 결제대기 예약 <b className="text-[var(--admin-text-strong)]">{flow.staleBookings.toLocaleString()}건</b>(<Link href={pendingHref(today)} className="font-bold text-[var(--admin-primary)] underline">예약 현황에서 확인</Link>)</>}.
        </p>
      )}
    </>
  );
}
