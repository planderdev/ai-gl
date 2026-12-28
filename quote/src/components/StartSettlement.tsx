"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * 예약 화면의 ‘정산 시작’: 이 예약에 붙는 정산을 만든다(`POST /api/settlements`).
 * 여행상품이 이어진 예약이면 그 출발일의 원가를 지급 항목으로 가져오고, 가져오지 못하면 항목 없이 시작한다.
 */
export interface StartSettlementBody { bookingId: string; customerName: string; departDate: string; people: number; productName: string; region: string; nights: number; saleAmount: number; paidAmount?: number; paidDate?: string }
export default function StartSettlement({ body, productId }: { body: StartSettlementBody; productId?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const post = (b: unknown) => fetch("/api/settlements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
  async function start() {
    setBusy(true); setMsg("");
    try {
      let res = await post(productId ? { ...body, productId } : body);
      // 여행상품을 찾지 못했거나 그 출발일의 원가가 없으면(409) 지급 항목 없이 시작한다
      if (!res.ok && productId && res.status === 409) res = await post(body);
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setMsg(j.error === "validation_error" ? `입력값을 확인하세요: ${j.issues?.[0]?.path?.join(".") ?? ""} ${j.issues?.[0]?.message ?? ""}` : j.error ?? "정산을 만들지 못했습니다"); return; }
      router.refresh();
    } catch { setMsg("정산을 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요."); }
    finally { setBusy(false); }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="admin-btn admin-btn--primary" disabled={busy} onClick={start}><i className="ri-calculator-line" /> {busy ? "만드는 중…" : "정산 시작"}</button>
      <span className="text-sm text-[var(--admin-text-muted)]">{productId ? "여행상품의 그 출발일 원가를 지급 항목으로 가져옵니다." : "지급 항목 없이 시작합니다. 만든 뒤 항목을 직접 넣으세요."}</span>
      {msg && <p className="w-full rounded-xl bg-[var(--admin-danger-soft)] px-3 py-2 text-sm text-[var(--admin-danger)]" role="alert">{msg}</p>}
    </div>
  );
}
