import { json, parseBody } from "@/lib/api";
import { payLines } from "@/lib/settlements/service";
import { settlementPaySchema } from "@/lib/schemas";
import { currentActor } from "@/lib/auth/access";
import { guard } from "../guard";

/**
 * 여러 정산의 지급 항목을 한 번에 지급요청·지급완료·미지급으로 바꾼다(지급 내역 화면).
 * 마감된 정산의 줄(`skipped`)과 지출결의서에 묶인 줄(`linked` · `linkedCodes` · `linkedReason`)은 건너뛴다.
 * 묶인 줄뿐이라 한 줄도 바꾸지 못했으면 409 + 이유. 묶인 줄의 지급 상태는 지출결의서(`/api/expenses/status`)로만 바꾼다.
 * 지급완료로 바꾸거나 지급완료를 되돌리는 일은 관리자만(`line.pay`): 권한 없이 지급완료로 바꾸면 403,
 * 미지급·지급요청으로 바꿀 때 이미 지급완료인 줄은 건너뛰고(`denied` · `deniedReason`) 그 때문에 한 줄도 바꾸지 못했으면 403.
 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, settlementPaySchema);
  if ("error" in r) return r.error;
  return json(await payLines(r.data.lines, { payStatus: r.data.payStatus, date: r.data.date }, { actor: await currentActor() }));
});
