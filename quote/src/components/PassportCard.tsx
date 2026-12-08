"use client";
import { useRef, useState } from "react";
import type { FlowLog, FlowTraveler } from "@/types";
import { type PassportState, PASSPORT_NO, PASSPORT_NO_MESSAGE, cleanPassportNo, expiryNote } from "@/lib/inquiries/passport-labels";

/**
 * 문의 진행 › 수배서 탭의 여권 정보 카드(내부용). 저장된 일행마다 여권번호 · 만료일 · 여권 사본을 넣고 본다.
 * 화면이 받는 것은 등록 여부 · 만료일 · 사본 여부뿐이고, 번호와 사본은 ‘보기’를 눌렀을 때만 서버에서 받는다(그때마다 이력에 남는다).
 * 넣고 보고 지우는 일은 모두 서버(`/api/inquiries/[id]/passports`)가 검사한다 — 이 화면은 미리 알리고 잠그기만 한다.
 * 고유식별정보 처리 동의를 받은 날짜를 적은 뒤에만 넣을 수 있다(2026-12-08 사용자 결정 — 서버가 막고, 여기서는 버튼을 잠근다).
 */
interface Props { inquiryId: string; travelers: FlowTraveler[]; unsaved: boolean; baseDate: string; today: string; initial: PassportState; onLogs: (logs: FlowLog[]) => void }
const xs = "admin-btn admin-btn--light admin-btn--xs";
const MAX_BYTES = 4 * 1024 * 1024, MAX_SIDE = 2200;
const day = (iso: string) => (iso ? iso.slice(0, 10) : "");

/** 큰 사진은 보내기 전에 줄인다(긴 변 2200px · JPG). 작은 파일은 그대로 보낸다 */
async function shrink(file: File): Promise<Blob> {
  if (file.size <= 1.5 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const out = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.86));
    return out && out.size < file.size ? out : file;
  } catch { return file; }
}

