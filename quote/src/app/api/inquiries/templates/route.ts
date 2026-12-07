import { json, parseBody } from "@/lib/api";
import { withFlow } from "@/lib/inquiries/flow-api";
import { listTemplates, saveTemplate } from "@/lib/inquiries/flow-service";
import { itineraryTemplateSchema } from "@/lib/schemas";

/** 일정표 양식(‘기존 일정 불러오기’): 목록 / 저장(id 를 주면 그 양식을 고친다) */
export const GET = withFlow(async () => json({ items: await listTemplates() }));
export const POST = withFlow(async (req: Request) => {
  const r = await parseBody(req, itineraryTemplateSchema);
  if ("error" in r) return r.error;
  await saveTemplate(r.data);
  return json({ items: await listTemplates() }, { status: 201 });
});
