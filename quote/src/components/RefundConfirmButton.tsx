"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * 환불 현황 › ‘이 금액으로 확정’: 계산한 환불 예정액을 그 예약의 환불 금액 칸에 적는다.
 * 금액은 서버가 다시 계산한다. 여기서 보내는 expect 는 화면에서 본 금액이 그대로인지 견주는 데만 쓰이고, 다르면 서버가 409 로 거절한다.
 */
export default function RefundConfirmButton({ bookingId, expect, current, basis }: { bookingId: string; expect: number; current: number; basis: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const won = (v: number) => `${v.toLocaleString("ko-KR")}원`;
  async function run() {
    const before = current ? `지금 적힌 환불 금액 ${won(current)}이 이 금액으로 바뀝니다.` : "지금은 환불 금액이 적혀 있지 않습니다.";
    if (!confirm(`환불 금액을 ${won(expect)}으로 적을까요?\n근거: ${basis}\n${before}\n환불 상태와 환불일은 바뀌지 않습니다.`)) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/refunds/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingId, expect }) }).catch(() => null);
    const j = (res ? await res.json().catch(() => null) : null) as { error?: string } | null;
    setBusy(false);
    if (!res?.ok) setNote(`확정하지 못했습니다: ${j?.error ?? "서버에 닿지 못했습니다"}`);
    router.refresh(); // 거절(409)이면 그사이 바뀐 금액을 다시 읽어 보여 준다
  }
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={run}><i className="ri-check-line" /> {busy ? "적는 중…" : "이 금액으로 확정"}</button>
      {note && <span role="status" className="max-w-56 whitespace-normal text-right text-xs text-[var(--admin-danger)]">{note}</span>}
    </span>
  );
}
