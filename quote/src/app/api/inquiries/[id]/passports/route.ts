import { decodeId, json, parseBody } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { withPassport } from "@/lib/inquiries/passport-api";
import { todayKst } from "@/lib/crawler/airseoul";
import { passportState, purgePassports, removePassport, revealPassport, setPassport, setPassportConsentDate } from "@/lib/inquiries/passports";
import { passportActionSchema } from "@/lib/schemas";

type Ctx = RouteContext<"/api/inquiries/[id]/passports">;
const WHAT = "여권 정보를 다루는 일은";
const NO_STORE = { headers: { "Cache-Control": "private, no-store" } };

/** 상태만 돌려준다: 동의 받은 날짜 · 일행별 등록 여부 · 만료일 · 사본 여부(여권번호는 싣지 않는다) */
export const GET = withPassport(async (_req: Request, ctx: Ctx) => {
  await requireSession(WHAT);
  return json(await passportState(decodeId((await ctx.params).id)), NO_STORE);
});
/** 동작: 동의 받은 날짜 적기(consent) · 저장(set — 동의 날짜를 적은 뒤에만) · 여권번호 보기(reveal — 응답에 번호, 이력에 열람 기록) · 한 사람 지우기(remove) · 문의 한 건 모두 지우기(clear) */
export const POST = withPassport(async (req: Request, ctx: Ctx) => {
  const actor = await requireSession(WHAT);
  const id = decodeId((await ctx.params).id);
  const r = await parseBody(req, passportActionSchema);
  if ("error" in r) return r.error;
  const a = r.data;
  if (a.action === "consent") return json(await setPassportConsentDate(id, a.date, actor, todayKst()), NO_STORE);
  if (a.action === "set") return json(await setPassport(id, a.travelerId, { no: a.no, expiry: a.expiry }, actor), NO_STORE);
  if (a.action === "reveal") return json(await revealPassport(id, a.travelerId, actor), NO_STORE);
  if (a.action === "remove") return json(await removePassport(id, a.travelerId, actor), NO_STORE);
  return json(await purgePassports(id, actor), NO_STORE);
});
