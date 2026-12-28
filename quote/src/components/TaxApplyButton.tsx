"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { TaxApplyItem, TaxApplyResult } from "@/lib/surcharges/labels";

/**
 * 유류할증료 기준 금액을 여행상품의 그 달 유택에 반영하는 버튼(한 줄 · 여러 줄 공용).
 * 누르면 무엇이 어떻게 바뀌는지 먼저 묻고, 서버가 금액을 다시 계산해 바뀐 줄 · 건너뛴 줄을 돌려준다.
 */
/** min: 반영할 줄이 이 수보다 적으면 버튼을 감춘다(결과 문구는 남긴다) — ‘모두 반영’은 2줄부터 보인다 */
export default function TaxApplyButton({ items, confirmText, label, primary, min = 1 }: { items: TaxApplyItem[]; confirmText: string; label: string; primary?: boolean; min?: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function run() {
    if (!confirm(`${confirmText}\n\n여행상품의 그룹 원가와 판매가가 함께 바뀝니다. 되돌리려면 여행상품 설정의 월별 유택에서 직접 고쳐야 합니다. 계속할까요?`)) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/surcharges/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) }).catch(() => null);
    const j = (res ? await res.json().catch(() => null) : null) as (TaxApplyResult & { error?: string }) | null;
    setBusy(false);
    if (!res?.ok || !j?.applied) { setNote(`실패: ${j?.error ?? "서버에 닿지 못했습니다"}`); return; }
    const why = [...new Set(j.skipped.map((x) => x.reason))].join(" / ");
    setNote(`${j.applied.length}건 반영${j.skipped.length ? ` · ${j.skipped.length}건 건너뜀(${why})` : ""}`);
    router.refresh();
  }
  return (
    <span className="inline-flex items-center justify-end gap-2">
      {note && <span role="status" className="max-w-64 whitespace-normal text-left text-xs text-[var(--admin-text-muted)]">{note}</span>}
      {items.length >= min && <button type="button" className={`admin-btn admin-btn--xs ${primary ? "admin-btn--primary" : "admin-btn--light"}`} disabled={busy} onClick={run}><i className="ri-arrow-right-up-line" /> {busy ? "반영하는 중…" : label}</button>}
    </span>
  );
}
