"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { flowHref } from "@/lib/inquiries/flow";
import { tripDateOf } from "@/lib/inquiries/calendar";
import { CHANNEL_LABEL, CONSULT_LABEL, PHASES, PHASE_CHIP, PHASE_LABEL, SOURCE_LABEL, STAGE_OPTIONS, mdLabel, phaseText, stageValue, type InquiryPhase, type InquiryView } from "@/lib/inquiries/parse";

/**
 * 문의관리의 칸반 보기. 단계(신규 → 상담 완료 → 견적서 송부 → 출발 확정 → 여행 중 → 종료)마다 한 칸이고, 문의는 화면에 보이는 단계(`phase`)의 칸에 놓인다.
 * 카드를 다른 칸으로 끌어다 놓으면 목록의 상태 칸과 **같은 길**(`onStage` → PATCH → `moveStage`)로 단계가 바뀐다 — 조건이 남아 있으면 서버가 거절하고 강제로 넘길지 묻는다.
 * 끌어다 놓기가 되지 않는 기기(터치)나 키보드에서는 카드의 ‘단계’ 단추(목록의 상태 칸과 같은 선택 목록)로 바꾼다.
 */
const COL_PAGE = 30;
/** 날짜로 정해지는 칸(저장되는 단계가 아니다): 카드를 놓을 수 없다 */
const AUTO_HINT: Partial<Record<InquiryPhase, string>> = { traveling: "출발 확정된 문의가 출발일이 되면 저절로 이 칸으로 옵니다(귀국일이 지나면 종료로)." };
/** 출발일이 이른 순(날짜를 모르는 문의는 뒤) — 출발 확정 · 여행 중 칸 */
const byTrip = (a: InquiryView, b: InquiryView) => (tripDateOf(a) || "9999").localeCompare(tripDateOf(b) || "9999");
const BY_TRIP: InquiryPhase[] = ["confirmed", "traveling"];
/** 단계를 직접 바꿀 수 있는 문의인가. 출발일 · 귀국일로 ‘여행 중’ · ‘종료’로 보이는 문의는 저장된 단계가 출발 확정이라 여기서 옮기지 않는다 */
const movable = (q: InquiryView) => q.phase === q.status;
const departLabel = (q: InquiryView) => q.departText || (q.departIso ? mdLabel(q.departIso) : "");
const squash = (s: string) => s.replace(/\s/g, "");

