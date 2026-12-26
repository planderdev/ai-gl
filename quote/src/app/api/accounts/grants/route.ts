import { z } from "zod";
import { fail, handle, json } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { AccountInputError, saveAccountPerms } from "@/lib/auth/accounts";

/**
 * 설정 › 계정 권한: 한 계정에 열어 줄 기능을 정한다(보낸 목록이 그 계정의 전부가 된다).
 * 로그인한 세션만 받고(연동 키로는 열리지 않는다), 지정된 관리자인지는 `saveAccountPerms` 가 본다(`access.manage`).
 * 응답에는 그 계정에 지금 열려 있는 기능의 이름만 싣는다.
 */
const body = z.object({ id: z.string().trim().min(1).max(80), perms: z.array(z.string().max(40)).max(40) });
export const PUT = handle(async (req: Request) => {
  const actor = await requireSession("계정에 기능을 열어 주는 일은");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("요청이 맞지 않습니다. 화면을 새로 고친 뒤 다시 저장하세요.", 422);
  try {
    const r = await saveAccountPerms(actor, parsed.data.id, parsed.data.perms);
    return json({ ok: true, perms: r.perms, changed: r.changed });
  } catch (e) {
    if (e instanceof AccountInputError) return fail(e.message, 400);
    throw e;
  }
});
