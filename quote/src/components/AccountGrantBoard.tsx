"use client";
import { useMemo, useState } from "react";
import type { Permission } from "@/lib/auth/roles";

/**
 * 설정 › 계정 권한: 계정(줄) × 기능(칸) 표에서 담당자 계정마다 기능을 열고 닫는다.
 * 화면은 고르고 보내기만 한다 — 누가 바꿀 수 있는지 · 어느 계정에 열 수 있는지는 서버(`saveAccountPerms`)가 본다.
 * 저장한 뒤에도 다른 줄에서 고치던 것이 남도록 화면을 다시 읽지 않고, 받은 응답으로 이 화면의 값만 맞춘다.
 */
export interface GrantRow { id: string; name: string; role: "staff" | "admin"; applies: boolean; perms: Permission[]; updatedWhen?: string; updatedBy?: string; gone?: boolean }
export interface GrantPerm { key: Permission; label: string; group: string; desc: string }
export interface GrantLogRow { id: string; when: string; by: string; account: string; added: string[]; removed: string[] }

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));
const ADMIN_NOTE = <><i className="ri-shield-check-line text-[var(--admin-primary)]" /> 관리자 계정은 모든 기능이 열려 있습니다. 관리자를 바꾸는 일은 시스템 운영 담당자에게 요청합니다.</>;
const EMPTY_NOTE = "로그인 허용 계정이 정해져 있지 않습니다. 계정을 만든 뒤에 기능을 열어 줄 수 있습니다.";