export default function InquiryKanban({ items, saving, emptyText, onStage, onEdit }: {
  items: InquiryView[];
  /** 저장하고 있는 문의 id — 그 카드는 흐리게 보이고 다시 옮길 수 없다 */
  saving: ReadonlySet<string>;
  emptyText: string;
  /** 단계를 바꾼다. value 는 목록의 상태 칸과 같은 값(`quoted` · `in_progress:hold` …) */
  onStage: (q: InquiryView, value: string) => void;
  onEdit: (q: InquiryView) => void;
}) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<InquiryPhase | null>(null);
  const [more, setMore] = useState<Partial<Record<InquiryPhase, number>>>({});
  const cols = useMemo(() => {
    const m = new Map<InquiryPhase, InquiryView[]>(PHASES.map((p) => [p, []]));
    for (const q of items) m.get(q.phase)?.push(q);
    for (const p of BY_TRIP) m.get(p)?.sort(byTrip);
    return m;
  }, [items]);
  const dragged = drag ? items.find((q) => q.id === drag) ?? null : null;
  /** 끌고 있는 카드를 이 칸에 놓을 수 있는가 */
  const canDrop = (p: InquiryPhase) => !!dragged && !AUTO_HINT[p] && dragged.phase !== p;
  const end = () => { setDrag(null); setOver(null); };
  const drop = (p: InquiryPhase) => { const q = dragged; end(); if (q && !AUTO_HINT[p] && q.phase !== p && movable(q) && !saving.has(q.id)) onStage(q, p); };

  if (!items.length) return <p className="py-10 text-center text-[var(--admin-text-muted)]">{emptyText}</p>;
  return (
    <div className="grid snap-x grid-flow-col auto-cols-[minmax(244px,1fr)] 2xl:auto-cols-[minmax(204px,1fr)] gap-3 overflow-x-auto pb-1" aria-label="문의 칸반 보드">
      {PHASES.map((p) => {
        const list = cols.get(p) ?? [];
        const limit = more[p] ?? COL_PAGE;
        const ok = canDrop(p);
        return (
          <section key={p} aria-label={`${PHASE_LABEL[p]} ${list.length}건`}
            onDragOver={(e) => { if (!ok) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== p) setOver(p); }}
            onDragLeave={(e) => { if (over === p && !e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); }}
            onDrop={(e) => { if (!ok) return; e.preventDefault(); drop(p); }}
            className={`flex max-h-[74vh] min-h-40 snap-start flex-col rounded-2xl border bg-[var(--admin-surface-muted)] transition-[opacity,border-color,box-shadow] ${over === p && ok ? "border-[var(--admin-primary)] shadow-[0_0_0_3px_var(--admin-primary-soft)]" : "border-transparent"} ${dragged && !ok && dragged.phase !== p ? "opacity-50" : ""}`}>
            <header className="flex items-center gap-2 px-3 pb-2 pt-3" title={AUTO_HINT[p]}>
              <span className={PHASE_CHIP[p]}>{PHASE_LABEL[p]}</span>
              <b className="tabular-nums text-[var(--admin-text-strong)]">{list.length.toLocaleString()}</b>
              {BY_TRIP.includes(p) && list.length > 1 && <span className="ml-auto text-[11px] text-[var(--admin-text-soft)]">출발일 순</span>}
              {AUTO_HINT[p] && <i className="ri-time-line text-[var(--admin-text-soft)]" aria-hidden />}
            </header>
            <div role="list" className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {list.slice(0, limit).map((q) => {
                const busy = saving.has(q.id), can = movable(q) && !busy, depart = departLabel(q), people = q.peopleCount;
                return (
                  <article key={q.id} role="listitem" draggable={can}
                    onDragStart={(e) => { e.dataTransfer.setData("text/plain", q.id); e.dataTransfer.effectAllowed = "move"; setDrag(q.id); }}
                    onDragEnd={end}
                    title={can ? "다른 칸으로 끌어다 놓으면 단계가 바뀝니다" : undefined}
                    className={`rounded-xl border border-[var(--admin-border)] bg-[var(--admin-surface)] p-2.5 text-[13px] leading-snug shadow-[var(--shadow-xs)] ${can ? "cursor-grab active:cursor-grabbing" : ""} ${busy || drag === q.id ? "opacity-50" : ""}`}>
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <button type="button" className="max-w-full shrink-0 truncate text-left text-sm font-bold text-[var(--admin-text-strong)] hover:text-[var(--admin-primary)]" onClick={() => onEdit(q)}>{q.name || "(이름 없음)"}</button>
                      {q.phase === "in_progress" && q.consult && <span className={`admin-chip ${q.consult === "hold" ? "admin-chip--gray" : "admin-chip--warning"} !min-h-5 shrink-0 !px-1.5 !text-[11px]`} title="상담 완료의 갈래">{CONSULT_LABEL[q.consult]}</span>}
                      {q.revisit && <span className="admin-chip admin-chip--success !min-h-5 shrink-0 !px-1.5 !text-[11px]">재방문</span>}
                      {SOURCE_LABEL[q.source] && <span className="admin-chip admin-chip--gray !min-h-5 shrink-0 !px-1.5 !text-[11px]" title="문의폼에서 자동으로 접수된 문의입니다">{SOURCE_LABEL[q.source]}</span>}
                      <span className="ml-auto shrink-0 whitespace-nowrap text-xs tabular-nums text-[var(--admin-text-muted)]">{q.receivedDate ? `${mdLabel(q.receivedDate)} · ` : ""}{CHANNEL_LABEL[q.channel]}</span>
                    </div>
                    {q.phone && <div className="text-xs text-[var(--admin-text-muted)]">{q.phone}</div>}
                    {(q.productText || q.route) && <div className="mt-1 text-[var(--admin-text-strong)]">{q.productText || q.route}</div>}
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-[var(--admin-text-muted)]">
                      <span><i className="ri-flight-takeoff-line" aria-hidden /> {depart || "출발 미정"}</span>
                      {q.productText && q.route && !squash(q.productText).includes(squash(q.route)) && <span>{q.route}</span>}
                      {people != null && !/\d\s*(?:명|인(?!천))/.test(q.productText) && <span>{people}명</span>}
                    </div>
                    {q.confirmText && <div className="mt-1 font-semibold text-[var(--admin-success)]"><i className="ri-checkbox-circle-line" aria-hidden /> {q.confirmText}</div>}
                    {q.message && <div className="mt-1 line-clamp-2 text-xs text-[var(--admin-text-muted)]">“{q.message}”</div>}
                    {q.memo && <div className="mt-1 line-clamp-2 text-xs text-[var(--admin-text-muted)]" title={q.memo}>{q.memo}</div>}
                    <div className="mt-2 flex items-center gap-1">
                      {movable(q)
                        ? <label className={`admin-btn admin-btn--light admin-btn--xs relative !h-7 !px-2 focus-within:outline focus-within:outline-2 focus-within:outline-[var(--admin-primary)] ${busy ? "opacity-45" : ""}`} title={`단계 바꾸기 — 지금: ${phaseText(q)}`}>
                            <i className="ri-arrow-left-right-line" aria-hidden /> 단계
                            <select value={stageValue(q)} disabled={busy} onChange={(e) => onStage(q, e.target.value)} aria-label={`${q.name} 단계 바꾸기`} className="absolute inset-0 !h-full !w-full cursor-pointer !border-0 !p-0 opacity-0">{STAGE_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                          </label>
                        : <span className={`${PHASE_CHIP[q.phase]} !min-h-7 shrink-0 whitespace-nowrap text-xs`} title={q.phase === "traveling" ? `출발 확정된 문의입니다. 출발일이 되어 ‘여행 중’으로 보입니다(귀국 ${mdLabel(q.tripEnd)}).` : "출발 확정된 문의입니다. 귀국일이 지나 ‘종료’로 보입니다."}>{q.phase === "closed" ? "여행 마침" : PHASE_LABEL[q.phase]}</span>}
                      <span className="ml-auto flex shrink-0 gap-1">
                        <Link href={flowHref(q.id)} draggable={false} className="admin-btn admin-btn--primary admin-btn--xs !h-7 !px-2" title="견적서 · 수배서 · 결제 · 확정서 · 일정표"><i className="ri-file-list-3-line" /> 진행</Link>
                        <button type="button" className="admin-btn admin-btn--light admin-btn--xs !h-7 !px-2" onClick={() => onEdit(q)} aria-label={`${q.name} 문의 수정`} title="수정"><i className="ri-pencil-line" /></button>
                      </span>
                    </div>
                  </article>
                );
              })}
              {!list.length && <p className={`rounded-xl border border-dashed px-2 py-6 text-center text-xs ${ok ? "border-[var(--admin-primary)] text-[var(--admin-primary)]" : "border-[var(--admin-border)] text-[var(--admin-text-soft)]"}`}>{ok ? "여기에 놓기" : AUTO_HINT[p] ? "지금 여행 중인 문의가 없습니다" : "없음"}</p>}
              {list.length > limit && <button type="button" className="btn-ghost w-full !h-8 text-xs" onClick={() => setMore((m) => ({ ...m, [p]: limit + COL_PAGE * 2 }))}>더 보기 ({(list.length - limit).toLocaleString()}건 남음)</button>}
            </div>
          </section>
        );
      })}
    </div>
  );
}
