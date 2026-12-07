import { fail, handle } from "@/lib/api";
import { FlowError } from "./flow-service";

/** 문의 진행 API 공용: FlowError 는 그 상태 코드와 이유(reasons · canForce …)로, 그 밖은 `handle` 의 규칙(403 · 500)으로 돌려준다 */
export const withFlow = <A extends unknown[]>(fn: (...a: A) => Promise<Response>) => handle(async (...a: A) => {
  try { return await fn(...a); }
  catch (e) { if (e instanceof FlowError) return fail(e.message, e.status, e.extra); throw e; }
});
