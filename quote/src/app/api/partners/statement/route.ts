import { fail, handle } from "@/lib/api";
import { buildPartnerStatement, buildPartnerStatementForSend } from "@/lib/partners/excel";
import { listPartners, NO_SUPPLIER } from "@/lib/partners/service";
import { listSettlements } from "@/lib/settlements/service";
import { loadConfig } from "@/lib/sgl/catalog";
import { todayKst } from "@/lib/crawler/airseoul";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/**
 * 거래처 지급 명세서 엑셀. ?name=거래처명&from=&to=&open=1(지급 전 항목만)&for=partner
 * - `for=partner`: **거래처 전달용** — 거래처에 보내 거래처 청구서와 맞춰 보는 명세서. 환율 · 원화 환산 · 비고 · 내부 여행상품 이름을 싣지 않는다.
 * - 그 밖(기본): **내부 확인용** — 송금 전에 우리 쪽에서 맞춰 보는 명세서. 거래처에 보내지 않는다.
 */
export const GET = handle(async (req: Request) => {
  const q = new URL(req.url).searchParams;
  const name = (q.get("name") ?? "").trim();
  if (!name) return fail("거래처 이름(name)이 필요합니다.");
  const from = DAY.test(q.get("from") ?? "") ? q.get("from")! : undefined, to = DAY.test(q.get("to") ?? "") ? q.get("to")! : undefined;
  const forPartner = q.get("for") === "partner", openOnly = q.get("open") === "1", today = todayKst();
  if (forPartner && name === NO_SUPPLIER) return fail("지출거래처를 적지 않은 줄은 거래처 전달용 명세서로 만들 수 없습니다. 정산 상세에서 거래처를 먼저 적으세요.");
  let buf: Buffer;
  if (forPartner) {
    const [settlements, cfg] = await Promise.all([listSettlements(), loadConfig()]);
    buf = await buildPartnerStatementForSend(name, settlements, { company: cfg.company, tel: cfg.tel }, { from, to, openOnly, today });
  } else {
    const [settlements, partners] = await Promise.all([listSettlements(), listPartners()]);
    buf = await buildPartnerStatement(name, settlements, partners.find((p) => p.name === name), { from, to, openOnly });
  }
  const file = `${today.slice(2).replace(/-/g, "")} 지급 명세서${forPartner ? "" : "(내부 확인용)"} ${name.replace(/[\\/:*?"<>|]/g, " ")}.xlsx`;
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file)}`, "Cache-Control": "no-store" } });
});
