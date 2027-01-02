import { blobReadJson, blobWriteJson } from "@/lib/store/blob-collection";
import { collection, nowIso, readDoc, readDocForSave, recordCollection, storeDriver, writeDoc } from "@/lib/store/collection";
import { isFileName } from "@/lib/store/files";
import { picksOf, sectionProblem } from "@/lib/sgl/section-rules";
import { MEMBER_COLLECTION, MEMBER_LOCKED_FIELDS } from "@/lib/members/labels";
import { allFields, collectionById, type CollectionDef } from "./schema";

export type CmsItem = { id: string; [k: string]: unknown };
export const cmsStore = (c: CollectionDef) => (c.perRecord ? recordCollection<CmsItem> : collection<CmsItem>)(`cms-${c.id}`);

export const nowLocal = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 19).replace("T", " ");

/** 코드로 정의한 기본 항목(seedItems)은 스토어에 없어도 목록·상세에 보인다. 관리자에서 저장하면 스토어 값이 우선한다 */
const seedsOf = (c: CollectionDef) => (c.seedItems ?? []) as CmsItem[];
export const isSeedItem = (c: CollectionDef, id: string) => seedsOf(c).some((s) => s.id === id);
/**
 * 건별 저장(perRecord)으로 바꾸기 전 단일 파일(Blob)에 남아 있는 항목. 로컬 파일 스토어는 같은 파일을 쓰므로 해당 없다.
 * Postgres 로 옮길 때는 복사 스크립트가 같은 규칙으로 합쳐 넣으므로(`pg-migrate.ts`) 역시 해당 없다.
 * 건별 저장분이 우선하고, 관리자에서 저장하면 건별로 옮겨진다
 */
const legacyCache = new Map<string, { at: number; items: CmsItem[] }>();
async function legacyItems(c: CollectionDef): Promise<CmsItem[]> {
  if (!c.perRecord || !c.legacySingle || storeDriver() !== "blob") return [];
  const hit = legacyCache.get(c.id);
  if (hit && Date.now() - hit.at < 30_000) return hit.items;
  const items = (await blobReadJson<CmsItem[]>(`cms-${c.id}`).catch(() => null)) ?? [];
  legacyCache.set(c.id, { at: Date.now(), items });
  return items;
}
export async function getItem(c: CollectionDef, id: string) {
  return (await cmsStore(c).get(id)) ?? (await legacyItems(c)).find((s) => s.id === id) ?? seedsOf(c).find((s) => s.id === id) ?? null;
}

export async function listItems(c: CollectionDef, q: { search?: string; status?: string } = {}) {
  const stored = await cmsStore(c).list();
  const ids = new Set(stored.map((it) => it.id));
  for (const it of await legacyItems(c)) if (!ids.has(it.id)) { stored.push(it); ids.add(it.id); }
  let items = [...stored, ...seedsOf(c).filter((s) => !ids.has(s.id))];
  if (q.search) { const s = q.search.toLowerCase(); items = items.filter((it) => c.searchFields.some((f) => String(it[f] ?? "").toLowerCase().includes(s))); }
  if (q.status && c.statusField) items = items.filter((it) => String(it[c.statusField!]) === q.status);
  const sb = c.sortBy;
  const keyOf = (it: CmsItem) => (sb?.or ? it[sb.key] || it[sb.or] : it[sb!.key]) as string | number | undefined;
  if (sb) items.sort((a, b) => { const x = keyOf(a), y = keyOf(b); const r = x == null ? 1 : y == null ? -1 : x < y ? -1 : x > y ? 1 : 0; return sb.dir === "asc" ? r : -r; });
  return items;
}

/**
 * 다른 컬렉션에 등록된 이름을 선택지로 쓰는 칸(`optionsFrom` — 예: 지역의 국가)에 지금 등록된 이름을 채운 정의를 돌려준다(수정 화면용).
 * ‘미사용’으로 내린 항목은 선택지에서 뺀다. 이미 저장된 값이 선택지에 없으면 화면이 그 값을 함께 보여 준다(지우지 않는다).
 */
export async function withLinkedOptions(c: CollectionDef): Promise<CollectionDef> {
  if (!allFields(c).some((f) => f.optionsFrom)) return c;
  const names = new Map<string, [string, string][]>();
  for (const from of new Set(allFields(c).map((f) => f.optionsFrom).filter((x): x is string => !!x))) {
    const src = collectionById(from);
    const items = src ? await listItems(src) : [];
    names.set(from, items.filter((it) => !(it.is_active === 0 || it.is_active === "0" || it.is_active === false)).map((it) => String(it[src!.titleField] ?? "").trim()).filter(Boolean).map((v) => [v, v]));
  }
  return { ...c, sections: c.sections.map((sec) => ({ ...sec, fields: sec.fields.map((f) => (f.optionsFrom ? { ...f, options: names.get(f.optionsFrom) ?? [] } : f)) })) };
}

export async function nextId(c: CollectionDef) {
  const items = [...(await cmsStore(c).list()), ...(await legacyItems(c))];
  return String(items.reduce((m, it) => Math.max(m, Number(it.id) || 0), 0) + 1);
}

