import { json, parseBody } from "@/lib/api";
import { payLines } from "@/lib/settlements/service";
import { settlementPaySchema } from "@/lib/schemas";
import { guard } from "../guard";

/** 여러 정산의 지급 항목을 한 번에 지급요청·지급완료·미지급으로 바꾼다 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, settlementPaySchema);
  if ("error" in r) return r.error;
  return json(await payLines(r.data.lines, { payStatus: r.data.payStatus, date: r.data.date }));
});
