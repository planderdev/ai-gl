import { decodeId, fail, handle, json, parseBody } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { adminLinksOf, MemberLinkError, staffLinkBooking, staffUnlink } from "@/lib/members/links-admin";
import { memberLinkActionSchema } from "@/lib/schemas";

/**
 * 회원이 마이페이지에 담은 예약 · 문의(관리자 화면용). 담당자가 예약을 담아 주거나 목록에서 뺀다 — 예약 · 문의 기록 자체는 바뀌지 않는다.
 * 담는 순간부터 그 회원이 예약 내용을 보게 되므로 로그인한 세션만 한다(연동 키로는 403). 역할은 가리지 않는다(입금 확인 · 회원 등급과 같다).
 */
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/members/[id]/links">) => {
  await requireSession("회원의 예약 · 문의 내역은");
  return json(await adminLinksOf(decodeId((await ctx.params).id)));
});
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/members/[id]/links">) => {
  await requireSession("회원의 예약 · 문의 내역을 바꾸는 일은");
  const id = decodeId((await ctx.params).id);
  const r = await parseBody(req, memberLinkActionSchema);
  if ("error" in r) return r.error;
  try {
    if (r.data.action === "add") return json({ ok: true, result: await staffLinkBooking(id, r.data.no) });
    await staffUnlink(id, r.data.kind, r.data.ref);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof MemberLinkError) return fail(e.message, e.status);
    throw e;
  }
});
