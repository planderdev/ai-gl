import Anthropic from "@anthropic-ai/sdk";
import { getSiteSettings } from "@/lib/cms/service";
import { todayKst } from "@/lib/crawler/airseoul";
import { readDoc, readDocForSave, writeDoc } from "@/lib/store/collection";
import { agentSettings, type AgentStatus } from "./labels";

/**
 * 업무 에이전트의 AI 연결(서버 전용). 공식 SDK(`@anthropic-ai/sdk`)로만 부른다.
 * 열쇠는 환경 변수에서만 읽는다: `ANTHROPIC_API_KEY`, 또는 게이트웨이를 거칠 때 `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_BASE_URL`(SDK 가 직접 읽는다).
 * 열쇠 · 주소를 설정(`cms-settings`) · 응답 · 로그에 싣지 않는다. **열쇠가 없거나 스위치가 꺼져 있으면 닫혀 있다** — 그동안 AI 로 나가는 요청은 없다.
 */
export const agentModel = () => process.env.AGENT_MODEL?.trim() || "claude-opus-5-6";
export const agentEffort = (): "low" | "medium" | "high" => { const v = process.env.AGENT_EFFORT?.trim(); return v === "low" || v === "high" ? v : "medium"; };
/** 거절(안전 정책) 때 서버가 다른 모델로 이어 가게 하는 설정. `AGENT_FALLBACKS=off` 로 끈다(게이트웨이가 이 값을 받지 않을 때) */
export const agentFallbacks = () => process.env.AGENT_FALLBACKS?.trim().toLowerCase() !== "off";

function keyState(): { ok: boolean; note: string } {
  const base = process.env.ANTHROPIC_BASE_URL?.trim();
  // 시험용 주소(http://127.0.0.1 …)는 운영 빌드에서 쓰지 않는다 — 운영에서 주소를 바꾸려면 https 여야 한다
  if (base && process.env.NODE_ENV === "production" && !/^https:\/\//i.test(base)) return { ok: false, note: "ANTHROPIC_BASE_URL 이 https 주소가 아니라 쓰지 않습니다." };
  if (process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim()) return { ok: true, note: "" };
  return { ok: false, note: "AI 열쇠(환경 변수 ANTHROPIC_API_KEY)가 없습니다. 넣기 전에는 AI 채팅이 닫혀 있고, 브리핑 · 다음 할 일 · 검수는 열쇠 없이 그대로 씁니다." };
}

const g = globalThis as unknown as { __aiglAgentClient?: Anthropic };
/** 요청마다 새로 만들지 않는다. 느린 응답에 함수가 끝까지 매달리지 않게 시간 제한을 둔다 */
export const agentClient = () => (g.__aiglAgentClient ??= new Anthropic({ maxRetries: 2, timeout: 120_000 }));

interface Usage { day: string; n: number }
const NO_USAGE: Usage = { day: "", n: 0 };
const usage = () => readDoc<Usage>("agent-usage", NO_USAGE);
/** 오늘 보낸 요청 수(한도 검사용 — 사람 · 내용은 적지 않는다) */
export async function usedToday(): Promise<number> { const u = await usage(), today = todayKst(); return u.day === today ? u.n : 0; }
/** 한 번 더 센다. 지금까지 센 수를 읽지 못하면 던진다 — 1 로 되돌려 적으면 하루 한도가 풀린다(그 요청은 AI 로 나가지 않는다) */
export async function bumpUsage(): Promise<number> { const today = todayKst(), u = await readDocForSave<Usage>("agent-usage", NO_USAGE); const n = (u.day === today ? u.n : 0) + 1; await writeDoc("agent-usage", { day: today, n }); return n; }

export async function agentStatus(): Promise<AgentStatus> {
  const s = agentSettings(await getSiteSettings()), key = keyState(), used = await usedToday().catch(() => 0);
  const note = !key.ok ? key.note : !s.chatOn ? "설정 › 에이전트 설정에서 ‘AI 채팅 켜기’가 꺼져 있습니다." : used >= s.dailyMax ? `오늘 한도(${s.dailyMax}번)를 모두 썼습니다. 내일 다시 쓰거나 설정에서 한도를 올리세요.` : "";
  return { on: s.chatOn, keyed: key.ok, ready: key.ok && s.chatOn && used < s.dailyMax, model: agentModel(), sendText: s.sendText, usedToday: used, dailyMax: s.dailyMax, note };
}
