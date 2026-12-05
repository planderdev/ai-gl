import { json, parseBody } from "@/lib/api";
import { createVoucher, listVouchers } from "@/lib/expenses/service";
import { voucherCreateSchema } from "@/lib/schemas";
import { blank, guard, userName } from "./guard";

export const GET = guard(async () => json({ items: await listVouchers() }));
/** 지출결의서 작성 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, voucherCreateSchema);
  if ("error" in r) return r.error;
  const { date, payee, summary, amountKrw, ...rest } = r.data;
  return json(await createVoucher({ date, payee, summary, amountKrw, ...blank(rest) }, await userName()), { status: 201 });
});
