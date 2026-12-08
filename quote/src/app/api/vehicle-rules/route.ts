import { fail, handle, json, parseBody } from "@/lib/api";
import { CodeInputError, resolveCode } from "@/lib/products/codes-service";
import { vehicleRules } from "@/lib/masters/service";
import { vehicleRuleSchema } from "@/lib/schemas";
import { newId, nowIso } from "@/lib/store/collection";

export const GET = handle(async () => json({ items: (await vehicleRules().list()).sort((a, b) => a.name.localeCompare(b.name, "ko")) }));
/** POST = 생성 또는 수정(id 포함 시) */
export const POST = handle(async (req: Request) => {
  const r = await parseBody(req, vehicleRuleSchema);
  if ("error" in r) return r.error;
  // 상품 코드용 코드: 보내지 않았으면 지금 값을 지키고, 형식이 틀리면 저장하지 않는다
  let code: string | undefined;
  try { code = await resolveCode("vehicle", r.data.id, r.data.code); }
  catch (e) { if (e instanceof CodeInputError) return fail(e.message, 400); throw e; }
  const { code: _given, ...rest } = r.data; void _given;
  const item = { ...rest, ...(code ? { code } : {}), id: r.data.id ?? newId("veh"), updatedAt: nowIso() };
  await vehicleRules().upsert(item);
  return json(item, { status: 201 });
});
