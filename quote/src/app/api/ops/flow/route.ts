import { handle, json } from "@/lib/api";
import { countsOf } from "@/lib/ops/flow";
import { buildOpsFlow } from "@/lib/ops/service";

/**
 * 운영 흐름의 단계별 건수(읽기만). 첫 화면의 흐름 띠가 화면이 뜬 뒤에 따로 읽는다 — 문의 진행 기록을 모두 읽으므로 페이지 렌더링에 넣지 않는다.
 * 응답에는 **건수만** 싣는다(고객 이름 · 연락처 · 할 일 문구 없음). 거래 목록은 운영 흐름 화면(`/mng/flow`)이 서버에서 그린다.
 */
export const GET = handle(async () => json(countsOf(await buildOpsFlow())));
