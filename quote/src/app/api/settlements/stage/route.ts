import { json, parseBody } from "@/lib/api";
import { setStage } from "@/lib/settlements/service";
import { settlementStageSchema } from "@/lib/schemas";
import { guard } from "../guard";

/** 여러 정산을 한 번에 확정·확정취소·마감·마감취소 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, settlementStageSchema);
  if ("error" in r) return r.error;
  return json(await setStage(r.data.ids, r.data.action));
});
