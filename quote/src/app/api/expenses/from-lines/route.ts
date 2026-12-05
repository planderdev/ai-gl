import { json, parseBody } from "@/lib/api";
import { createVouchersFromLines } from "@/lib/expenses/service";
import { voucherFromLinesSchema } from "@/lib/schemas";
import { todayKst } from "@/lib/crawler/airseoul";
import { guard, userName } from "../guard";

/** 지급 내역에서 고른 줄로 지출결의서 만들기(거래처·화폐별로 한 장) */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, voucherFromLinesSchema);
  if ("error" in r) return r.error;
  return json(await createVouchersFromLines(r.data.lines, await userName(), r.data.date ?? todayKst()), { status: 201 });
});
