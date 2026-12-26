import { collection, newId, nowIso } from "@/lib/store/collection";
import { GRANTABLE, type Permission } from "./roles";

/**
 * 계정별로 열어 준 기능의 저장소(서버 전용) — 2026-12-26 사용자 요청 “담당자마다 업무가 다르다 · 기능들을 열어 줄 수 있는 컨트롤러”.
 * - **누가 관리자인지는 여기에 적지 않는다.** 그것은 여전히 환경 변수 `LOGIN_ADMIN_IDS` 가 정한다. 여기에는 담당자 계정에 더 열어 준 일만 적는다.
 * - 이 저장소를 고치는 길은 `accounts.ts` 의 `saveAccountPerms` 하나이고, 그 함수가 `access.manage`(지정된 관리자만 · 다른 계정에 열어 줄 수 없음)를 본다.
 *   여기 함수를 라우트에서 바로 부르지 않는다(누가 바꾸는지 · 어느 계정인지의 검사가 빠진다).
 * - 열어 줄 수 없는 일(`fixed`)과 모르는 값은 읽을 때 버린다 — 저장소에 무엇이 적혀 있든 `GRANTABLE` 밖의 일은 열리지 않는다.
 * - 기록에는 계정 아이디와 일의 이름만 적는다(비밀번호 · 해시 없음).
 */
export interface AccountGrant { id: string; perms: Permission[]; updatedAt: string; updatedBy: string; updatedById: string }
/** 바꾼 기록 한 줄: 누가 언제 어느 계정에 무엇을 열고 닫았는지 */
export interface GrantLog { id: string; at: string; by: string; byId: string; account: string; added: Permission[]; removed: Permission[] }
const LOG_KEEP = 100;

const store = () => collection<AccountGrant>("account-grants");
const logStore = () => collection<GrantLog>("account-grant-logs");
/** 열어 줄 수 있는 일만, 정의 순서대로 */
export const cleanPerms = (perms: readonly unknown[] | undefined | null): Permission[] => GRANTABLE.filter((p) => !!perms?.includes(p));

/**
 * 그 계정에 열어 준 일. 요청마다 불리므로 읽지 못해도 던지지 않는다 — 그 요청은 **열어 준 기능 없이**(더 좁게) 처리한다.
 * 읽지 못했다고 무언가를 열어 주는 일은 없다.
 */
export async function grantsOf(id: string): Promise<Permission[]> {
  try { return cleanPerms((await store().get(id))?.perms); }
  catch (e) { console.error("[grants] 열어 준 기능을 읽지 못했습니다(이번 요청은 열어 준 기능 없이 처리합니다):", e instanceof Error ? e.message : e); return []; }
}
export async function listGrants(): Promise<Map<string, AccountGrant>> {
  return new Map((await store().list()).map((g) => [g.id, { ...g, perms: cleanPerms(g.perms) }]));
}
export async function listGrantLogs(limit = 30): Promise<GrantLog[]> {
  return (await logStore().list()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
}

/** 한 계정에 열어 준 일을 통째로 바꾼다(빈 목록이면 기록을 지운다). 검사는 부르는 쪽(`saveAccountPerms`)이 한다 */
export async function writeGrant(by: { id: string; name: string }, account: string, perms: readonly Permission[]) {
  const cur = cleanPerms((await store().get(account))?.perms), next = cleanPerms(perms);
  const added = next.filter((p) => !cur.includes(p)), removed = cur.filter((p) => !next.includes(p));
  if (!added.length && !removed.length) return { perms: next, added, removed, changed: false };
  if (next.length) await store().upsert({ id: account, perms: next, updatedAt: nowIso(), updatedBy: by.name, updatedById: by.id });
  else await store().remove(account);
  try {
    const entry: GrantLog = { id: newId("gl"), at: nowIso(), by: by.name, byId: by.id, account, added, removed };
    await logStore().replaceAll([entry, ...(await logStore().list())].sort((a, b) => b.at.localeCompare(a.at)).slice(0, LOG_KEEP));
  } catch (e) { console.error("[grants] 바꾼 기록을 남기지 못했습니다(열어 준 기능은 저장됐습니다):", e instanceof Error ? e.message : e); }
  return { perms: next, added, removed, changed: true };
}
