"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** 예약에서 고객 불러오기 버튼 */
export default function CustomerSyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  async function run() {
    if (!confirm("예약·정산의 예약자를 고객 목록에 넣고, 예약 수·누적 결제·최근 예약을 맞출까요?\n이미 있는 고객의 이름·등급·메모는 바꾸지 않습니다.")) return;
    setBusy(true); setNote("");
    const res = await fetch("/api/customers/sync", { method: "POST" });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setNote(res.ok ? `새 고객 ${j.created}명 · 갱신 ${j.updated}명${j.skipped ? ` · 연락처 없는 ${j.skipped}명은 건너뜀` : ""}` : `실패: ${j.error ?? res.statusText}`);
    if (res.ok) router.refresh();
  }
  return <span className="inline-flex items-center gap-2">{note && <span className="text-xs text-[var(--admin-text-muted)]">{note}</span>}<button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={run}><i className="ri-user-add-line" /> {busy ? "불러오는 중…" : "예약에서 고객 불러오기"}</button></span>;
}
