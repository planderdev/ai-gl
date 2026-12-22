import type { InquiryConsult, InquiryStatus } from "@/types";
import type { Actor } from "@/lib/auth/roles";
import { stageGate } from "@/lib/inquiries/flow";
import { moveStage } from "@/lib/inquiries/flow-service";
import { setInquiryStages, type StageRow } from "@/lib/inquiries/service";
import { collection, newId, nowIso } from "@/lib/store/collection";
import { loadCases } from "./briefing";

/**
 * 정리할 문의를 한꺼번에 종료하기(2026-12-22 사용자 요청 “출발일 지난 문의 한꺼번에 종료하는 단추”) — 서버 전용.
 * - 대상은 브리핑의 ‘출발일이 지난 문의’ 줄과 **같은 조건**이다(`guideOf` 가 낸 `depart-passed`). 그 가운데 결제 요청 · 입금 기록이 살아 있는 문의는 뺀다(돈이 오간 건은 한 건씩 본다).
 * - 대상은 요청 값으로 받지 않고 서버가 다시 고른다. 화면에서 본 건수(`expect`)와 다르면 바꾸지 않는다.
 * - 진행 기록이 있는 문의는 화면과 같은 길(`moveStage`)로 넘겨 그 문의의 이력에 남기고, 진행 기록이 없는 문의는 한 번에 적는다(`setInquiryStages` — 수백 건에 빈 진행 기록을 만들지 않으려고).
 * - 누가 언제 몇 건을 바꿨는지와 바꾸기 전 단계를 정리 기록(`inquiry-cleanups`)에 남기고, 그 기록으로 되돌린다. 기록에는 문의 id 와 단계만 적는다(이름 · 연락처 없음).
 */
export const CLEANUP_KEY = "depart-passed";
const CLOSE_NOTE = "출발일이 지나 한꺼번에 종료", UNDO_NOTE = "한꺼번에 종료한 것을 되돌림";
const MAX_RECORDS = 20;

interface CleanupItem { id: string; from: InquiryStatus; consult?: InquiryConsult }
export interface CleanupRecord { id: string; kind: typeof CLEANUP_KEY; at: string; by: string; byId: string; items: CleanupItem[]; failed: number; undoneAt?: string; undoneBy?: string; restored?: number }
/** 화면으로 보내는 정리 기록(문의 id 는 싣지 않는다) */
export interface CleanupSummary { id: string; when: string; by: string; count: number; undone: boolean; undoneWhen: string; undoneBy: string; restored: number }
export interface CleanupState { passed: { count: number; held: number }; records: CleanupSummary[] }
export class CleanupError extends Error { constructor(message: string, public status = 409, public extra: Record<string, unknown> = {}) { super(message); } }

const records = () => collection<CleanupRecord>("inquiry-cleanups");
/** 12/22 15:04 (한국 시각) */
const whenText = (iso?: string) => { if (!iso) return ""; const d = new Date(Date.parse(iso) + 9 * 3600_000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };

/** 한꺼번에 종료할 문의. held = 출발일은 지났지만 결제 요청 · 입금 기록이 있어 뺀 문의 */
async function passedCases(today: string) {
  const passed = (await loadCases(today)).filter((c) => c.guide.tasks.some((t) => t.key === CLEANUP_KEY));
  const targets = passed.filter((c) => !c.flow?.payments.some((p) => p.status !== "cancelled"));
  return { targets, held: passed.length - targets.length };
}

export async function cleanupState(today: string): Promise<CleanupState> {
  const [{ targets, held }, recs] = await Promise.all([passedCases(today), records().list()]);
  const sorted = recs.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  return { passed: { count: targets.length, held }, records: sorted.map((r) => ({ id: r.id, when: whenText(r.at), by: r.by, count: r.items.length, undone: !!r.undoneAt, undoneWhen: whenText(r.undoneAt), undoneBy: r.undoneBy ?? "", restored: r.restored ?? 0 })) };
}

async function saveRecord(rec: CleanupRecord) {
  await records().upsert(rec);
  const all = (await records().list()).sort((a, b) => b.at.localeCompare(a.at));
  for (const old of all.slice(MAX_RECORDS)) await records().remove(old.id);
}

/** 출발일이 지난 문의를 한꺼번에 종료한다 */
export async function closePassed(expect: number, actor: Actor, today: string): Promise<{ closed: number; failed: number }> {
  // ‘종료’로 넘기는 데 조건이 생기면 이 길이 그 조건을 건너뛰지 않게 멈춘다
  if (stageGate("closed", null).length) throw new CleanupError("‘종료’ 단계에 조건이 생겨 한꺼번에 종료할 수 없습니다. 한 건씩 넘겨 주세요.");
  const { targets } = await passedCases(today);
  if (!targets.length) throw new CleanupError("종료할 문의가 없습니다.", 409, { count: 0 });
  if (targets.length !== expect) throw new CleanupError(`대상이 ${targets.length}건으로 바뀌었습니다. 건수를 확인하고 다시 눌러 주세요.`, 409, { count: targets.length });
  const items: CleanupItem[] = [];
  let failed = 0;
  const item = (c: (typeof targets)[number]): CleanupItem => ({ id: c.view.id, from: c.view.status, ...(c.view.consult ? { consult: c.view.consult } : {}) });
  for (const c of targets.filter((x) => x.flow)) {
    try { await moveStage(c.view.id, { to: "closed", note: CLOSE_NOTE }, actor, today); items.push(item(c)); }
    catch (e) { failed++; console.error("[agent] 한꺼번에 종료: 한 건을 넘기지 못했습니다", e instanceof Error ? e.message : e); }
  }
  const bare = targets.filter((x) => !x.flow).map(item);
  const done = new Set(await setInquiryStages(bare.map((x): StageRow => ({ id: x.id, from: x.from, to: "closed" }))));
  for (const x of bare) { if (done.has(x.id)) items.push(x); else failed++; }
  if (items.length) await saveRecord({ id: newId("cln"), kind: CLEANUP_KEY, at: nowIso(), by: actor.name, byId: actor.id, items, failed });
  return { closed: items.length, failed };
}

/** 정리 기록 한 건을 되돌린다: 지금도 ‘종료’인 문의만 바꾸기 전 단계로 돌린다(그 사이 다시 연 문의는 건드리지 않는다) */
export async function undoCleanup(recordId: string, actor: Actor, today: string): Promise<{ restored: number; skipped: number }> {
  const rec = await records().get(recordId);
  if (!rec) throw new CleanupError("정리 기록을 찾지 못했습니다.", 404);
  if (rec.undoneAt) throw new CleanupError("이미 되돌린 기록입니다.");
  const cases = new Map((await loadCases(today, true)).map((c) => [c.view.id, c]));
  let restored = 0;
  const bare: StageRow[] = [];
  for (const it of rec.items) {
    const c = cases.get(it.id);
    if (!c || c.view.status !== "closed") continue;
    if (!c.flow) { bare.push({ id: it.id, from: "closed", to: it.from, consult: it.consult }); continue; }
    try { await moveStage(it.id, { to: it.from, consult: it.consult ?? "", note: UNDO_NOTE }, actor, today); restored++; }
    catch (e) { console.error("[agent] 되돌리기: 한 건을 돌리지 못했습니다", e instanceof Error ? e.message : e); }
  }
  restored += (await setInquiryStages(bare)).length;
  await saveRecord({ ...rec, undoneAt: nowIso(), undoneBy: actor.name, restored });
  return { restored, skipped: rec.items.length - restored };
}
