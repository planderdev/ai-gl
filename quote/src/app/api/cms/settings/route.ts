import { fail, handle, json } from "@/lib/api";
import { getSiteSettings, saveSiteSettings } from "@/lib/cms/service";
import { cancelTableProblem } from "@/lib/sgl/cancel";

export const GET = handle(async () => json(await getSiteSettings()));
/** 보낸 칸만 덮어쓴다. 취소 수수료 표(`cancel_fee_table`)는 형식이 틀린 줄이 있으면 저장하지 않고 400 과 이유를 돌려준다 */
export const PUT = handle(async (req: Request) => {
  const patch = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return fail("invalid_json", 400);
  if ("cancel_fee_table" in patch) {
    const problem = cancelTableProblem(patch.cancel_fee_table);
    if (problem) return fail(problem, 400);
  }
  return json(await saveSiteSettings(patch));
});
