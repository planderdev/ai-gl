import { allowedIds, displayName, normId } from "./session";
import { grantApplies, roleSetup } from "./access";
import { cleanPerms, listGrantLogs, listGrants, writeGrant } from "./grants";
import { assertCan, isGrantable, type Actor, type Permission, type Role } from "./roles";

/**
 * 설정 › 계정 권한(`/mng/accounts`)이 읽고 쓰는 것(서버 전용) — 계정 목록과 계정별로 열어 준 기능.
 * 계정 자체(아이디 · 비밀번호 · 표시 이름)와 누가 관리자인지는 환경 변수가 정하고, 여기서는 **담당자 계정에 기능을 열고 닫는 일만** 한다.
 */
export interface AccountRow {
  id: string;
  name: string;
  role: Role;
  /** 기능을 열어 줄 수 있는 계정인가(운영에서는 주인만 로그인할 수 있는 계정 — 개별 비밀번호가 있거나 공용 비밀번호를 혼자 쓴다) */
  applies: boolean;
  /** 열어 준 일. 관리자 계정이면 담당자였을 때 열어 둔 기록(지금은 쓰이지 않는다 — 담당자로 돌아가면 다시 살아난다) */
  perms: Permission[];
  updatedAt?: string;
  updatedBy?: string;
  /** 지금은 로그인할 수 없는 계정의 기록(계정을 지웠다) — 같은 아이디로 다시 만들면 살아나므로 지우게 보여 준다 */
  gone?: boolean;
}
export class AccountInputError extends Error {}

export async function listAccounts(): Promise<AccountRow[]> {
  const setup = roleSetup(), grants = await listGrants(), ids = allowedIds();
  const rows: AccountRow[] = ids.map((id) => {
    const g = grants.get(id);
    return { id, name: displayName(id), role: setup.admins.includes(id) ? "admin" : "staff", applies: grantApplies(id), perms: g?.perms ?? [], updatedAt: g?.updatedAt, updatedBy: g?.updatedBy };
  });
  const gone: AccountRow[] = [...grants.values()].filter((g) => !ids.includes(g.id) && g.perms.length)
    .map((g) => ({ id: g.id, name: displayName(g.id), role: "staff", applies: false, perms: g.perms, updatedAt: g.updatedAt, updatedBy: g.updatedBy, gone: true }));
  // 관리자 → 담당자 순, 그 안에서는 이름 순
  return [...rows.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name, "ko") : a.role === "admin" ? -1 : 1)), ...gone];
}

/** 화면에 보일 바꾼 기록(최근 것부터). 계정은 표시 이름으로 바꿔 싣는다 */
export async function accountGrantLogs(limit = 30) {
  return (await listGrantLogs(limit)).map((l) => ({ id: l.id, at: l.at, by: l.by, account: displayName(l.account), accountId: l.account, added: l.added ?? [], removed: l.removed ?? [] }));
}

/**
 * 한 계정에 열어 줄 일을 정한다(보낸 목록이 그 계정의 전부가 된다).
 * - 지정된 관리자만(`access.manage` — 관리자 지정 전에는 닫혀 있고, 이 일 자체는 다른 계정에 열어 줄 수 없다).
 * - 여는 대상은 로그인할 수 있는 **담당자** 계정이고 주인만 로그인할 수 있어야 한다. 닫는 일(빈 목록)은 어느 기록에나 한다(없어진 계정 · 관리자가 된 계정의 기록을 지우게).
 */
export async function saveAccountPerms(actor: Actor | null, accountId: string, perms: readonly unknown[]) {
  assertCan(actor, "access.manage");
  const id = normId(accountId);
  if (!id) throw new AccountInputError("계정을 고르세요.");
  if (!perms.every(isGrantable)) throw new AccountInputError("열어 줄 수 없는 기능이 들어 있습니다. 화면을 새로 고친 뒤 다시 저장하세요.");
  const next = cleanPerms(perms);
  if (next.length) {
    if (!allowedIds().includes(id)) throw new AccountInputError("로그인할 수 있는 계정이 아닙니다. 화면을 새로 고친 뒤 다시 저장하세요.");
    if (roleSetup().admins.includes(id)) throw new AccountInputError("관리자 계정에는 모든 기능이 열려 있습니다.");
    if (!grantApplies(id)) throw new AccountInputError("다른 계정과 같은 비밀번호를 쓰는 계정에는 기능을 열어 줄 수 없습니다. 이 계정의 개별 비밀번호를 먼저 만드세요.");
  }
  return writeGrant({ id: actor.id, name: actor.name }, id, next);
}
