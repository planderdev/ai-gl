import { json, parseBody } from "@/lib/api";
import { setVoucherStatus } from "@/lib/expenses/service";
import { voucherStatusSchema } from "@/lib/schemas";
import { currentActor } from "@/lib/auth/access";
import { guard } from "../guard";

/** 여러 결의서를 한 번에 결재상신·결재완료·결재취소·반려·지급처리·지급취소. 결재완료·결재취소·지급처리·지급취소는 관리자만 한다(아니면 403) */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, voucherStatusSchema);
  if ("error" in r) return r.error;
  return json(await setVoucherStatus(r.data.ids, r.data.action, await currentActor(), r.data.date));
});
