import { createHash } from "node:crypto";
import { collectionById } from "@/lib/cms/schema";
import { listItems, nowLocal } from "@/lib/cms/service";
import type { VipApplyInput } from "@/lib/schemas";
import { recordCollection } from "@/lib/store/collection";
import type { VipApplication, VipBenefit } from "@/types";
import { formatPhone, parseKst, VIP_ANNOUNCED_BENEFITS, VIP_CONSENT_VERSION } from "./config";

/**
 * VIP 가입 신청 접수. 번호당 한 건이고, 응답은 늘 같은 성공이라 어떤 번호가 신청했는지 외부에서 알 수 없다.
 * 이미 사전신청한 번호면 새 줄을 만들지 않고 그 기록에 **가입 신청한 때**를 적고 상태를 ‘신규’로 되돌린다 —
 * 첫 건만 남기면 사전신청자의 가입 신청이 담당자에게 보이지 않는다. 이름 · 관심 여행지 · 메모와 첫 동의 기록은 그대로 둔다.
 */
export async function submitVipApplication(input: VipApplyInput) {
  const at = nowLocal();
  const item: VipApplication = {
    id: createHash("sha256").update(`sgl-vip:${input.phone}`).digest("hex").slice(0, 24),
    name: input.name, phone: formatPhone(input.phone), instagram: input.instagram, regions: input.regions, used_sgl_before: input.usedBefore, status: "new",
    marketing_consent: input.marketingConsent, privacy_consent_at: at, marketing_consent_at: input.marketingConsent ? at : "", consent_version: VIP_CONSENT_VERSION,
    join_applied_at: at, join_consent_version: VIP_CONSENT_VERSION,
    utm_source: input.utm_source, utm_medium: input.utm_medium, utm_campaign: input.utm_campaign, utm_content: input.utm_content, referrer: input.referrer,
    created_at: at, updated_at: at,
  };
  const store = recordCollection<VipApplication>("cms-vip-applications");
  if (await store.createIfAbsent(item)) return;
  const prev = await store.get(item.id);
  if (!prev) throw new Error("이미 있는 신청을 읽지 못했습니다"); // 접수된 척하지 않는다 → 화면이 다시 시도하라고 알린다
  if (!takesJoin(prev)) return;
  const marketing = input.marketingConsent && !prev.marketing_consent ? { marketing_consent: true, marketing_consent_at: at } : {}; // 켠 동의만 더한다(철회는 고객센터)
  await store.upsert({ ...prev, ...marketing, status: "new", join_applied_at: at, join_consent_version: VIP_CONSENT_VERSION, updated_at: at });
}

/** 가입 신청을 더 적을 기록인가: 가입을 마쳤거나 이미 가입 신청이 들어와 있으면 그대로 둔다(취소했던 신청은 다시 받는다) */
const takesJoin = (prev: VipApplication) => prev.status === "cancelled" || (prev.status !== "joined" && !prev.join_applied_at);

/**
 * 공개 시각이 지난 혜택과, 공개 예정으로 등록된 혜택 중 가장 이른 공개 시각.
 * 공개 전 혜택은 시각만 넘기므로 내용이 HTML·RSC 페이로드에 실리지 않는다.
 */
export async function loadVipBenefits(now: number): Promise<{ revealed: VipBenefit[]; scheduledAt: number | null }> {
  let all = VIP_ANNOUNCED_BENEFITS;
  try { all = (await listItems(collectionById("vip-benefits")!)) as unknown as VipBenefit[]; }
  catch (e) { console.error("[sgl-vip] 혜택 목록을 읽지 못해 릴스로 공개된 혜택만 표시합니다", e); }
  const live = all.filter((b) => b.status === "publish");
  const upcoming = live.map((b) => parseKst(b.reveal_at)).filter((t) => t > now);
  return {
    revealed: live.filter((b) => parseKst(b.reveal_at) <= now).sort((a, b) => a.sort_order - b.sort_order),
    scheduledAt: upcoming.length ? Math.min(...upcoming) : null,
  };
}
