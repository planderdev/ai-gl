"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ALERTS_CHANGED } from "@/lib/alerts/labels";

/**
 * VIP 사전신청 목록에서 ‘신규’ 신청을 골라 한꺼번에 ‘안내완료’로 바꾼다. 표(서버가 그린다)를 감싸고, 고르는 칸은 `VipPickBox` · `VipPickAll` 로 표 안에 놓는다.
 * 누르면 한 번 더 묻고, 바꾼 뒤에는 이 화면을 떠나기 전까지 되돌릴 수 있다. 그 사이 상태가 바뀐 신청은 서버가 건드리지 않는다.
 */
interface Pick { ids: string[]; picked: Set<string>; busy: boolean; set: (ids: string[], on: boolean) => void }
const Ctx = createContext<Pick>({ ids: [], picked: new Set(), busy: false, set: () => {} });

export function VipPickBox({ id, name }: { id: string; name: string }) {
  const { ids, picked, busy, set } = useContext(Ctx);
  if (!ids.includes(id)) return null; // 신규가 아닌 신청은 고르지 않는다
  return <input type="checkbox" checked={picked.has(id)} disabled={busy} onChange={(e) => set([id], e.target.checked)} aria-label={`${name || "이름 없는 신청"} 고르기`} />;
}
export function VipPickAll() {
  const { ids, picked, busy, set } = useContext(Ctx);
  const all = ids.length > 0 && ids.every((id) => picked.has(id));
  return ids.length ? <input type="checkbox" checked={all} disabled={busy} onChange={() => set(ids, !all)} aria-label="이 화면의 신규 신청 모두 고르기" /> : null;
}

export default function VipBulkContact({ newIds, children }: { newIds: string[]; children: ReactNode }) {
  const router = useRouter();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string[]>([]); // 방금 바꾼 신청 — 되돌리기에 쓰고, 목록이 새로 그려지기 전에 다시 고르지 않게 뺀다
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ids = newIds.filter((id) => !done.includes(id));
  const picked = new Set(ids.filter((id) => chosen.has(id))), n = picked.size;
  const set = (xs: string[], on: boolean) => { setAsk(false); setChosen((cur) => { const next = new Set(cur); for (const x of xs) { if (on) next.add(x); else next.delete(x); } return next; }); };
  const send = async (action: "contacted" | "undo", targets: string[]) => {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch("/api/vip-applications/status", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ids: targets }) });
      const j = (await r.json().catch(() => ({}))) as { changed?: string[]; skipped?: number; failed?: number; error?: string };
      if (!r.ok || !j.changed) setMsg({ ok: false, text: j.error ?? "처리하지 못했습니다. 잠시 뒤 다시 눌러 주세요." });
      else {
        const rest = `${j.skipped ? ` ${j.skipped}명은 그 사이 상태가 바뀌어 그대로 두었습니다.` : ""}${j.failed ? ` ${j.failed}명은 저장하지 못했습니다. 다시 눌러 주세요.` : ""}`;
        setMsg({ ok: !j.failed, text: (action === "undo" ? `${j.changed.length}명을 ‘신규’로 되돌렸습니다.` : `${j.changed.length}명을 ‘안내완료’로 바꿨습니다.`) + rest });
        const changed = j.changed;
        setDone((cur) => (action === "undo" ? cur.filter((id) => !changed.includes(id)) : changed));
        setChosen(new Set());
        window.dispatchEvent(new Event(ALERTS_CHANGED));
      }
    } catch { setMsg({ ok: false, text: "서버에 닿지 못했습니다. 잠시 뒤 다시 눌러 주세요." }); }
    setBusy(false); setAsk(false); router.refresh();
    setTimeout(() => router.refresh(), 6_000); // 다른 서버가 몇 초 전 목록을 줄 수 있어 한 번 더 읽는다(저장소 캐시 5초)
  };
  return (
    <Ctx value={{ ids, picked, busy, set }}>
      {(ids.length > 0 || msg) && (
        <div className="space-y-2 border-b border-[var(--admin-border)] px-4 py-3 text-sm">
          {ids.length > 0 && !ask && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => set(ids, n < ids.length)}>{n < ids.length ? `신규 ${ids.length}명 모두 고르기` : "고른 것 모두 풀기"}</button>
              <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy || !n} onClick={() => { setMsg(null); setAsk(true); }}><i className="ri-check-double-line" aria-hidden /> {n ? `고른 ${n}명 안내완료로 바꾸기` : "안내완료로 바꾸기"}</button>
              {!n && <span className="text-[var(--admin-text-muted)]">안내한 신청자를 고르면 한꺼번에 바꿀 수 있습니다.</span>}
            </div>
          )}
          {ask && n > 0 && (
            <div role="alertdialog" aria-label="안내완료로 바꾸기 확인" className="space-y-2">
              <p><b>고른 {n}명의 상태를 ‘안내완료’로 바꿉니다.</b> 상태만 바뀌고 신청자에게 메시지가 가지는 않습니다.</p>
              <div className="flex gap-1.5">
                <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={() => send("contacted", [...picked])}>{busy ? "바꾸는 중…" : `${n}명 바꾸기`}</button>
                <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => setAsk(false)}>취소</button>
              </div>
            </div>
          )}
          {msg && (
            <p role="status" className="flex flex-wrap items-center gap-2">
              <span className={msg.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}><i className={msg.ok ? "ri-checkbox-circle-line" : "ri-error-warning-line"} aria-hidden /> {msg.text}</span>
              {done.length > 0 && <button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy} onClick={() => send("undo", done)}>되돌리기</button>}
            </p>
          )}
        </div>
      )}
      {children}
    </Ctx>
  );
}
