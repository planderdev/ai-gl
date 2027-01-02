"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * 여행상품 목록의 ‘고객 사이트’ 스위치(2027-01-02 사용자 지시). 켜짐 = 고객 사이트에 노출, 꺼짐 = 이 여행상품만 내림.
 * 상품군이 숨김이거나 상품군이 없으면(blocked) 스위치 값과 상관없이 보이지 않는다 — 그 이유를 옆에 적는다.
 */
export default function ProductPublicSwitch({ id, name, hidden, blocked }: { id: string; name: string; hidden: boolean; blocked: string }) {
  const router = useRouter();
  const [on, setOn] = useState(!hidden);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const toggle = async () => {
    const next = !on;
    setBusy(true); setErr(""); setOn(next);
    try {
      const r = await fetch(`/api/products/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ publicHidden: !next }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "저장하지 못했습니다");
      router.refresh();
    } catch (e) { setOn(!next); setErr(e instanceof Error ? e.message : "저장하지 못했습니다"); }
    finally { setBusy(false); }
  };
  const shown = on && !blocked;
  return (
    <span className="inline-flex flex-col gap-0.5">
      <span className="inline-flex items-center gap-2">
        <button type="button" role="switch" aria-checked={on} aria-label={`${name} 고객 사이트 노출`} disabled={busy} onClick={toggle}
          title={blocked || (on ? "고객 사이트에 노출 중 — 누르면 이 여행상품만 내립니다" : "고객 사이트에서 내림 — 누르면 노출합니다")}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${on ? (blocked ? "bg-[var(--admin-text-soft)]" : "bg-[var(--admin-primary)]") : "bg-neutral-300"} ${busy ? "opacity-60" : ""}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
        </button>
        <span className={`text-xs font-semibold ${shown ? "text-[var(--admin-primary)]" : "text-[var(--admin-text-soft)]"}`}>{shown ? "노출" : on ? "상품군 숨김" : "미노출"}</span>
      </span>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
