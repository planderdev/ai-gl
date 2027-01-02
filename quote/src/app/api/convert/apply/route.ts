import { fail, handle, json, parseBody } from "@/lib/api";
import { applyBodySchema } from "@/lib/convert/rate-doc";
import { applyDoc, ConvertInputError } from "@/lib/convert/service";

/** POST { doc, choices } — 변환표를 고른 원가표 기록에 반영한다. 받은 값만 고치고 나머지(이름 · 지역 · 코드 · 다른 날의 요금)는 그대로 둔다 */
export const POST = handle(async (req: Request) => {
  const r = await parseBody(req, applyBodySchema);
  if ("error" in r) return r.error;
  try { return json({ ok: true, ...(await applyDoc(r.data.doc, r.data.choices)) }); }
  catch (e) { if (e instanceof ConvertInputError) return fail(e.message, 400); throw e; }
});