export default function PassportCard({ inquiryId, travelers, unsaved, baseDate, today, initial, onLogs }: Props) {
  const [state, setState] = useState(initial);
  const [consentDate, setConsentDate] = useState(initial.consent?.date ?? "");
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ no: "", expiry: "" });
  const [shown, setShown] = useState<{ id: string; no: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileFor = useRef("");
  const api = `/api/inquiries/${encodeURIComponent(inquiryId)}/passports`;
  const total = travelers.filter((t) => state.items[t.id]).length;
  /** 넣을 수 있는가: 금고가 열려 있고 동의 받은 날짜를 적었을 때 */
  const canPut = state.ready && !!state.consent;
  const putLock = !state.ready ? "여권 정보 저장이 아직 열려 있지 않습니다" : !state.consent ? "동의 받은 날짜를 먼저 적어 주세요" : undefined;

  function take(j: PassportState & { logs?: FlowLog[] }) { setState({ ready: j.ready, items: j.items, consent: j.consent ?? null }); if (j.logs) onLogs(j.logs); }
  async function call(res: Promise<Response>, done?: string) {
    setBusy(true); setMsg(null);
    const r = await res.catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r || !r.ok) { setMsg({ ok: false, text: j.error === "validation_error" ? "입력값을 확인해 주세요" : j.error || "처리하지 못했습니다" }); return null; }
    take(j); if (done) setMsg({ ok: true, text: done });
    return j as PassportState & { no?: string };
  }
  const post = (body: Record<string, unknown>, done?: string) => call(fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), done);

  async function saveConsent() {
    if (consentDate && consentDate > today) { setMsg({ ok: false, text: "동의 받은 날짜는 오늘보다 뒤일 수 없습니다" }); return; }
    const j = await post({ action: "consent", date: consentDate }, consentDate ? "동의 받은 날짜를 적었습니다." : "동의 받은 날짜를 지웠습니다.");
    if (!j) setConsentDate(state.consent?.date ?? "");
  }
  function edit(t: FlowTraveler) {
    setShown(null); setMsg(null);
    if (open === t.id) { setOpen(null); return; }
    setOpen(t.id); setForm({ no: "", expiry: state.items[t.id]?.expiry ?? "" });
  }
  async function save(t: FlowTraveler) {
    const no = cleanPassportNo(form.no);
    if (no && !PASSPORT_NO.test(no)) { setMsg({ ok: false, text: PASSPORT_NO_MESSAGE }); return; }
    if (await post({ action: "set", travelerId: t.id, no, expiry: form.expiry }, "저장했습니다.")) { setOpen(null); setForm({ no: "", expiry: "" }); }
  }
  async function reveal(t: FlowTraveler) {
    if (shown?.id === t.id) { setShown(null); return; }
    const j = await post({ action: "reveal", travelerId: t.id });
    if (j?.no) setShown({ id: t.id, no: j.no });
  }
  async function upload(file: File) {
    const id = fileFor.current;
    if (!id) return;
    const body = await shrink(file);
    if (body.size > MAX_BYTES) { setMsg({ ok: false, text: "이미지는 4MB 이하만 올릴 수 있습니다" }); return; }
    await call(fetch(`${api}/image?traveler=${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body }), "여권 사본을 올렸습니다.");
  }
  const pick = (t: FlowTraveler) => { fileFor.current = t.id; fileRef.current?.click(); };

  return (
    <section className="admin-card !border-[var(--admin-warning)]">
      <div className="admin-card__head flex-wrap gap-2">
        <h2 className="flex items-center gap-2">여권 정보<span className="admin-chip admin-chip--warning"><i className="ri-lock-2-line" /> 내부용</span></h2>
        <span className="admin-card__desc">일행의 여권번호 · 만료일 · 여권 사본. 잠가서 따로 저장하고, 번호 · 사본을 볼 때마다 이력에 남습니다. 여권번호 · 만료일은 <b>수배서(인쇄 · 엑셀)에만</b> 실리고 견적서 · 확정서 · 일정표에는 싣지 않습니다.</span>
        <span className="ml-auto text-sm text-[var(--admin-text-muted)]">등록 {total} / 일행 {travelers.length}명</span>
      </div>
      <div className="admin-card__body space-y-3">
        {!state.ready && <p className="rounded-xl bg-[var(--admin-warning-soft)] px-3 py-2 text-sm text-[var(--admin-warning)]"><i className="ri-lock-line" /> 여권 정보 저장이 아직 열려 있지 않습니다. 서버 환경 변수 <b>PASSPORT_KEY</b>(32자 이상)를 넣어야 넣고 볼 수 있습니다. 그 전에는 지우는 일만 됩니다.</p>}
        <div className="rounded-xl bg-[var(--admin-surface-muted)] px-3 py-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="block text-sm"><span className="admin-label mb-1 block">고유식별정보 처리 동의 받은 날짜</span><input type="date" value={consentDate} max={today} onChange={(e) => setConsentDate(e.target.value)} aria-label="고유식별정보 처리 동의 받은 날짜" /></label>
            <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy || consentDate === (state.consent?.date ?? "")} onClick={saveConsent}><i className="ri-save-line" /> 날짜 저장</button>
            {state.consent ? <span className="admin-chip admin-chip--success">동의일 {state.consent.date} · {state.consent.by}</span> : <span className="admin-chip admin-chip--warning">아직 적지 않음</span>}
          </div>
          <p className="mt-1.5 text-xs text-[var(--admin-text-soft)]">일행 모두에게 여권번호 수집 · 이용과 <b>현지 수배처 제공(수배서에 실립니다)</b>에 대한 동의를 받은 날짜를 적습니다. <b>적은 뒤에만</b> 여권 정보를 넣을 수 있습니다. 동의서 자체는 시스템에 저장하지 않으니 따로 보관하세요.</p>
        </div>
        {unsaved && <p className="text-sm text-[var(--admin-text-muted)]"><i className="ri-information-line" /> 저장하지 않은 일행 수정이 있습니다. 새로 더한 일행은 <b>저장한 뒤</b>에 여기 나타나고, 일행 줄을 지우고 저장하면 <b>그 사람의 여권 정보도 함께 지워집니다</b>.</p>}
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
        <div className="overflow-auto">
          <table className="admin-table min-w-[760px]">
            <thead><tr><th>NO</th><th>일행</th><th>여권번호</th><th>만료일</th><th>여권 사본</th><th>저장</th><th></th></tr></thead>
            <tbody>
              {travelers.map((t, i) => {
                const p = state.items[t.id], note = p ? expiryNote(p.expiry, baseDate) : null;
                return [
                  <tr key={t.id}>
                    <td className="tabular-nums">{i + 1}</td>
                    <td className="whitespace-nowrap font-bold">{t.nameKo || [t.surname, t.given].filter(Boolean).join(" ") || "(이름 없음)"}</td>
                    <td className="whitespace-nowrap">
                      {p?.hasNo ? (shown?.id === t.id ? <b className="font-mono tracking-wider">{shown.no}</b> : <span className="admin-chip admin-chip--success">등록됨</span>) : <span className="text-[var(--admin-text-muted)]">-</span>}
                      {p?.hasNo && <button type="button" className={`${xs} ml-2`} disabled={busy || !state.ready} onClick={() => reveal(t)}>{shown?.id === t.id ? "가리기" : "번호 보기"}</button>}
                    </td>
                    <td className="whitespace-nowrap tabular-nums">{p?.expiry || <span className="text-[var(--admin-text-muted)]">-</span>}{note && <span className={`admin-chip ml-2 ${note.tone === "danger" ? "admin-chip--danger" : "admin-chip--warning"}`} title={note.text}>{note.tone === "danger" ? "만료" : "확인 필요"}</span>}</td>
                    <td className="whitespace-nowrap">
                      {p?.hasImage ? <a className={xs} href={`${api}/image?traveler=${encodeURIComponent(t.id)}`} target="_blank" rel="noopener noreferrer"><i className="ri-image-line" /> 사본 보기</a> : <span className="text-[var(--admin-text-muted)]">-</span>}
                      <button type="button" className={`${xs} ml-1`} disabled={busy || !canPut} title={putLock} onClick={() => pick(t)}>{p?.hasImage ? "바꾸기" : "올리기"}</button>
                      {p?.hasImage && <button type="button" className={`${xs} ml-1`} disabled={busy} onClick={() => call(fetch(`${api}/image?traveler=${encodeURIComponent(t.id)}`, { method: "DELETE" }), "여권 사본을 지웠습니다.")}>사본 지우기</button>}
                    </td>
                    <td className="whitespace-nowrap text-xs text-[var(--admin-text-muted)]">{p ? `${day(p.at)} ${p.by}` : ""}</td>
                    <td className="whitespace-nowrap text-right">
                      <button type="button" className={xs} disabled={busy || !canPut} title={putLock} onClick={() => edit(t)}>{open === t.id ? "닫기" : p ? "고치기" : "넣기"}</button>
                      {p && <button type="button" className={`${xs} ml-1`} disabled={busy} onClick={() => { setShown(null); void post({ action: "remove", travelerId: t.id }, "이 일행의 여권 정보를 지웠습니다."); }}>지우기</button>}
                    </td>
                  </tr>,
                  open === t.id && (
                    <tr key={`${t.id}-form`}>
                      <td></td>
                      <td colSpan={6}>
                        <div className="flex flex-wrap items-end gap-2 py-1">
                          <label className="block text-sm"><span className="admin-label mb-1 block">여권번호</span><input value={form.no} onChange={(e) => setForm({ ...form, no: e.target.value.toUpperCase() })} className="w-48 font-mono" autoComplete="off" spellCheck={false} maxLength={24} placeholder={p?.hasNo ? "바꿀 때만 넣으세요" : "M12345678"} aria-label="여권번호" /></label>
                          <label className="block text-sm"><span className="admin-label mb-1 block">만료일</span><input type="date" value={form.expiry} onChange={(e) => setForm({ ...form, expiry: e.target.value })} aria-label="만료일" /></label>
                          <button type="button" className="admin-btn admin-btn--primary admin-btn--xs" disabled={busy} onClick={() => save(t)}><i className="ri-save-line" /> 저장</button>
                          <span className="text-xs text-[var(--admin-text-soft)]">{p?.hasNo ? "번호 칸을 비워 두면 저장된 번호는 그대로 두고 만료일만 고칩니다." : "여권에 적힌 그대로 넣습니다(영문 · 숫자)."}</span>
                        </div>
                      </td>
                    </tr>
                  ),
                ];
              })}
              {!travelers.length && <tr><td colSpan={7} className="py-4 text-center text-[var(--admin-text-muted)]">저장된 일행이 없습니다. 위의 ‘예약 일행’에 사람을 넣고 저장하면 여기서 여권 정보를 넣을 수 있습니다.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {total > 0 && <button type="button" className={xs} disabled={busy} onClick={() => { if (window.confirm(`이 문의에 저장된 ${total}명의 여권번호 · 만료일 · 사본을 모두 지웁니다. 되돌릴 수 없습니다. 지울까요?`)) { setShown(null); void post({ action: "clear" }, "이 문의의 여권 정보를 모두 지웠습니다."); } }}><i className="ri-delete-bin-line" /> 이 문의의 여권 정보 모두 지우기</button>}
          {msg && <span className={`font-bold ${msg.ok ? "text-[var(--admin-success)]" : "text-[var(--admin-danger)]"}`} role="status">{msg.text}</span>}
          <span className="text-xs text-[var(--admin-text-soft)]">여행이 끝나 더 쓸 일이 없으면 지워 주세요. 남아 있는 건은 상담/예약 › 여권 정보 보관 현황에서 모아 봅니다.</span>
        </div>
      </div>
    </section>
  );
}
