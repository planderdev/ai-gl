"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LINK_VIA_LABEL, type AdminLinks, type AdminLinkRow } from "@/lib/members/link-labels";

/**
 * 회원 한 명의 화면 아래에 놓는 칸: 이 회원이 마이페이지에 담은 예약 · 문의를 보고, 담당자가 예약번호로 예약을 담아 주거나 목록에서 뺀다.
 * 담아 주면 그 회원이 마이페이지에서 예약 내용(예약자 이름 · 일정 · 금액 · 동행자)을 보게 되므로, 본인임을 확인한 뒤에 담는다.
 */
export default function MemberLinksPanel({ memberId, links }: { memberId: string; links: AdminLinks }) {
  const router = useRouter();
  const [no, setNo] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function call(key: string, body: Record<string, unknown>, done: (j: { result?: string }) => string) {
    setBusy(key); setMsg(null);
    const res = await fetch(`/api/members/${encodeURIComponent(memberId)}/links`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    setBusy("");
    if (!res?.ok) { setMsg({ ok: false, text: j.error === "validation_error" ? "예약번호를 적어 주세요" : j.error || "처리하지 못했습니다" }); return; }
    setMsg({ ok: true, text: done(j) });
    router.refresh();
  }
  const add = () => { if (no.trim()) void call("add", { action: "add", no }, (j) => { setNo(""); return j.result === "exists" ? "이미 담겨 있는 예약입니다" : "예약을 담았습니다"; }); };
  const remove = (kind: "bookings" | "inquiries", row: AdminLinkRow) => {
    if (!window.confirm(`${kind === "bookings" ? "예약" : "문의"} ${row.id} 을(를) 이 회원의 내역에서 뺍니다. ${kind === "bookings" ? "예약" : "문의"} 기록은 그대로 남습니다. 뺄까요?`)) return;
    void call(`rm:${row.id}`, { action: "remove", kind, ref: row.id }, () => "내역에서 뺐습니다");
  };
  const table = (kind: "bookings" | "inquiries", rows: AdminLinkRow[], href: (id: string) => string) => rows.length === 0
    ? <p className="text-[var(--admin-text-muted)]">담긴 {kind === "bookings" ? "예약" : "문의"}이 없습니다.</p>
    : (
      <div className="overflow-x-auto">
        <table className="admin-table w-full text-sm">
          <thead><tr><th>{kind === "bookings" ? "예약번호" : "문의"}</th><th>{kind === "bookings" ? "상품" : "상품 · 지역"}</th><th>{kind === "bookings" ? "출발일" : "희망 출발"}</th><th>상태</th><th>담긴 경로</th><th>담긴 때</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.missing ? <span className="text-[var(--admin-text-muted)]">{r.id} (지워진 기록)</span> : <Link href={href(r.id)} className="font-semibold text-[var(--admin-primary)] hover:underline">{r.id}</Link>}</td>
                <td>{r.title || "-"}</td><td className="num">{r.when || "-"}</td><td>{r.status || "-"}</td>
                <td>{LINK_VIA_LABEL[r.via] ?? r.via}</td><td className="num">{r.at.slice(0, 16)}</td>
                <td className="text-right"><button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={!!busy} onClick={() => remove(kind, r)}>{busy === `rm:${r.id}` ? "빼는 중…" : "내역에서 빼기"}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <section className="admin-card" aria-label="마이페이지에 담긴 예약 · 문의">
      <div className="admin-card__head">
        <div>
          <h2><i className="ri-bookmark-line" /> 마이페이지에 담긴 예약 · 문의</h2>
          <p className="admin-card__desc">이 회원이 마이페이지에서 보는 내역입니다. 로그인한 채 접수한 예약 · 문의와 회원이 예약번호로 가져온 예약이 담깁니다. 휴대폰 번호가 같다고 저절로 이어지지 않습니다.</p>
        </div>
      </div>
      <div className="admin-card__body space-y-4 text-sm">
        <div className="space-y-2"><h3 className="font-bold text-[var(--admin-text-strong)]">예약 {links.bookings.length}건</h3>{table("bookings", links.bookings, (id) => `/mng/cms/bookings/${encodeURIComponent(id)}`)}</div>
        <div className="space-y-2"><h3 className="font-bold text-[var(--admin-text-strong)]">문의 {links.inquiries.length}건</h3>{table("inquiries", links.inquiries, (id) => `/mng/inquiries/${encodeURIComponent(id)}`)}</div>
        <div className="space-y-2 border-t border-[var(--admin-border)] pt-4">
          <h3 className="font-bold text-[var(--admin-text-strong)]">예약 담아 주기</h3>
          <p className="text-[var(--admin-text-muted)]">전화 · 상담으로 진행해 담당자가 만든 예약은 저절로 담기지 않습니다. 예약번호를 적어 담으면 <b>그 순간부터 이 회원이 예약 내용(예약자 이름 · 일정 · 금액 · 동행자)을 봅니다</b> — 예약자 본인(또는 일행)인지 확인한 뒤에 담아 주세요.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className="w-56" value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="예약번호 (SGL…)" aria-label="예약번호" maxLength={30} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
            <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={!!busy || !no.trim()} onClick={add}>{busy === "add" ? "담는 중…" : "이 회원의 내역에 담기"}</button>
            {msg && <span className={msg.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"} role="status">{msg.text}</span>}
          </div>
        </div>
      </div>
    </section>
  );
}
