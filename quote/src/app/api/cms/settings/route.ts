import { fail, handle, json } from "@/lib/api";
import { currentActor } from "@/lib/auth/access";
import { assertCan } from "@/lib/auth/roles";
import { getSiteSettings, saveSiteSettings } from "@/lib/cms/service";
import { AGENT_SETTING_PREFIX } from "@/lib/agent/labels";
import { NOTIFY_SETTING_PREFIX, sameSetting } from "@/lib/notify/labels";
import { cancelTableProblem } from "@/lib/sgl/cancel";
import { PRIVACY_DATE_FIELD, PRIVACY_FIELDS, PRIVACY_TEXT_FIELD, privacyDateProblem, privacyTextProblem, samePrivacyValue } from "@/lib/sgl/privacy";
import { blankProblem, cleanCode, CODE_SETTING_PREFIX } from "@/lib/products/codes";
import { PLUUUG_RETENTION_FIELD, PLUUUG_RETENTION_MAX, PLUUUG_RETENTION_MIN, retentionMonthsOf } from "@/lib/customers/pluuug";

export const GET = handle(async () => json(await getSiteSettings()));
/**
 * 보낸 칸만 덮어쓴다. 취소 수수료 표(`cancel_fee_table`)는 형식이 틀린 줄이 있으면 저장하지 않고 400 과 이유를 돌려준다.
 * 상품 코드의 빈 자리 표기(`pcode_*`)도 형식이 틀리면 400 과 이유를 돌려준다.
 * 알림 설정(`alimtalk_*`)을 **바꾸는** 저장은 관리자만 한다(권한 `notify.manage` — 2026-12-08 사용자 결정). 값이 지금과 같으면 막지 않는다.
 * 에이전트 설정(`agent_*`)을 바꾸는 저장도 관리자만 한다(권한 `agent.manage` — 고객 정보가 AI 로 나가는 범위를 정하는 칸이다).
 * 플러그 문의 보유 기간(`pluuug_retention_months`)은 비우거나 1~120 사이의 정수만 받는다(틀린 값이 저장돼 가져오기가 까닭 없이 잠기지 않게).
 * 개인정보처리방침 글 · 시행일(`privacy_policy_text` · `privacy_policy_effective_date`)은 글자만, 정해 둔 길이까지 받는다.
 * 이 두 칸을 **바꾸는** 저장은 관리자와 관리자가 열어 준 계정만 한다(권한 `privacy.manage` — 2027-01-02 사용자 결정). 값이 지금과 같으면 막지 않는다
 * (설정 화면이 같은 묶음의 다른 칸과 함께 보내도 다른 칸의 저장은 된다). 관리자 지정 전에는 모든 계정이 한다.
 */
export const PUT = handle(async (req: Request) => {
  const patch = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return fail("invalid_json", 400);
  if ("cancel_fee_table" in patch) {
    const problem = cancelTableProblem(patch.cancel_fee_table);
    if (problem) return fail(problem, 400);
  }
  if (PRIVACY_TEXT_FIELD in patch) {
    const problem = privacyTextProblem(patch[PRIVACY_TEXT_FIELD]);
    if (problem) return fail(problem, 400);
  }
  if (PRIVACY_DATE_FIELD in patch) {
    const problem = privacyDateProblem(patch[PRIVACY_DATE_FIELD]);
    if (problem) return fail(problem, 400);
  }
  // 상품 코드의 빈 자리 표기(`pcode_*`)는 영문 · 숫자 1~4자만 받고 대문자로 맞춰 저장한다(빈 값 = 기본값)
  for (const k of Object.keys(patch).filter((x) => x.startsWith(CODE_SETTING_PREFIX))) {
    const problem = blankProblem(patch[k]);
    if (problem) return fail(problem, 400);
    patch[k] = cleanCode(patch[k]);
  }
  if (PLUUUG_RETENTION_FIELD in patch) {
    const v = patch[PLUUUG_RETENTION_FIELD];
    const empty = v == null || (typeof v === "string" && !v.trim());
    if (!empty && retentionMonthsOf(v) === null) return fail(`플러그 문의 보유 기간은 ${PLUUUG_RETENTION_MIN}~${PLUUUG_RETENTION_MAX} 사이의 개월 수(정수)로 적어 주세요. 1년이면 12입니다. 정해지지 않았으면 비워 두세요.`, 400);
    patch[PLUUUG_RETENTION_FIELD] = empty ? "" : retentionMonthsOf(v);
  }
  const notifyKeys = Object.keys(patch).filter((k) => k.startsWith(NOTIFY_SETTING_PREFIX));
  if (notifyKeys.length) {
    const cur = await getSiteSettings();
    if (notifyKeys.some((k) => !sameSetting(cur[k], patch[k]))) assertCan(await currentActor(), "notify.manage");
  }
  const agentKeys = Object.keys(patch).filter((k) => k.startsWith(AGENT_SETTING_PREFIX));
  if (agentKeys.length) {
    const cur = await getSiteSettings();
    if (agentKeys.some((k) => !sameSetting(cur[k], patch[k]))) assertCan(await currentActor(), "agent.manage");
  }
  const privacyKeys = PRIVACY_FIELDS.filter((k) => k in patch);
  if (privacyKeys.length) {
    const cur = await getSiteSettings();
    // 값이 그대로인 칸은 저장에서 뺀다(권한 없는 계정의 저장이 줄바꿈 표기만 다른 같은 글로 저장된 글을 다시 쓰지 않게)
    for (const k of privacyKeys) if (samePrivacyValue(cur[k], patch[k])) delete patch[k];
    if (privacyKeys.some((k) => k in patch)) assertCan(await currentActor(), "privacy.manage");
  }
  return json(await saveSiteSettings(patch));
});
