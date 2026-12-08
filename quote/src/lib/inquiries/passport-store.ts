import { randomBytes } from "node:crypto";
import { VaultError, openBytes, openText, sealBytes, sealText } from "@/lib/secure/vault";
import { nowIso, recordCollection } from "@/lib/store/collection";
import { type ImageExt, getSecretFile, putSecretFile, removeSecretFile } from "@/lib/store/files";
import type { PassportStatus } from "./passport-labels";

/**
 * 여권 정보 저장소(서버 전용). 문의 한 건에 기록 하나(`inquiry-passports`, 건별 저장) — 문의 진행 기록(`inquiry-flows`)과 **따로** 둔다.
 * 그래서 문의 진행을 읽는 화면 · 문서 · 엑셀 · 예약 · 정산 어디에도 여권번호가 딸려 나가지 않는다(수배서만 `revealAll` 로 따로 읽어 싣는다 — 2026-12-08 사용자 결정).
 * - 여권번호: 금고(`secure/vault.ts`)로 잠근 값만 저장한다. 만료일은 알림 계산에 써야 해서 날짜 그대로 둔다.
 * - 여권 사본: 잠근 바이트를 `secure/` 아래 파일로 저장하고 이 기록에는 파일 이름과 종류만 적는다. 바꾸거나 지우면 파일도 지운다.
 * - 이 모듈은 권한 · 일행 확인 · 이력을 모른다. 화면 · API 는 `passports.ts` 를 거친다(여기 함수를 라우트에서 바로 부르지 않는다).
 *   예외는 정리(일행에서 빠진 사람 · 문의 삭제)뿐이다 — `flow-service.ts` 가 `prunePassports` · `clearPassports` 를 부른다.
 */
interface Entry { no?: string; expiry: string; image?: string; imageExt?: ImageExt; at: string; by: string }
export interface PassportDoc { id: string; items: Record<string, Entry>; updatedAt: string }

const docs = () => recordCollection<PassportDoc>("inquiry-passports");
const aad = (part: "no" | "image", inquiryId: string, travelerId: string) => `passport/${part}/${inquiryId}/${travelerId}`;
const fileName = () => `pp_${randomBytes(15).toString("hex")}`;

export const readPassports = (inquiryId: string) => docs().get(inquiryId);
export const listPassportDocs = () => docs().list();
export function statusOf(doc: PassportDoc | null): Record<string, PassportStatus> {
  return Object.fromEntries(Object.entries(doc?.items ?? {}).map(([id, e]) => [id, { hasNo: !!e.no, expiry: e.expiry, hasImage: !!e.image, at: e.at, by: e.by }]));
}
/** 바뀐 기록을 저장한다. 남은 사람이 없으면 기록 자체를 지운다 */
async function commit(doc: PassportDoc): Promise<void> {
  if (!Object.keys(doc.items).length) { await docs().remove(doc.id); return; }
  await docs().upsert({ ...doc, updatedAt: nowIso() });
}
const blank = (inquiryId: string): PassportDoc => ({ id: inquiryId, items: {}, updatedAt: nowIso() });
const dropFile = (name?: string) => (name ? removeSecretFile(name).catch((e) => console.error("[passport] 사본 파일을 지우지 못했습니다", String((e as Error)?.message ?? e).slice(0, 120))) : Promise.resolve());

/** 여권번호 · 만료일 저장. no 가 없으면 번호는 그대로 두고 만료일만 고친다 */
export async function writeEntry(inquiryId: string, travelerId: string, patch: { no?: string; expiry: string }, by: string): Promise<void> {
  const doc = (await readPassports(inquiryId)) ?? blank(inquiryId), cur = doc.items[travelerId];
  doc.items[travelerId] = { ...cur, ...(patch.no ? { no: sealText(patch.no, aad("no", inquiryId, travelerId)) } : {}), expiry: patch.expiry, at: nowIso(), by };
  await commit(doc);
}
/** 저장된 여권번호(없으면 null). 열쇠가 다르면 던진다 */
export async function revealNo(inquiryId: string, travelerId: string): Promise<string | null> {
  const e = (await readPassports(inquiryId))?.items[travelerId];
  return e?.no ? openText(e.no, aad("no", inquiryId, travelerId)) : null;
}
/**
 * 문의 한 건의 여권번호(풀어서) · 만료일을 사람별로 — 수배서에 싣는 값(`passports.ts` 의 `arrangePassports` 만 부른다).
 * 열쇠가 달라 풀지 못한 번호는 빈 값으로 두고 failed 로 센다(한 사람 때문에 문서 전체가 막히지 않게).
 */