/** 폼 입력(문자열 위주)을 필드 타입에 맞게 정규화 */
export function normalize(c: CollectionDef, input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...input };
  for (const f of allFields(c)) {
    const v = input[f.name];
    if (v === undefined) continue;
    switch (f.type) {
      case "number": out[f.name] = v === "" || v === null ? null : Number(v); break;
      case "image": if (v == null || v === "") out[f.name] = ""; else if (isFileName(v)) out[f.name] = v; else throw new Error(`${f.label}: 이미지를 다시 올려 주세요`); break; // 서버가 만든 파일 이름만 받는다
      case "boolean": out[f.name] = v === true || v === "true" || v === "1" || v === 1 || v === "on"; break;
      case "picks": out[f.name] = picksOf(v); break;
      case "list": out[f.name] = Array.isArray(v) ? v : String(v ?? "").split("\n").map((s) => s.trim()).filter(Boolean); break;
      case "json": if (typeof v === "string") { try { out[f.name] = v.trim() ? JSON.parse(v) : null; } catch { throw new Error(`${f.label}: JSON 형식 오류`); } } break;
      default: out[f.name] = v == null ? "" : v;
    }
  }
  return out;
}

/** 컬렉션마다 저장 전에 보는 것(틀리면 그 문장으로 거절 → 422). 홈 주제 구역: 제목 · 선택 값 · 카드 수 · 직접 고른 상품 */
function checkItem(c: CollectionDef, item: CmsItem) {
  const bad = c.id === "sgl-sections" ? sectionProblem(item) : null;
  if (bad) throw new Error(bad);
}

export async function createItem(cid: string, input: Record<string, unknown>) {
  const c = collectionById(cid); if (!c) return null;
  if (c.noCreate) throw new Error(`${c.singular}은(는) 관리자 화면에서 새로 등록하지 않습니다.`);
  const item: CmsItem = { ...(c.defaults ?? {}), ...normalize(c, input), id: String(input.id || (await nextId(c))), created_at: nowLocal(), updated_at: nowLocal() };
  checkItem(c, item);
  if (c.uniqueField) {
    // 이름으로 이어지는 자료(거래처)는 같은 이름을 두 번 등록하지 않는다
    const key = (v: unknown) => String(v ?? "").trim().toLowerCase(), want = key(item[c.uniqueField]);
    if (want && (await listItems(c)).some((it) => it.id !== item.id && key(it[c.uniqueField!]) === want)) throw new Error(`같은 ${allFields(c).find((f) => f.name === c.uniqueField)?.label ?? "이름"}의 ${c.singular}가 이미 있습니다. 목록에서 찾아 쓰세요.`);
  }
  return cmsStore(c).upsert(item);
}
/**
 * 예약을 ‘취소’로 바꾼 저장이면 상태 변경 이력에 취소 기록을 남긴다(이관 전 PHP 관리자가 하던 일).
 * 예약의 ‘취소일’ 칸이 비어 있을 때 환불 현황이 이 날짜(상태를 취소로 바꾼 날)로 취소 수수료를 계산한다. 수정일은 다른 칸을 고쳐도 바뀌어 쓰지 못한다.
 */
function logCancel(cur: CmsItem, next: CmsItem) {
  if (next.status !== "cancelled" || cur.status === "cancelled") return;
  next.status_logs = [...(Array.isArray(next.status_logs) ? next.status_logs : []), { status: "cancelled", label: "취소", changed_at: nowLocal().slice(0, 16) }];
}
/**
 * 회원: 카카오 로그인 · 가입 때 서버가 적은 칸(회원번호 · 동의 기록 등)은 관리자 저장으로 바뀌지 않는다.
 * 등급을 VIP 로 바꾸는 저장에 시작일이 비어 있으면 오늘 날짜를 넣고, 일반으로 내리면 시작일을 비운다.
 */
function keepMember(cur: CmsItem, next: CmsItem) {
  for (const k of MEMBER_LOCKED_FIELDS) next[k] = cur[k];
  if (next.grade !== "vip") { next.grade = "normal"; next.vip_since = ""; }
  else if (!next.vip_since) next.vip_since = nowLocal().slice(0, 10);
  if (next.status !== "blocked") next.status = "active";
}
export async function updateItem(cid: string, id: string, input: Record<string, unknown>) {
  const c = collectionById(cid); if (!c) return null;
  const cur = await getItem(c, id); if (!cur) return null;
  const next: CmsItem = { ...cur, ...normalize(c, input), id, updated_at: nowLocal() };
  if (c.id === "bookings") logCancel(cur, next);
  if (c.id === MEMBER_COLLECTION) keepMember(cur, next);
  checkItem(c, next);
  return cmsStore(c).upsert(next);
}
export async function removeItem(cid: string, id: string) {
  const c = collectionById(cid); if (!c) return false;
  // 회원을 지우면 그 회원이 마이페이지에 담아 둔 예약 · 문의 목록도 함께 지운다(예약 · 문의 기록은 그대로)
  if (c.id === MEMBER_COLLECTION) await (await import("@/lib/members/links")).removeLinks(id);
  await cmsStore(c).remove(id);
  const legacy = await legacyItems(c);
  if (legacy.some((it) => it.id === id)) { await blobWriteJson(`cms-${c.id}`, legacy.filter((it) => it.id !== id)); legacyCache.delete(c.id); }
  return true;
}

export const getSiteSettings = () => readDoc<Record<string, unknown>>("cms-settings", {});
/** 편집 · 저장의 바탕으로 쓸 설정. 읽지 못하면 던진다(빈 설정을 바탕으로 저장해 다른 칸을 지우지 않게) */
export const getSiteSettingsForSave = () => readDocForSave<Record<string, unknown>>("cms-settings", {});
export async function saveSiteSettings(patch: Record<string, unknown>) { const cur = await getSiteSettingsForSave(); return writeDoc("cms-settings", { ...cur, ...patch, updated_at: nowIso() }); }