export default function AccountGrantBoard({ rows, perms, logs, me }: { rows: GrantRow[]; perms: GrantPerm[]; logs: GrantLogRow[]; me: string }) {
  const [base, setBase] = useState<Record<string, Permission[]>>(() => Object.fromEntries(rows.map((r) => [r.id, r.perms])));
  const [draft, setDraft] = useState<Record<string, Permission[]>>({});
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [logList, setLogList] = useState(logs);
  const labelOf = useMemo(() => Object.fromEntries(perms.map((p) => [p.key, p.label])) as Record<string, string>, [perms]);
  /** 묶음(회계 · 정산 …)별 칸 수 — 머리줄을 두 줄로 그린다 */
  const groups = useMemo(() => perms.reduce<{ name: string; n: number }[]>((a, p) => { const last = a[a.length - 1]; if (last?.name === p.group) last.n++; else a.push({ name: p.group, n: 1 }); return a; }, []), [perms]);
  const live = rows.filter((r) => !r.gone), staff = live.filter((r) => r.role === "staff"), left = rows.filter((r) => (r.gone || r.role === "admin") && (base[r.id]?.length ?? 0) > 0);
  const now = (r: GrantRow) => draft[r.id] ?? base[r.id] ?? [];
  const dirty = (r: GrantRow) => !!draft[r.id] && !same(draft[r.id], base[r.id] ?? []);
  const opened = staff.filter((r) => (base[r.id]?.length ?? 0) > 0).length;

  const toggle = (r: GrantRow, p: Permission) => {
    const cur = now(r), next = cur.includes(p) ? cur.filter((x) => x !== p) : perms.map((x) => x.key).filter((k) => k === p || cur.includes(k));
    setDraft((d) => ({ ...d, [r.id]: next }));
    setNote(null);
  };
  const reset = (r: GrantRow) => setDraft((d) => { const n = { ...d }; delete n[r.id]; return n; });

  async function save(r: GrantRow, list: Permission[]) {
    setBusy(r.id); setNote(null);
    const before = base[r.id] ?? [];
    const res = await fetch("/api/accounts/grants", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, perms: list }) }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { perms?: Permission[]; error?: string } | null;
    setBusy("");
    if (!res?.ok || !j?.perms) { setNote({ id: r.id, ok: false, text: j?.error ?? "저장하지 못했습니다. 잠시 뒤 다시 눌러 주세요." }); return; }
    const after = j.perms;
    setBase((b) => ({ ...b, [r.id]: after }));
    reset(r);
    const added = after.filter((p) => !before.includes(p)), removed = before.filter((p) => !after.includes(p));
    if (added.length || removed.length) setLogList((l) => [{ id: `now-${Date.now()}`, when: "방금", by: me, account: r.name, added: added.map((p) => labelOf[p] ?? p), removed: removed.map((p) => labelOf[p] ?? p) }, ...l]);
    setNote({ id: r.id, ok: true, text: after.length ? `${r.name} 계정에 ${after.length}개 기능이 열려 있습니다. 몇 초 안에 적용됩니다(다시 로그인하지 않아도 됩니다).` : `${r.name} 계정에 열어 준 기능을 모두 닫았습니다.` });
  }

  /** 묶음이 바뀌는 칸의 왼쪽에 선을 긋는다 */
  const edge = (i: number) => (i === 0 || perms[i - 1].group !== perms[i].group ? "border-l border-[var(--admin-border)]" : "");
  const locked = (r: GrantRow) => r.role === "admin" || !r.applies;
  /** 저장된 값과 다르게 골라 둔 칸인가 */
  const changedAt = (r: GrantRow, p: Permission) => now(r).includes(p) !== (base[r.id] ?? []).includes(p);
  const who = (r: GrantRow) => (
    <>
      <div className="flex items-center gap-1.5 whitespace-nowrap font-bold text-[var(--admin-text-strong)]">{r.name}<span className={`admin-chip ${r.role === "admin" ? "admin-chip--strong" : "admin-chip--gray"}`}>{r.role === "admin" ? "관리자" : "담당자"}</span></div>
      {r.name !== r.id && <div className="text-xs text-[var(--admin-text-soft)]">{r.id}</div>}
    </>
  );
  const box = (r: GrantRow, p: GrantPerm) => {
    const on = now(r).includes(p.key);
    return <input type="checkbox" className="h-4 w-4" checked={on} disabled={locked(r) || busy === r.id} onChange={() => toggle(r, p.key)} aria-label={`${r.name} 계정에 ${p.label} ${on ? "열림" : "닫힘"}`} />;
  };
  const noteLine = (cls: string) => note && <p role="status" className={`text-sm ${cls} ${note.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}`}><i className={note.ok ? "ri-checkbox-circle-line" : "ri-error-warning-line"} /> {note.text}</p>;
  /** 줄 끝: 고친 것이 있으면 되돌리기 · 저장, 없으면 열린 기능 수 */
  const tail = (r: GrantRow) => {
    if (r.role === "admin") return null;
    if (!r.applies) return <span className="text-xs text-[var(--admin-warning)]" title="공용 비밀번호를 여럿이 쓰면 남의 아이디로도 로그인할 수 있어, 그 계정에 연 기능은 비밀번호를 아는 모두에게 열린 셈이 됩니다."><i className="ri-lock-line" /> 개별 비밀번호가 있어야 엽니다</span>;
    const cur = now(r);
    return dirty(r)
      ? <span className="inline-flex gap-1.5"><button type="button" className="admin-btn admin-btn--light admin-btn--xs" disabled={busy === r.id} onClick={() => reset(r)}>되돌리기</button><button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy === r.id} onClick={() => save(r, cur)}>{busy === r.id ? "저장 중…" : "저장"}</button></span>
      : <span className="text-xs text-[var(--admin-text-soft)]" title={r.updatedWhen ? `마지막으로 바꾼 때 ${r.updatedWhen}${r.updatedBy ? ` · ${r.updatedBy}` : ""}` : undefined}>{cur.length ? `${cur.length}개 열림` : "열린 기능 없음"}</span>;
  };

  return (
    <>
      <section className="admin-card">
        <div className="admin-card__head">
          <div>
            <h2><i className="ri-key-2-line mr-2 text-[var(--admin-primary)]" />계정별 열린 기능</h2>
            <p className="admin-card__desc mt-1">칸을 눌러 열고 닫은 뒤 그 계정의 <b>저장</b>을 누릅니다. 담당자 {staff.length}개 계정 가운데 <b>{opened}개</b>에 기능이 열려 있습니다.</p>
          </div>
        </div>
        {/* 넓은 화면: 계정(줄) × 기능(칸) 표. 좁으면 옆으로 밀리므로 계정 칸과 저장 칸을 양쪽에 붙여 둔다 */}
        <div className="admin-card__body admin-card__body--flush hidden overflow-x-auto xl:block">
          <table className="admin-table min-w-[1096px] table-fixed">
            <thead>
              <tr>
                <th rowSpan={2} className="sticky left-0 z-10 w-[160px] !text-left">계정</th>
                {groups.map((g) => <th key={g.name} colSpan={g.n} className="border-l border-[var(--admin-border)] !text-center">{g.name}</th>)}
                <th rowSpan={2} className="sticky right-0 z-10 w-[136px] border-l border-[var(--admin-border)]" aria-label="저장" />
              </tr>
              <tr>
                {perms.map((p, i) => <th key={p.key} title={p.desc} className={`!h-auto break-keep !whitespace-normal !px-1.5 !py-2 !text-center !font-semibold leading-tight ${edge(i)}`}>{p.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {live.map((r) => (
                <tr key={r.id}>
                  <td className="sticky left-0 z-[1] bg-white">{who(r)}</td>
                  {r.role === "admin"
                    ? <td colSpan={perms.length} className="border-l border-[var(--admin-border)] text-sm text-[var(--admin-text-muted)]">{ADMIN_NOTE}</td>
                    : perms.map((p, i) => (
                      <td key={p.key} className={`!p-0 text-center ${edge(i)} ${changedAt(r, p.key) ? "bg-[var(--admin-primary-soft)]" : ""}`}>
                        <label className={`flex h-11 items-center justify-center ${locked(r) ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`} title={`${p.label} — ${p.desc}`}>{box(r, p)}</label>
                      </td>
                    ))}
                  <td className="sticky right-0 z-[1] whitespace-nowrap border-l border-[var(--admin-border)] bg-white text-right">{tail(r)}</td>
                </tr>
              ))}
              {!live.length && <tr><td colSpan={perms.length + 2} className="py-10 text-center text-[var(--admin-text-muted)]">{EMPTY_NOTE}</td></tr>}
            </tbody>
          </table>
        </div>
        {/* 좁은 화면(휴대폰 · 작은 노트북): 계정마다 한 장씩, 기능을 묶음별로 세로로 */}
        <div className="xl:hidden">
          {live.map((r) => (
            <div key={r.id} className="border-t border-[var(--admin-border)] px-3.5 py-3">
              {who(r)}
              {r.role === "admin"
                ? <p className="mt-2 text-sm text-[var(--admin-text-muted)]">{ADMIN_NOTE}</p>
                : <>
                  {groups.map((g) => (
                    <fieldset key={g.name} className="mt-3">
                      <legend className="text-xs font-bold text-[var(--admin-text-soft)]">{g.name}</legend>
                      {perms.filter((p) => p.group === g.name).map((p) => (
                        <label key={p.key} className={`mt-1 flex items-start gap-2.5 rounded-lg px-2 py-2 ${changedAt(r, p.key) ? "bg-[var(--admin-primary-soft)]" : ""} ${locked(r) ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}>
                          <span className="mt-0.5 shrink-0">{box(r, p)}</span>
                          <span className="min-w-0"><span className="block text-sm font-bold text-[var(--admin-text-strong)]">{p.label}</span><span className="block text-xs leading-relaxed text-[var(--admin-text-muted)]">{p.desc}</span></span>
                        </label>
                      ))}
                    </fieldset>
                  ))}
                  <div className="mt-3 flex justify-end">{tail(r)}</div>
                  {note?.id === r.id && noteLine("mt-2 rounded-lg bg-[var(--admin-surface-muted)] px-2.5 py-2")}
                </>}
            </div>
          ))}
          {!live.length && <p className="border-t border-[var(--admin-border)] px-3.5 py-10 text-center text-sm text-[var(--admin-text-muted)]">{EMPTY_NOTE}</p>}
        </div>
        {/* 좁은 화면에서는 그 계정의 카드 안에 보여 주므로(위) 여기서는 숨긴다 — 카드가 없는 기록(아래 ‘쓰이지 않는 기록’)의 결과는 어느 폭에서나 여기에 보인다 */}
        {note && noteLine(`border-t border-[var(--admin-border)] px-3.5 py-2.5 ${staff.some((r) => r.id === note.id) ? "hidden xl:block" : ""}`)}
        <p className="border-t border-[var(--admin-border)] bg-[var(--admin-surface-muted)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--admin-text-muted)]">
          <i className="ri-information-line" /> 여기서 여는 것은 관리자만 하던 일입니다. 표에 없는 일(문의 · 예약 · 견적 · 정산 등록 등)은 로그인한 계정이면 누구나 합니다. 기능을 연 계정이 한 일은 그 계정 이름으로 이력에 남고, 이 화면에서 기능을 열고 닫는 일은 관리자만 합니다.
        </p>
      </section>

      {left.length > 0 && (
        <section className="admin-card">
          <div className="admin-card__head"><div><h2><i className="ri-eraser-line mr-2 text-[var(--admin-warning)]" />지금은 쓰이지 않는 기록</h2><p className="admin-card__desc mt-1">관리자가 됐거나 지워진 계정에 예전에 열어 둔 기능입니다. 그 계정이 담당자로 돌아오거나 같은 아이디로 다시 만들어지면 되살아나므로, 필요 없으면 지웁니다.</p></div></div>
          <ul className="admin-card__body space-y-2 text-sm">
            {left.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2">
                <b className="text-[var(--admin-text-strong)]">{r.name}</b><span className="admin-chip admin-chip--gray">{r.gone ? "없는 계정" : "관리자"}</span>
                <span className="text-[var(--admin-text-muted)]">{(base[r.id] ?? []).map((p) => labelOf[p] ?? p).join(" · ")}</span>
                <button type="button" className="admin-btn admin-btn--light admin-btn--xs ml-auto" disabled={busy === r.id} onClick={() => save(r, [])}>{busy === r.id ? "지우는 중…" : "기록 지우기"}</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="admin-card">
        <div className="admin-card__head"><div><h2><i className="ri-list-check-2 mr-2 text-[var(--admin-primary)]" />열어 줄 수 있는 기능</h2><p className="admin-card__desc mt-1">칸 하나가 아래의 한 가지 일입니다.</p></div></div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th className="w-[90px]">묶음</th><th className="w-[200px]">기능</th><th>열면 할 수 있는 일</th></tr></thead>
            <tbody>{perms.map((p) => <tr key={p.key}><td><span className="admin-chip admin-chip--gray">{p.group}</span></td><td className="font-bold text-[var(--admin-text-strong)]">{p.label}</td><td className="leading-relaxed">{p.desc}</td></tr>)}</tbody>
          </table>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-card__head"><div><h2><i className="ri-history-line mr-2 text-[var(--admin-primary)]" />바꾼 기록</h2><p className="admin-card__desc mt-1">누가 언제 어느 계정에 무엇을 열고 닫았는지 최근 {Math.max(30, logList.length)}건까지 보여 줍니다.</p></div></div>
        <div className="admin-card__body admin-card__body--flush overflow-x-auto">
          <table className="admin-table">
            <thead><tr><th className="w-[150px]">일시(한국시간)</th><th className="w-[140px]">바꾼 사람</th><th className="w-[140px]">계정</th><th>내용</th></tr></thead>
            <tbody>
              {logList.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap tabular-nums text-[var(--admin-text-muted)]">{l.when}</td>
                  <td>{l.by}</td>
                  <td className="font-bold text-[var(--admin-text-strong)]">{l.account}</td>
                  <td className="leading-relaxed">
                    {l.added.length > 0 && <span className="mr-3"><span className="admin-chip admin-chip--success mr-1.5">열림</span>{l.added.join(" · ")}</span>}
                    {l.removed.length > 0 && <span><span className="admin-chip admin-chip--gray mr-1.5">닫힘</span>{l.removed.join(" · ")}</span>}
                  </td>
                </tr>
              ))}
              {!logList.length && <tr><td colSpan={4} className="py-8 text-center text-[var(--admin-text-muted)]">아직 바꾼 기록이 없습니다.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
