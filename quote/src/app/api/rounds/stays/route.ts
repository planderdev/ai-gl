import { handle, json, parseBody } from "@/lib/api";
import { currentUser, displayName } from "@/lib/auth/session";
import { todayKst } from "@/lib/crawler/airseoul";
import { stayNoteSchema } from "@/lib/schemas";
import { saveStayNote } from "@/lib/trips/rounds";

/** 숙박 한 건의 메모·수배 상태 저장(보낸 칸만 바꾼다). 메모가 비고 미수배면 기록을 지운다 → note: null */
export const PUT = handle(async (req: Request) => {
  const r = await parseBody(req, stayNoteSchema);
  if ("error" in r) return r.error;
  const user = await currentUser();
  return json({ note: await saveStayNote(r.data.id, { memo: r.data.memo, arrangeStatus: r.data.arrangeStatus }, displayName(user?.name ?? ""), todayKst()) });
});
