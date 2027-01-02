/**
 * 고객 사이트의 개인정보처리방침(`/sgl/privacy`). 글은 회사(에스지엘)가 정하는 문서라 **코드에 기본 문장을 두지 않는다**:
 * 설정 › 고객 사이트 › 개인정보처리방침에 붙여 넣은 글(`privacy_policy_text`)을 그대로 보여 주고, 비어 있으면 화면과 푸터 링크가 닫힌다.
 * 글에는 회사 이름 · 수탁자 · 연락처가 들어가므로 화면 틀(머리줄 · 푸터)에는 ‘있는가’만 넘기고(`SglConfig.privacy`) 글은 처리방침 화면만 읽는다.
 */
type Raw = Record<string, unknown>;

export const PRIVACY_TEXT_FIELD = "privacy_policy_text";
export const PRIVACY_DATE_FIELD = "privacy_policy_effective_date";
/** 이 두 칸을 **바꾸는** 저장은 관리자와 관리자가 열어 준 계정만 한다(권한 `privacy.manage` — `/api/cms/settings`) */
export const PRIVACY_FIELDS = [PRIVACY_TEXT_FIELD, PRIVACY_DATE_FIELD] as const;
/**
 * 처리방침 칸의 값이 지금 저장된 값과 같은가(권한 검사용). 비어 있음(없음 · "")과 줄바꿈 표기(\r\n)만 같은 것으로 본다 —
 * 알림 설정의 `sameSetting` 은 빈 줄 · 줄 앞뒤 공백을 무시해서 쓰지 않는다(이 글은 빈 줄이 문단을 나눈다: 빈 줄만 바꿔도 고객 화면이 달라진다).
 */
export function samePrivacyValue(a: unknown, b: unknown): boolean {
  const norm = (v: unknown) => (v == null ? "" : typeof v === "string" ? v.replace(/\r\n?/g, "\n") : JSON.stringify(v));
  return norm(a) === norm(b);
}
/** 저장할 수 있는 글의 길이(자). 처리방침 전문은 보통 수천~수만 자다 — 잘못 붙여 넣은 큰 글이 설정 문서를 키우지 않게 막는다 */
export const PRIVACY_TEXT_MAX = 100_000;
/** 시행일은 글자 그대로 보여 주는 한 줄이다(예: 2027-01-05) */
export const PRIVACY_DATE_MAX = 40;

/** 설정에 적힌 처리방침 글. 줄바꿈을 `\n` 으로 맞추고 앞뒤 빈 줄을 뗀다. 없으면 "" */
export function privacyText(s: Raw): string {
  const v = s[PRIVACY_TEXT_FIELD];
  return typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim().slice(0, PRIVACY_TEXT_MAX) : "";
}
/** 처리방침 글이 있는가 — 화면과 푸터 링크를 여는 조건 */
export const hasPrivacy = (s: Raw) => privacyText(s) !== "";
export function privacyDate(s: Raw): string {
  const v = s[PRIVACY_DATE_FIELD];
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, PRIVACY_DATE_MAX) : "";
}
/** 설정 저장 API 가 쓴다: 저장할 수 없는 값이면 이유를, 괜찮으면 null */
export function privacyTextProblem(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string") return "개인정보처리방침은 글로 적어 주세요.";
  if (v.length > PRIVACY_TEXT_MAX) return `개인정보처리방침 글이 너무 깁니다(${v.length.toLocaleString("ko-KR")}자). ${PRIVACY_TEXT_MAX.toLocaleString("ko-KR")}자까지 넣을 수 있습니다.`;
  return null;
}
/** 시행일도 같은 자리에서 검사한다(화면은 어차피 잘라 보여 주지만, 도움말의 ‘40자까지’와 저장되는 값이 어긋나지 않게) */
export function privacyDateProblem(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (typeof v !== "string") return "시행일은 글로 적어 주세요.";
  if (v.trim().length > PRIVACY_DATE_MAX) return `시행일이 너무 깁니다. ${PRIVACY_DATE_MAX}자까지 적을 수 있습니다.`;
  return null;
}

/**
 * 글을 화면에 그릴 덩어리로 나눈다. 서식은 네 가지뿐이다(화면은 이 덩어리를 React 요소로만 그린다 — HTML 로 넣지 않는다):
 * - 줄 맨 앞의 `# ` = 큰 제목, `## ` = 작은 제목
 * - 줄 맨 앞의 `- ` = 목록(이어진 줄끼리 한 목록)
 * - 빈 줄 = 문단 나눔, 문단 안의 줄바꿈은 그대로 줄바꿈
 * 그 밖의 글자(`<script>` 같은 HTML 포함)는 모두 글자 그대로 남는다. 링크 자동 변환 · 표는 없다.
 * 큰 제목(`# `)이 하나도 없는 글은 작은 제목을 한 단계 올려 그린다(화면 제목 h1 다음에 h3 가 바로 오지 않게 — 화면 읽기 프로그램의 제목 탐색).
 */
export type PolicyBlock = { kind: "h2" | "h3"; text: string } | { kind: "p"; lines: string[] } | { kind: "ul"; items: string[] };
export function parsePolicy(text: string): PolicyBlock[] {
  const out: PolicyBlock[] = [];
  let open: Extract<PolicyBlock, { kind: "p" | "ul" }> | null = null; // 이어 붙일 수 있는 마지막 문단 · 목록
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { open = null; continue; }
    const head = /^(#{1,2})\s+(.+)$/.exec(line);
    if (head) { out.push({ kind: head[1].length === 1 ? "h2" : "h3", text: head[2] }); open = null; continue; }
    const item = /^-\s+(.+)$/.exec(line);
    if (item) {
      if (open?.kind === "ul") open.items.push(item[1]);
      else out.push((open = { kind: "ul", items: [item[1]] }));
      continue;
    }
    if (open?.kind === "p") open.lines.push(line);
    else out.push((open = { kind: "p", lines: [line] }));
  }
  if (!out.some((b) => b.kind === "h2")) for (const b of out) if (b.kind === "h3") b.kind = "h2";
  return out;
}
