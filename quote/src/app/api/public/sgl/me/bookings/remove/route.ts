import { fail, json } from "@/lib/api";
import { getLinks, unlink } from "@/lib/members/links";
import { currentMember, sameOrigin } from "@/lib/members/service";
import { memberBookingRemoveSchema } from "@/lib/schemas";
import { memberAccess } from "@/lib/sgl/access";
import { normalizeBookingNo } from "@/lib/sgl/bookings";
import { readPublicBody } from "@/lib/sgl/public-api";

/**
 * 예약 내역에서 빼기. 예약번호로 가져온 예약(`claim`)만 뺀다 — 목록에서만 사라지고 **예약은 그대로다**(취소가 아니다).
 * 로그인한 채 접수한 예약 · 담당자가 담아 준 예약은 빼지 못한다(뺐다가 번호를 잊으면 다시 볼 길이 없다).
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const r = await readPublicBody(req, memberBookingRemoveSchema, "sgl-me-unlink", 30, async () => (await memberAccess()).allowed);
  if ("error" in r) return r.error;
  const me = await currentMember();
  if (!me) return fail("unauthorized", 401, { message: "로그인이 풀렸어요. 다시 로그인해 주세요." });
  try {
    const no = normalizeBookingNo(r.data.no);
    const entry = (await getLinks(me.id)).bookings.find((x) => x.id === no);
    if (!entry) return json({ ok: true });
    if (entry.via !== "claim") return fail("locked", 409, { message: "직접 접수한 예약은 내역에서 뺄 수 없어요." });
    await unlink(me.id, "bookings", no);
    return json({ ok: true });
  } catch (e) {
    console.error("[sgl/member] 예약 내역에서 빼기 실패", e instanceof Error ? e.name : "error");
    return fail("temporarily_unavailable", 503);
  }
}
