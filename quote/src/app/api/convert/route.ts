import { fail, handle, json } from "@/lib/api";
import { requireSession } from "@/lib/auth/access";
import { ConvertAiError, convertAiStatus, convertWithAi, type AiInput } from "@/lib/convert/ai";
import { convertWorkbook, workbookText } from "@/lib/convert/excel";
import { rateDocSchema, type RateDoc } from "@/lib/convert/rate-doc";
import { previewDoc } from "@/lib/convert/service";

const MAX_BYTES = 4 * 1024 * 1024; // 함수 본문 한도(4.5MB) 아래
const IMAGE: Record<string, "image/jpeg" | "image/png" | "image/webp" | "image/gif"> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };

/** GET — AI 변환을 쓸 수 있는지(열쇠 · 스위치). 값은 싣지 않는다 */
export const GET = handle(async () => json({ ai: await convertAiStatus() }));

/**
 * POST — 받은 자료를 변환표로 바꿔 **미리 보기만** 돌려준다(저장하지 않는다. 반영은 `/api/convert/apply`).
 * - multipart `file`: .xlsx(일자별 요금표는 규칙으로, 다른 양식은 `ai=1` 일 때 AI 로) · 이미지 · PDF(AI) · .json(변환표)
 * - JSON `{ doc }`: 변환표 그대로
 * AI 를 쓰는 변환은 로그인한 세션만 한다(연동 키로는 안 된다 — 요금이 든다).
 */
export const POST = handle(async (req: Request) => {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = await req.json().catch(() => null);
    const parsed = rateDocSchema.safeParse(body?.doc ?? body);
    if (!parsed.success) return fail("변환표의 형식이 맞지 않습니다", 422, { issues: parsed.error.issues.slice(0, 20) });
    return json({ ...(await previewDoc(parsed.data)), warnings: [], via: "json" });
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return fail("file 필드가 필요합니다");
  if (file.size > MAX_BYTES) return fail("파일이 너무 큽니다(4MB 까지). 시트나 쪽을 나눠 올려 주세요.", 413);
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  const buf = Buffer.from(await file.arrayBuffer());
  const wantAi = form.get("ai") === "1";
  let doc: RateDoc | null = null, warnings: string[] = [], via = "excel";
  if (ext === "json") {
    let raw: unknown;
    try { raw = JSON.parse(buf.toString("utf8")); } catch { return fail("JSON 파일을 읽지 못했습니다", 400); }
    const parsed = rateDocSchema.safeParse(raw);
    if (!parsed.success) return fail("변환표의 형식이 맞지 않습니다", 422, { issues: parsed.error.issues.slice(0, 20) });
    doc = parsed.data; via = "json";
  } else if (ext === "xlsx" || ext === "xlsm") {
    const r = await convertWorkbook(buf, file.name);
    doc = r.doc; warnings = r.warnings;
    if (!doc && !wantAi) return fail("이 엑셀은 ‘날짜 · 요일 · 요금’ 표가 아니라 규칙으로 바꾸지 못했습니다. AI 변환을 쓰거나 변환표(JSON)로 넣어 주세요.", 422, { warnings, needsAi: true });
  } else if (!(ext in IMAGE) && ext !== "pdf") return fail("엑셀(.xlsx) · 이미지(jpg · png · webp) · PDF · 변환표(.json)만 받습니다", 415);
  if (!doc) {
    await requireSession("AI 변환은");
    const input: AiInput = ext in IMAGE ? { kind: "image", mediaType: IMAGE[ext], base64: buf.toString("base64") } : ext === "pdf" ? { kind: "pdf", base64: buf.toString("base64") } : { kind: "text", text: await workbookText(buf) };
    try { doc = await convertWithAi(input, file.name); } catch (e) { if (e instanceof ConvertAiError) return fail(e.message, 409, { needsAi: true }); throw e; }
    via = "ai"; warnings = ["AI 가 옮긴 값입니다 — 반영하기 전에 원본과 금액을 맞춰 보세요."];
  }
  return json({ ...(await previewDoc(doc)), warnings, via });
});
