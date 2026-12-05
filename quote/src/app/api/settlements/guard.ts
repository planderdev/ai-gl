import { fail, handle } from "@/lib/api";
import { SettlementError } from "@/lib/settlements/service";

/** 단계 잠금 같은 업무 규칙 위반은 409, 그 밖의 오류는 handle 이 500 으로 돌려준다 */
export const guard = <A extends unknown[]>(fn: (...a: A) => Promise<Response>) => handle(async (...a: A) => {
  try { return await fn(...a); }
  catch (e) { if (e instanceof SettlementError) return fail(e.message, 409); throw e; }
});