export async function revealAll(inquiryId: string): Promise<{ items: Record<string, { no: string; expiry: string }>; failed: number }> {
  const doc = await readPassports(inquiryId);
  const items: Record<string, { no: string; expiry: string }> = {};
  let failed = 0;
  for (const [id, e] of Object.entries(doc?.items ?? {})) {
    let no = "";
    if (e.no) { try { no = openText(e.no, aad("no", inquiryId, id)); } catch (err) { if (!(err instanceof VaultError)) throw err; failed++; } }
    if (no || e.expiry) items[id] = { no, expiry: e.expiry };
  }
  return { items, failed };
}
/** 한 사람의 여권 정보(번호 · 만료일 · 사본)를 모두 지운다. 지운 것이 있으면 true */
export async function dropEntry(inquiryId: string, travelerId: string): Promise<boolean> {
  const doc = await readPassports(inquiryId), e = doc?.items[travelerId];
  if (!doc || !e) return false;
  delete doc.items[travelerId];
  await commit(doc);
  await dropFile(e.image);
  return true;
}

/** 여권 사본 저장(이미 있으면 바꾸고 예전 파일을 지운다). 바이트는 잠가서 저장한다 */
export async function saveImage(inquiryId: string, travelerId: string, bytes: Uint8Array, ext: ImageExt, by: string): Promise<void> {
  const doc = (await readPassports(inquiryId)) ?? blank(inquiryId), cur = doc.items[travelerId];
  const name = fileName();
  await putSecretFile(name, sealBytes(bytes, aad("image", inquiryId, travelerId)));
  doc.items[travelerId] = { ...cur, expiry: cur?.expiry ?? "", image: name, imageExt: ext, at: nowIso(), by };
  try { await commit(doc); }
  catch (e) { await dropFile(name); throw e; }
  await dropFile(cur?.image);
}
export async function openImage(inquiryId: string, travelerId: string): Promise<{ bytes: Uint8Array; ext: ImageExt } | null> {
  const e = (await readPassports(inquiryId))?.items[travelerId];
  if (!e?.image || !e.imageExt) return null;
  const sealed = await getSecretFile(e.image);
  return sealed ? { bytes: openBytes(sealed, aad("image", inquiryId, travelerId)), ext: e.imageExt } : null;
}
/** 사본만 지운다(번호 · 만료일은 둔다). 번호도 만료일도 없던 사람이면 그 사람의 기록이 없어진다 */
export async function dropImage(inquiryId: string, travelerId: string): Promise<boolean> {
  const doc = await readPassports(inquiryId), e = doc?.items[travelerId];
  if (!doc || !e?.image) return false;
  const { image, imageExt: _ext, ...rest } = e;
  void _ext;
  if (rest.no || rest.expiry) doc.items[travelerId] = rest; else delete doc.items[travelerId];
  await commit(doc);
  await dropFile(image);
  return true;
}

/** 일행에 남아 있지 않은 사람의 여권 정보를 지운다. 지운 사람 수 */
export async function prunePassports(inquiryId: string, keepIds: string[]): Promise<number> {
  const doc = await readPassports(inquiryId);
  if (!doc) return 0;
  const keep = new Set(keepIds), gone = Object.keys(doc.items).filter((id) => !keep.has(id));
  if (!gone.length) return 0;
  const files = gone.map((id) => doc.items[id].image);
  for (const id of gone) delete doc.items[id];
  await commit(doc);
  await Promise.all(files.map(dropFile));
  return gone.length;
}
/** 문의 한 건의 여권 정보를 모두 지운다(파기). 지운 사람 수 */
export async function clearPassports(inquiryId: string): Promise<number> {
  const doc = await readPassports(inquiryId);
  if (!doc) return 0;
  const entries = Object.values(doc.items);
  await docs().remove(inquiryId);
  await Promise.all(entries.map((e) => dropFile(e.image)));
  return entries.length;
}
