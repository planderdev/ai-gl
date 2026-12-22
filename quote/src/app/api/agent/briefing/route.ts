import { handle, json } from "@/lib/api";
import { buildBriefing } from "@/lib/agent/briefing";

/** 업무 에이전트의 브리핑(읽기만). 첫 화면의 카드가 화면이 뜬 뒤에 따로 읽는다 — 문의 진행 기록을 모두 읽으므로 페이지 렌더링에 넣지 않는다 */
/** `?scope=active` 면 줄은 긴급 · 오늘 할 일만 싣는다(건수는 전부) */
export const GET = handle(async (req: Request) => json(await buildBriefing(undefined, new URL(req.url).searchParams.get("scope") === "active")));
