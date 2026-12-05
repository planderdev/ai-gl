import { fail, handle } from "@/lib/api";
import { buildPartnerStatement } from "@/lib/partners/excel";
import { listPartners } from "@/lib/partners/service";
import { listSettlements } from "@/lib/settlements/service";
import { todayKst } from "@/lib/crawler/airseoul";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** 거래처 지급 명세서 엑셀. ?name=거래처명&from=&to=&open=1(지급 전 항목만) */
export const GET = handle(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const name = (q.get("name") ?? "").trim();
  if (!name) return fail("거래처 이름(name)이 필요합니다.");
  const from = DAY.test(q.get("from") ?? "") ? q.get("from")! : undefined, to = DAY.test(q.get("to") ?? "") ? q.get("to")! : undefined;
  const [settlements, partners] = await Promise.all([listSettlements(), listPartners()]);
  const buf = await buildPartnerStatement(name, settlements, partners.find((p) => p.name === name), { from, to, openOnly: q.get("open") === "1" });
  const file = `${todayKst().slice(2).replace(/-/g, "")} 지급 명세서 ${name.replace(/[\\/:*?"<>|]/g, " ")}.xlsx`;
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file)}`, "Cache-Control": "no-store" } });
});
