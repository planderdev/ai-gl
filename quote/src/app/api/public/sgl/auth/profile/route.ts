import { fail, json } from "@/lib/api";
import { currentMember, sameOrigin, updateProfile } from "@/lib/members/service";
import { memberProfileSchema } from "@/lib/schemas";
import { memberAccess } from "@/lib/sgl/access";
import { readPublicBody } from "@/lib/sgl/public-api";

/** 내 정보(이름 · 휴대폰 번호) 수정. 로그인한 회원 자신의 기록만 고친다 — 등급 · 상태는 관리자 화면에서만 바뀐다 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const r = await readPublicBody(req, memberProfileSchema, "sgl-member-profile", 20, async () => (await memberAccess()).allowed);
  if ("error" in r) return r.error;
  const me = await currentMember();
  if (!me) return fail("unauthorized", 401, { message: "로그인이 풀렸어요. 다시 로그인해 주세요." });
  try {
    await updateProfile(me, r.data);
    return json({ ok: true });
  } catch (e) {
    console.error("[sgl/member] 내 정보 저장 실패", e instanceof Error ? e.name : "error");
    return fail("temporarily_unavailable", 503);
  }
}
