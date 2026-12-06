import { json, parseBody } from "@/lib/api";
import { createDeposits, listDeposits, skippedDuplicateNote } from "@/lib/deposits/service";
import { depositCreateSchema } from "@/lib/schemas";
import { blank, guard, userName } from "../expenses/guard";

export const GET = guard(async () => json({ items: await listDeposits() }));
/**
 * 은행 입금 등록(여러 건 한 번에). 입금일 · 입금자 · 금액이 같은 입금이 이미 있는 줄(같이 보낸 앞줄과 같은 줄 포함)은 중복이다.
 * 중복인 줄은 `allowDuplicate: true` 를 표시한 것만 넣고 나머지는 건너뛴다 → `{ created, skipped, skippedReason? }`.
 * 중복 때문에 한 건도 넣지 못했으면 409 + 이유 + `duplicate`(한 줄이면 같은 입금의 건수) — `guard` 가 돌려준다.
 */
export const POST = guard(async (req: Request) => {
  const r = await parseBody(req, depositCreateSchema);
  if ("error" in r) return r.error;
  const all = r.data.allowDuplicate === true;
  const { items, skipped } = await createDeposits(r.data.rows.map(({ date, depositor, amount, allowDuplicate, ...rest }) => ({ date, depositor, amount, allowDuplicate: all || allowDuplicate === true, ...blank(rest) })), await userName());
  return json({ created: items.length, skipped, ...(skipped ? { skippedReason: skippedDuplicateNote(skipped) } : {}) }, { status: 201 });
});
