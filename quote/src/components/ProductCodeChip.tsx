import type { ProductCode } from "@/lib/products/codes";
import { CODE_MAX } from "@/lib/products/codes";

/**
 * 상품 코드를 자리(지역 · 항공 · 호텔 · 골프장 · 이동)별 칸으로 보여 준다. 칸에 올리면 그 자리가 어느 기초데이터에서 왔는지 나온다.
 * 코드가 아직 없는 자리는 `?` 로, 구성에 없는 자리(설정의 표기로 채움)는 옅게 보인다.
 */
const TONE = {
  ok: "bg-white text-[var(--admin-text-strong)]",
  none: "bg-[var(--admin-surface-muted)] text-[var(--admin-text-soft)]",
  missing: "bg-[var(--admin-warning-soft)] text-[var(--admin-warning)]",
} as const;
export default function ProductCodeChip({ code, compact = false }: { code: ProductCode; compact?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 align-middle">
      <span className={`inline-flex divide-x divide-[var(--admin-border)] overflow-hidden rounded-lg border border-[var(--admin-border)] font-mono font-bold tracking-wide ${compact ? "text-[11px]" : "text-[13px]"}`} aria-label={`상품 코드 ${code.code}${code.complete ? "" : " (미완성)"}`}>
        {code.parts.map((p) => (
          <span key={p.slot} className={`${compact ? "px-1.5 py-0.5" : "px-2 py-1"} ${TONE[p.state]}`} title={`${p.label} — ${p.from}${p.state === "missing" ? " · 코드 없음" : ""}${p.note ? ` · ${p.note}` : ""}`}>{p.text}</span>
        ))}
      </span>
      {!code.complete && <span className="admin-chip admin-chip--warning" title={`코드가 아직 없는 기초데이터: ${code.missing.join(", ")}`}>미완성</span>}
      {code.complete && code.over && <span className="admin-chip admin-chip--gray" title={`기준 길이(${CODE_MAX}자)를 넘습니다 — 호텔을 세 곳 이상 나눠 묵거나 골프장이 세 곳 이상인 구성입니다`}>{code.code.length}자</span>}
    </span>
  );
}
