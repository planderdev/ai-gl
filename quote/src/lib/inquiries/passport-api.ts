import { fail, handle } from "@/lib/api";
import { PassportError } from "./passports";

/** 여권 정보 API 공용: PassportError 는 그 상태 코드와 이유로, 그 밖은 `handle` 의 규칙(403 · 500)으로 돌려준다 */
export const withPassport = <A extends unknown[]>(fn: (...a: A) => Promise<Response>) => handle(async (...a: A) => {
  try { return await fn(...a); }
  catch (e) { if (e instanceof PassportError) return fail(e.message, e.status); throw e; }
});
