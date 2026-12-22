import { z } from "zod";
import { fail, handle, parseBody } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { runChat } from "@/lib/agent/chat";
import { CHAT_MAX_CHARS, CHAT_MAX_TURNS, type ChatEvent } from "@/lib/agent/labels";
import { agentStatus, bumpUsage } from "@/lib/agent/llm";
import { todayKst } from "@/lib/crawler/airseoul";

export const maxDuration = 300;
const bodySchema = z.object({
  turns: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(CHAT_MAX_CHARS * 3) })).min(1).max(CHAT_MAX_TURNS * 2),
  focus: z.string().max(200).optional(),
});
/**
 * 업무 에이전트의 AI 채팅. 로그인한 세션만 쓴다(연동 키로는 열리지 않는다). 스위치가 꺼져 있거나 열쇠가 없으면 404 — 그동안 AI 로 나가는 요청은 없다.
 * 응답은 한 줄에 하나씩 오는 JSON(진행 표시 `step` → 마지막에 `final` 또는 `error`). 대화 내용은 서버에 저장하지 않고 로그에도 남기지 않는다.
 */
export const POST = handle(async (req: Request) => {
  const actor = await requireSession("AI 채팅은");
  const status = await agentStatus();
  if (!status.ready) return fail(status.note || "AI 채팅이 닫혀 있습니다.", status.on && status.keyed ? 429 : 404);
  const r = await parseBody(req, bodySchema);
  if ("error" in r) return r.error;
  const turns = r.data.turns.slice(-CHAT_MAX_TURNS).map((t) => ({ role: t.role, text: t.text.slice(0, CHAT_MAX_CHARS) }));
  await bumpUsage();
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: ChatEvent) => { try { controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`)); } catch { /* 화면이 먼저 닫혔다 */ } };
      await runChat({ turns, actor, today: todayKst(), sendText: status.sendText, focusId: r.data.focus, emit });
      try { controller.close(); } catch { /* 이미 닫힘 */ }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
