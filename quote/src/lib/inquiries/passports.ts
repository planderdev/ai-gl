import type { FlowLog, FlowTraveler, InquiryFlow } from "@/types";
import type { Actor } from "@/lib/auth/roles";
import { VAULT_CLOSED_MESSAGE, VaultError, vaultReady } from "@/lib/secure/vault";
import { type ImageExt, IMAGE_MAX_BYTES, sniffImage } from "@/lib/store/files";
import { forRole, getFlow, noteFlow } from "./flow-service";
import { type PassportHolding, type PassportState, PASSPORT_NO, PASSPORT_NO_MESSAGE, cleanPassportNo } from "./passport-labels";
import { clearPassports, dropEntry, dropImage, listPassportDocs, openImage, readPassports, revealNo, saveImage, statusOf, writeEntry } from "./passport-store";

/**
 * 여권 정보(여권번호 · 만료일 · 여권 사본)를 다루는 한 곳(서버 전용 — 2026-12-08 사용자 결정으로 저장한다).
 * - 금고가 닫혀 있으면(`PASSPORT_KEY` 없음) 넣는 일 · 보는 일을 모두 거절한다(503). 지우는 일은 열쇠 없이도 된다.
 * - **저장된 일행**의 것만 받는다(진행 화면에서 일행을 저장한 뒤). 일행에서 빠지면 그 사람의 여권 정보도 지워진다(`saveFlow`).
 * - 넣기 · 번호 보기 · 사본 보기 · 지우기는 모두 문의의 진행 이력에 남긴다(누가 · 언제 · 누구 것). 이력에 여권번호는 적지 않는다.
 * - 여권번호는 ‘보기’ 동작의 응답으로만 내보낸다. 상태(`passportState`) · 보관 현황 · 문서 · 엑셀 · 서버 로그에는 싣지 않는다.
 * - 생년월일 · 주민등록번호는 받지 않는다. 받는 칸을 더하려면 사용자 확인.
 * 부르는 쪽(API 라우트)은 로그인한 세션인지 먼저 본다(`requireSession` — 연동 키 요청으로는 열리지 않는다).
 */
export class PassportError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const NOT_SAVED = "일행을 먼저 저장한 뒤에 여권 정보를 넣을 수 있습니다";
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const nameOf = (flow: InquiryFlow, t: FlowTraveler) => t.nameKo || [t.surname, t.given].filter(Boolean).join(" ") || `${flow.travelers.findIndex((x) => x.id === t.id) + 1}번째 일행`;
const openOrThrow = () => { if (!vaultReady()) throw new PassportError(VAULT_CLOSED_MESSAGE, 503); };
/** 금고 오류(열쇠가 바뀜)는 이유를 알려 주고, 그 밖은 그대로 던진다 */
const guard = async <T>(fn: () => Promise<T>): Promise<T> => { try { return await fn(); } catch (e) { if (e instanceof VaultError) throw new PassportError(e.message, 409); throw e; } };

async function travelerOf(inquiryId: string, travelerId: string): Promise<{ flow: InquiryFlow; traveler: FlowTraveler }> {
  const flow = await getFlow(inquiryId);
  const traveler = flow?.travelers.find((t) => t.id === travelerId);
  if (!flow || !traveler) throw new PassportError(NOT_SAVED, 409);
  return { flow, traveler };
}
export interface PassportReply extends PassportState { logs: FlowLog[] }
/** 화면에 내려가는 상태: 등록 여부 · 만료일 · 사본 여부뿐이다(번호 없음) */
export async function passportState(inquiryId: string): Promise<PassportState> {
  return { ready: vaultReady(), items: statusOf(await readPassports(inquiryId)) };
}
/** 동작 뒤의 응답: 새 상태 + 역할에 맞게 가린 이력(화면의 이력 탭을 바로 고친다) */
async function reply(inquiryId: string, actor: Actor, noted: InquiryFlow | null): Promise<PassportReply> {
  const flow = noted ?? (await getFlow(inquiryId));
  return { ...(await passportState(inquiryId)), logs: flow ? forRole(flow, actor).logs : [] };
}

