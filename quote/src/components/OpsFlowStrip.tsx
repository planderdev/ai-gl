import Link from "next/link";
import { OPS_ICON, OPS_LABEL, OPS_STAGES, opsHref, type OpsCounts, type OpsStage } from "@/lib/ops/flow";

/**
 * 운영 흐름 띠: 상품 등록 → 예약 문의 → 견적서 발송 → 결제 확인 → 수배 → 확정서 · 일정표 → 정산서.
 * 단계마다 그 단계에 있는 거래 수와 지금 챙길 일 수를 보여 주고, 누르면 운영 흐름 화면의 그 단계가 열린다.
 * 건수만 받는다(이름 없음) — 첫 화면과 운영 흐름 화면이 함께 쓴다. 훅이 없어 서버 · 클라이언트 어디서나 그린다.
 */
export default function OpsFlowStrip({ counts, current }: { counts: OpsCounts; current?: OpsStage | null }) {
  const cell = (stage: OpsStage) => {
    if (stage === "product") return counts.product ? { n: counts.product.selling, unit: "장", sub: counts.product.ending ? `곧 끝남 ${counts.product.ending}` : `전체 ${counts.product.sheets}장`, warn: counts.product.ending > 0 } : null;
    const s = counts.stages.find((x) => x.stage === stage);
    return s ? { n: s.count, unit: "건", sub: s.now ? `지금 챙길 일 ${s.now}` : s.count ? "챙길 일 없음" : "없음", warn: s.now > 0 } : null;
  };
  return (
    <nav aria-label="운영 흐름 단계" className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
      {OPS_STAGES.map((stage, i) => {
        const c = cell(stage), on = current === stage;
        return (
          <Link key={stage} href={opsHref(stage)} aria-current={on ? "step" : undefined} className={`relative flex min-w-0 flex-col gap-1 rounded-2xl border px-3 py-2.5 transition hover:-translate-y-0.5 ${on ? "border-[var(--admin-primary)] bg-[var(--admin-primary-soft)]" : "border-[var(--admin-border)] bg-[var(--admin-surface)]"}`}>
            <span className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--admin-text-muted)]">
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--admin-primary)] text-[11px] font-extrabold text-white">{i + 1}</span>
              <i className={`${OPS_ICON[stage]} text-[var(--admin-primary)]`} aria-hidden />
              <span className="truncate text-[var(--admin-text-strong)]">{OPS_LABEL[stage]}</span>
            </span>
            {c ? (
              <>
                <span className="whitespace-nowrap"><b className="text-2xl font-extrabold tabular-nums tracking-tight text-[var(--admin-text-strong)]">{c.n.toLocaleString()}</b><span className="ml-0.5 text-xs font-bold text-[var(--admin-text-muted)]">{c.unit}</span></span>
                <span className={`truncate text-xs font-bold ${c.warn ? "text-[var(--admin-warning)]" : "text-[var(--admin-text-soft)]"}`}>{c.warn && <i className="ri-error-warning-line mr-0.5" aria-hidden />}{c.sub}</span>
              </>
            ) : <span className="py-2 text-xs text-[var(--admin-text-soft)]">읽지 못했습니다</span>}
            {i < OPS_STAGES.length - 1 && <i className="ri-arrow-right-s-line absolute -right-[13px] top-1/2 z-10 hidden -translate-y-1/2 text-lg text-[var(--admin-text-soft)] xl:block" aria-hidden />}
          </Link>
        );
      })}
    </nav>
  );
}
