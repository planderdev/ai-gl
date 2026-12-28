import { collectionById } from "@/lib/cms/schema";
import { getItem, updateItem } from "@/lib/cms/service";
import { VIP_APPLICATION_COLLECTION } from "@/lib/members/vip-match";

/**
 * VIP 사전신청의 상태를 한꺼번에 바꾸기(2026-12-28 사용자 요청 “안내완료로 한꺼번에 바꾸는 단추”) — 서버 전용.
 * - 신규 → 안내완료와 그 되돌리기(안내완료 → 신규)만 한다. 저장 직전에 한 건씩 다시 읽어 **그 사이 상태가 바뀐 신청(가입완료 · 취소 등)은 건드리지 않는다**.
 * - 상태만 바꾼다. 신청자에게 메시지를 보내지 않는다.
 */
export const VIP_BULK = { contacted: { from: "new", to: "contacted" }, undo: { from: "contacted", to: "new" } } as const;
export type VipBulkAction = keyof typeof VIP_BULK;
const AT_ONCE = 10;

export async function setVipStatus(action: VipBulkAction, ids: string[]): Promise<{ changed: string[]; skipped: number; failed: number }> {
  const c = collectionById(VIP_APPLICATION_COLLECTION)!, { from, to } = VIP_BULK[action];
  const want = [...new Set(ids)], changed: string[] = [];
  let failed = 0;
  const one = async (id: string) => {
    try {
      if ((await getItem(c, id))?.status !== from) return;
      if (await updateItem(c.id, id, { status: to })) changed.push(id);
    } catch (e) { failed++; console.error("[sgl-vip] 사전신청 한 건의 상태를 바꾸지 못했습니다", e instanceof Error ? e.message : e); }
  };
  for (let i = 0; i < want.length; i += AT_ONCE) await Promise.all(want.slice(i, i + AT_ONCE).map(one));
  return { changed, skipped: want.length - changed.length - failed, failed };
}
