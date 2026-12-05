import { json, parseBody } from "@/lib/api";
import { setStage } from "@/lib/settlements/service";
import { settlementStageSchema } from "@/lib/schemas";
import { currentActor } from "@/lib/auth/access";
import { guard } from "../guard";

/** 여러 정산을 한 번에 확정·확정취소·마감·마감취소. 정산·회계 책임자 이상(아니면 403) */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, settlementStageSchema);
  if ("error" in r) return r.error;
  return json(await setStage(r.data.ids, r.data.action, await currentActor()));
});
