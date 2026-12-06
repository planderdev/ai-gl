import { handle, json, parseBody } from "@/lib/api";
import { currentUser, displayName } from "@/lib/auth/session";
import { todayKst } from "@/lib/crawler/airseoul";
import { roundNoteSchema } from "@/lib/schemas";
import { saveRoundNote } from "@/lib/trips/rounds";

/** 라운딩 한 건의 티오프 시간·메모·수배 상태 저장(보낸 칸만 바꾼다). 티오프·메모가 비고 미수배면 기록을 지운다 → note: null */
export const PUT = handle(async (req: Request) => {
  const r = await parseBody(req, roundNoteSchema);
  if ("error" in r) return r.error;
  const user = await currentUser();
  return json({ note: await saveRoundNote(r.data.id, { teeOff: r.data.teeOff, memo: r.data.memo, arrangeStatus: r.data.arrangeStatus }, displayName(user?.name ?? ""), todayKst()) });
});
