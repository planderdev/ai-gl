"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** 보관 현황의 ‘모두 지우기’: 문의 한 건의 여권번호 · 만료일 · 사본을 모두 지운다(서버가 지우고 그 문의의 이력에 남긴다) */
export default function PassportPurgeButton({ inquiryId, people }: { inquiryId: string; people: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function purge() {
    if (!window.confirm(`${people}명의 여권번호 · 만료일 · 사본을 모두 지웁니다. 되돌릴 수 없습니다. 지울까요?`)) return;
    setBusy(true); setErr("");
    const res = await fetch(`/api/inquiries/${encodeURIComponent(inquiryId)}/passports`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "clear" }) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy(false);
    if (!res?.ok) { setErr(j.error || "지우지 못했습니다"); return; }
    router.refresh();
  }
  return <>{err && <span className="mr-2 text-xs text-[var(--admin-danger)]" role="status">{err}</span>}<button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={purge}><i className="ri-delete-bin-line" /> {busy ? "지우는 중…" : "모두 지우기"}</button></>;
}