export async function setPassport(inquiryId: string, travelerId: string, input: { no: string; expiry: string }, actor: Actor): Promise<PassportReply> {
  openOrThrow();
  const { flow, traveler } = await travelerOf(inquiryId, travelerId);
  const no = cleanPassportNo(input.no), expiry = input.expiry.trim();
  if (no && !PASSPORT_NO.test(no)) throw new PassportError(PASSPORT_NO_MESSAGE, 422);
  if (expiry && !isDay(expiry)) throw new PassportError("만료일을 날짜로 넣어 주세요", 422);
  const had = (await readPassports(inquiryId))?.items[travelerId];
  if (!no && !expiry && !had) throw new PassportError("여권번호나 만료일을 넣어 주세요", 422);
  await guard(() => writeEntry(inquiryId, travelerId, { no: no || undefined, expiry }, actor.name));
  const what = [no && (had?.no ? "여권번호 변경" : "여권번호 등록"), expiry !== (had?.expiry ?? "") && (expiry ? `만료일 ${expiry}` : "만료일 지움")].filter(Boolean).join(" · ") || "변경 없음";
  return reply(inquiryId, actor, await noteFlow(inquiryId, actor, "passport", `여권 정보 저장 — ${nameOf(flow, traveler)}: ${what}`));
}
/** 여권번호 보기. 볼 때마다 이력에 남는다 */
export async function revealPassport(inquiryId: string, travelerId: string, actor: Actor): Promise<PassportReply & { no: string }> {
  openOrThrow();
  const { flow, traveler } = await travelerOf(inquiryId, travelerId);
  const no = await guard(() => revealNo(inquiryId, travelerId));
  if (!no) throw new PassportError("저장된 여권번호가 없습니다", 404);
  return { ...(await reply(inquiryId, actor, await noteFlow(inquiryId, actor, "passport", `여권번호 열람 — ${nameOf(flow, traveler)}`))), no };
}
export async function removePassport(inquiryId: string, travelerId: string, actor: Actor): Promise<PassportReply> {
  const flow = await getFlow(inquiryId), traveler = flow?.travelers.find((t) => t.id === travelerId);
  const done = await dropEntry(inquiryId, travelerId);
  if (!done) throw new PassportError("지울 여권 정보가 없습니다", 404);
  return reply(inquiryId, actor, await noteFlow(inquiryId, actor, "passport", `여권 정보 삭제 — ${flow && traveler ? nameOf(flow, traveler) : "일행에 없는 사람"}`));
}
/** 문의 한 건의 여권 정보를 모두 지운다(파기). 문의 · 진행 기록이 이미 지워진 건도 지울 수 있다 */
export async function purgePassports(inquiryId: string, actor: Actor): Promise<PassportReply> {
  const n = await clearPassports(inquiryId);
  if (!n) throw new PassportError("지울 여권 정보가 없습니다", 404);
  return reply(inquiryId, actor, await noteFlow(inquiryId, actor, "passport", `여권 정보 파기 — ${n}명의 여권번호 · 만료일 · 사본을 모두 지웠습니다`));
}

export async function putPassportImage(inquiryId: string, travelerId: string, bytes: Uint8Array, actor: Actor): Promise<PassportReply> {
  openOrThrow();
  const { flow, traveler } = await travelerOf(inquiryId, travelerId);
  if (!bytes.length) throw new PassportError("파일이 비어 있습니다", 400);
  if (bytes.length > IMAGE_MAX_BYTES) throw new PassportError("이미지는 4MB 이하만 올릴 수 있습니다", 413);
  const ext = sniffImage(bytes);
  if (!ext) throw new PassportError("PNG · JPG · WEBP 이미지만 올릴 수 있습니다", 415);
  const had = !!(await readPassports(inquiryId))?.items[travelerId]?.image;
  await guard(() => saveImage(inquiryId, travelerId, bytes, ext, actor.name));
  return reply(inquiryId, actor, await noteFlow(inquiryId, actor, "passport", `여권 사본 ${had ? "교체" : "등록"} — ${nameOf(flow, traveler)}`));
}
/** 여권 사본 보기. 볼 때마다 이력에 남는다 */
export async function viewPassportImage(inquiryId: string, travelerId: string, actor: Actor): Promise<{ bytes: Uint8Array; ext: ImageExt }> {
  openOrThrow();
  const { flow, traveler } = await travelerOf(inquiryId, travelerId);
  const img = await guard(() => openImage(inquiryId, travelerId));
  if (!img) throw new PassportError("저장된 여권 사본이 없습니다", 404);
  await noteFlow(inquiryId, actor, "passport", `여권 사본 열람 — ${nameOf(flow, traveler)}`);
  return img;
}
export async function removePassportImage(inquiryId: string, travelerId: string, actor: Actor): Promise<PassportReply> {
  const flow = await getFlow(inquiryId), traveler = flow?.travelers.find((t) => t.id === travelerId);
  if (!(await dropImage(inquiryId, travelerId))) throw new PassportError("지울 여권 사본이 없습니다", 404);
  return reply(inquiryId, actor, await noteFlow(inquiryId, actor, "passport", `여권 사본 삭제 — ${flow && traveler ? nameOf(flow, traveler) : "일행에 없는 사람"}`));
}

/** 보관 현황: 여권 정보가 남아 있는 문의를 건별로(번호 · 사본 건수만 — 번호는 싣지 않는다). 문의가 지워졌는데 남은 건도 함께 낸다 */
export async function listPassportHoldings(): Promise<PassportHolding[]> {
  const docs = (await listPassportDocs()).filter((d) => Object.keys(d.items).length);
  const flows = await Promise.all(docs.map((d) => getFlow(d.id).catch(() => null)));
  return docs.map((d, i) => {
    const f = flows[i], es = Object.values(d.items), ats = es.map((e) => e.at).sort();
    return { inquiryId: d.id, bookerName: f?.bookerName ?? "", title: f ? f.title : "(지워진 문의)", departDate: f?.departDate ?? "", returnDate: f?.returnDate ?? "", numbers: es.filter((e) => e.no).length, images: es.filter((e) => e.image).length, people: es.length, oldest: ats[0] ?? "", latest: ats.at(-1) ?? "" };
  }).sort((a, b) => (a.returnDate || "9999").localeCompare(b.returnDate || "9999") || a.oldest.localeCompare(b.oldest));
}
