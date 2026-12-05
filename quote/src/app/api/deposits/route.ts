import { json, parseBody } from "@/lib/api";
import { createDeposits, listDeposits } from "@/lib/deposits/service";
import { depositCreateSchema } from "@/lib/schemas";
import { blank, guard, userName } from "../expenses/guard";

export const GET = guard(async () => json({ items: await listDeposits() }));
/** 은행 입금 등록(여러 건 한 번에) */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, depositCreateSchema);
  if ("error" in r) return r.error;
  const items = await createDeposits(r.data.rows.map(({ date, depositor, amount, ...rest }) => ({ date, depositor, amount, ...blank(rest) })), await userName());
  return json({ created: items.length }, { status: 201 });
});
