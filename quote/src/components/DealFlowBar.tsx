import Link from "next/link";
import { DEAL_STEP_CHIP, type DealStep } from "@/lib/ops/flow";

/**
 * 거래 한 건의 진행 띠(예약 한 건 · 정산 상세 화면 맨 위): 문의 · 견적서 → 결제 → 수배 → 확정서 → 일정표 → 정산서.
 * 걸음마다 지금 상태를 보여 주고, 누르면 그 일을 하는 화면(문의 진행의 그 탭 · 문서 · 정산)이 열린다. 계산은 `ops/flow.ts` 의 `dealSteps` 가 한다.
 * 문의 진행 · 문의 문서로 가는 걸음은 미리 읽지 않는다(`noPrefetch` — 수배서의 여권 열람 기록과 얽히지 않게).
 */
export default function DealFlowBar({ steps, here }: { steps: DealStep[]; here?: string }) {
  return (
    <nav aria-label="이 거래의 진행" className="admin-card">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 px-4 py-3">
        <li className="mr-1 text-xs font-bold text-[var(--admin-text-muted)]">이 거래의 진행</li>
        {steps.map((s, i) => {
          const on = s.key === here;
          const body = (
            <>
              <span className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--admin-text-strong)]"><i className={`${s.icon} text-[var(--admin-primary)]`} aria-hidden />{s.label}</span>
              <span className={`${DEAL_STEP_CHIP[s.state]} ${s.state === "na" ? "opacity-60" : ""} !min-h-5 !px-1.5 !text-[11px]`}>{s.state === "done" && <i className="ri-check-line" aria-hidden />}{s.text}</span>
            </>
          );
          const cls = `flex min-w-[92px] flex-col items-start gap-1 rounded-xl border px-2.5 py-2 ${on ? "border-[var(--admin-primary)] bg-[var(--admin-primary-soft)]" : "border-[var(--admin-border)]"}`;
          return (
            <li key={s.key} className="flex items-center gap-1">
              {s.href ? <Link href={s.href} prefetch={s.noPrefetch ? false : undefined} aria-current={on ? "step" : undefined} className={`${cls} hover:bg-[var(--admin-surface-muted)]`}>{body}</Link> : <span className={cls}>{body}</span>}
              {i < steps.length - 1 && <i className="ri-arrow-right-s-line text-[var(--admin-text-soft)]" aria-hidden />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
