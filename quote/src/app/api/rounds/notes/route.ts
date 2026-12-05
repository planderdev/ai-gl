import { handle, json, parseBody } from "@/lib/api";
import { currentUser, displayName } from "@/lib/auth/session";
import { roundNoteSchema } from "@/lib/schemas";
import { saveRoundNote } from "@/lib/trips/rounds";

/** 라운딩 한 건의 티오프 시간·메모 저장 */
export const PUT = handle(async (req: Request) => {
  const r = await parseBody(req, roundNoteSchema);
  if ("error" in r) return r.error;
  const user = await currentUser();
  return json({ note: await saveRoundNote(r.data.id, { teeOff: r.data.teeOff, memo: r.data.memo }, displayName(user?.name ?? "")) });
});
