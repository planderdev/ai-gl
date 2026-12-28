/**
 * 업무 에이전트 — AI 채팅의 설정 · 화면과 서버가 주고받는 모양(순수, 클라이언트에서도 쓴다).
 * 열쇠(API 키)는 여기 두지 않는다(환경 변수로만 읽는다 — `llm.ts`).
 */
/** 에이전트 설정 칸의 이름 앞머리(`cms-settings`). 이 칸을 바꾸는 저장은 관리자만 한다(`agent.manage` — `/api/cms/settings`) */
export const AGENT_SETTING_PREFIX = "agent_";
export const AGENT_DAILY_DEFAULT = 300, AGENT_DAILY_LIMIT = 5000;
export interface AgentSettings { chatOn: boolean; sendText: boolean; dailyMax: number }
const on = (v: unknown) => v === true || v === 1 || v === "1" || v === "true";
export function agentSettings(s: Record<string, unknown>): AgentSettings {
  const cap = Math.floor(Number(String(s.agent_daily_max ?? "").trim()));
  return { chatOn: on(s.agent_chat_on), sendText: on(s.agent_send_text), dailyMax: Number.isFinite(cap) && cap >= 1 && cap <= AGENT_DAILY_LIMIT ? cap : AGENT_DAILY_DEFAULT };
}
/** AI 채팅을 쓸 수 있는가. ready = 스위치가 켜져 있고 열쇠가 있다. note = 닫혀 있는 이유(화면에 그대로 보인다) */
export interface AgentStatus { on: boolean; keyed: boolean; ready: boolean; model: string; sendText: boolean; usedToday: number; dailyMax: number; note: string }

export type ActionKind = "stage" | "quote-product" | "issue-quote" | "pay-request" | "pay-paid" | "arrange" | "memo" | "new-inquiry";
export const ACTION_LABEL: Record<ActionKind, string> = { stage: "단계 넘기기", "quote-product": "여행상품으로 견적 채우기", "issue-quote": "견적서 발행", "pay-request": "결제 요청", "pay-paid": "입금 확인", arrange: "수배 체크", memo: "비고에 메모", "new-inquiry": "새 문의 등록" };
/** 승인 카드 한 장. action 은 승인할 때 서버로 그대로 보내는 값(서버가 처음부터 다시 검사한다 — 화면 · AI 가 만든 값을 믿지 않는다) */
export interface Proposal { id: string; kind: ActionKind; ref?: string; action: Record<string, unknown>; title: string; lines: string[]; warn?: string }
/** 문의 번호(Q…) → 화면에 보일 이름 · 요약. AI 에게는 번호만 주고 이름은 화면이 이 표로 붙인다 */
export interface RefInfo { id: string; name: string; summary: string }
export interface ChatTurn { role: "user" | "assistant"; text: string }
export type ChatEvent = { type: "step"; label: string } | { type: "final"; text: string; proposals: Proposal[]; refs: Record<string, RefInfo>; note?: string } | { type: "error"; message: string };
export const CHAT_MAX_TURNS = 30, CHAT_MAX_CHARS = 4000;
/** AI 로 나가는 글에서 전화번호 · 이메일 모양을 가린다(담당자가 채팅에 적은 글 · 문의 내용 · 비고) */
export const scrubContacts = (t: string) => t.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[이메일]").replace(/(?:\+?82[-\s.]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, "[전화번호]").replace(/\b0\d{1,2}[-\s.]\d{3,4}[-\s.]\d{4}\b/g, "[전화번호]");
/** 문의 번호 모양(채팅 글에서 찾아 링크로 바꾼다) */
export const REF_PATTERN = /\[?(Q[0-9A-F]{6})\]?/g;
