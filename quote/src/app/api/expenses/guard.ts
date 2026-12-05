import { fail, handle } from "@/lib/api";
import { currentUser, displayName } from "@/lib/auth/session";
import { DepositError } from "@/lib/deposits/service";
import { ExpenseError } from "@/lib/expenses/service";
import { SettlementError } from "@/lib/settlements/service";

/** 단계 잠금 같은 업무 규칙 위반은 409, 그 밖의 오류는 handle 이 500 으로 돌려준다(지출결의서·은행 입금 공용) */
export const guard = <A extends unknown[]>(fn: (...a: A) => Promise<Response>) => handle(async (...a: A) => {
  try { return await fn(...a); }
  catch (e) { if (e instanceof ExpenseError || e instanceof DepositError || e instanceof SettlementError) return fail(e.message, 409); throw e; }
});
/** 기록에 남길 사용자 이름 */
export const userName = async () => displayName((await currentUser())?.name ?? "") || "관리자";
/** null·빈 문자열로 온 선택 칸은 값 없음으로 */
export const blank = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null || v === "" ? undefined : v])) as { [K in keyof T]: Exclude<T[K], null> | undefined };
