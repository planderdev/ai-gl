import { json, parseBody } from "@/lib/api";
import { setVoucherStatus } from "@/lib/expenses/service";
import { voucherStatusSchema } from "@/lib/schemas";
import { guard, userName } from "../guard";

/** 여러 결의서를 한 번에 결재상신·결재완료·반려·지급처리·지급취소 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, voucherStatusSchema);
  if ("error" in r) return r.error;
  return json(await setVoucherStatus(r.data.ids, r.data.action, await userName(), r.data.date));
});
