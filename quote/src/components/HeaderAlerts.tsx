"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ALERTS, ALERTS_CHANGED, type AlertItem, type AlertKey } from "@/lib/alerts/labels";

/**
 * 머리줄 알림: 새 문의 · VIP 신청 · 예약 대기 · 결재. 숫자를 누르면 그 건만 걸러진 화면으로 간다.
 * 화면을 막지 않도록 뜬 뒤에 건수를 받아 오고, 창을 보고 있을 때만 3분마다(화면을 옮기거나 창으로 돌아오면 1분이 지났을 때) 다시 받는다.
 */
const EVERY_MS = 180_000, STALE_MS = 60_000;

export default function HeaderAlerts({ canApprove }: { canApprove: boolean }) {
  const [items, setItems] = useState<Partial<Record<AlertKey, AlertItem>>>({});
  const last = useRef(0);
  const path = usePathname();
  const load = useCallback(async (force = false) => {
    if (!force && Date.now() - last.current < STALE_MS) return;
    last.current = Date.now();
    const res = await fetch("/api/alerts", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return; // 못 받으면 앞서 받은 숫자를 그대로 둔다
    const body = (await res.json().catch(() => null)) as { items?: AlertItem[] } | null;
    if (body?.items) setItems(Object.fromEntries(body.items.map((x) => [x.key, x])));
  }, []);
  // 화면을 옮길 때마다 다시 걸고, 받은 지 1분이 지났으면 새로 받는다(받는 일은 모두 콜백 안에서 한다)
  useEffect(() => {
    const run = (force: boolean) => { if (document.visibilityState === "visible") void load(force); };
    const first = setTimeout(() => run(false), 0);
    const tick = setInterval(() => run(true), EVERY_MS);
    const back = () => run(false), changed = () => run(true);
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    window.addEventListener(ALERTS_CHANGED, changed);
    return () => { clearTimeout(first); clearInterval(tick); document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); window.removeEventListener(ALERTS_CHANGED, changed); };
  }, [path, load]);
  const defs = ALERTS.filter((a) => !a.perm || canApprove);
  return (
    <nav className="admin-alerts" aria-label="처리할 일 알림">
      {defs.map((a) => {
        const it = items[a.key], n = it?.n ?? null;
        const tip = n == null ? a.what : n ? `${a.what} ${n.toLocaleString()}${a.unit}` : `${a.what} 없음`;
        return (
          <Link key={a.key} href={it?.href ?? a.href} className="admin-alert" data-on={n ? "true" : undefined} title={tip} aria-label={tip}>
            <i className={a.icon} aria-hidden />
            <span className="admin-alert__label">{a.label}</span>
            <b className="admin-alert__count" aria-hidden>{n == null ? "·" : n > 99 ? "99+" : n}</b>
          </Link>
        );
      })}
    </nav>
  );
}
