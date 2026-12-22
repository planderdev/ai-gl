import { z } from "zod";
import { fail, handle, json } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { PluuugError, importPluuug, pluuugReady, previewPluuug } from "@/lib/customers/pluuug";
import { todayKst } from "@/lib/crawler/airseoul";

/**
 * 플러그(Pluuug)의 문의 고객을 고객 목록으로 가져오기. 로그인한 계정만(연동 키로는 열리지 않는다).
 * - preview: 가져오면 어떻게 되는지 세어 본다(쓰지 않는다). import: 고객 목록에 넣는다.
 * - 읽을 폴더는 서버가 정한다(요청으로 받지 않는다). 응답에는 건수와 폴더 이름만 싣는다(이름 · 연락처 없음).
 */
const body = z.object({ action: z.enum(["preview", "import"]) });
export const maxDuration = 300;
export const POST = handle(async (req: Request) => {
  const actor = await requireSession("플러그에서 고객을 가져오는 일은");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("요청이 맞지 않습니다. 화면을 새로 고친 뒤 다시 눌러 주세요.", 422);
  if (!pluuugReady()) return fail("플러그 API 열쇠(환경 변수 PLUUUG_API_KEY)가 없습니다. 넣고 다시 배포한 뒤에 쓸 수 있습니다.", 409);
  try {
    const today = todayKst();
    return json({ ok: true, plan: parsed.data.action === "import" ? await importPluuug(actor, today) : await previewPluuug(today) });
  } catch (e) {
    if (e instanceof PluuugError) return fail(e.message, e.status);
    throw e;
  }
});
