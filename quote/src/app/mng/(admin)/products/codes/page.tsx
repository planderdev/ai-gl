import Link from "next/link";
import CodeBoard from "@/components/CodeBoard";
import PageHead from "@/components/PageHead";
import { CODE_MAX, CODE_SLOTS, SLOT_LABEL, validCode, type CodeSlot } from "@/lib/products/codes";
import { codeBoard } from "@/lib/products/codes-service";

export const dynamic = "force-dynamic";

/**
 * 기초데이터 · 상품 코드: 국가 → 지역 → 호텔 → 골프장 → 이동(차량) 순서로 코드를 등록하고, 그 코드로 만든 여행상품별 상품 코드를 본다(2026-12-08 회의).
 * ?region= 으로 한 지역의 호텔 · 골프장 · 이동과 상품 코드만 본다. 원가표(금액)는 싣지 않는다.
 */
export default async function ProductCodesPage({ searchParams }: PageProps<"/mng/products/codes">) {
  const sp = await searchParams;
  const data = await codeBoard();
  const want = typeof sp?.region === "string" ? sp.region : "";
  const region = data.regions.some((r) => r.name === want) ? want : "";
  const items = [...data.hotels, ...data.courses, ...data.vehicles];
  const done = data.products.filter((p) => p.code.complete).length;
  const source: Record<CodeSlot, string> = {
    region: "지역 관리의 지역 코드 · 영문 3자",
    air: `여행상품의 항공사 코드 2자 · 현지착은 ${data.rule.noAir}`,
    hotel: `호텔 코드 2자 + 박수 2자리 · 없으면 ${data.rule.noHotel}`,
    golf: `골프장 코드 2자 · 없으면 ${data.rule.noGolf}`,
    vehicle: `차량 규칙 코드 2자 · 없으면 ${data.rule.noVehicle}`,
  };
  const example: Record<CodeSlot, string> = { region: "TAK", air: "RS", hotel: "SK03", golf: "SG", vehicle: "MV" };
  return (
    <>
      <PageHead
        crumb="상품/행사 › 기초데이터"
        title="기초데이터 · 상품 코드"
        desc={<>상품 코드는 <b>항공(현지착) → 지역 → 호텔 → 골프장 → 이동(차량)</b> 순서로, 등록해 둔 기초데이터의 코드를 이어 붙여 자동으로 만듭니다. 국가 → 지역 → 호텔 → 골프장 → 이동 순서로 코드를 적어 두면 여행상품을 만들 때 코드가 저절로 붙습니다.</>}
        stats={[
          { label: "지역 코드", value: `${data.regions.filter((r) => r.code).length} / ${data.regions.length}` },
          { label: "호텔 · 골프장 · 이동 코드", value: `${items.filter((x) => validCode(x.code)).length} / ${items.length}` },
          { label: "상품 코드 완성", value: `${done} / ${data.products.length}` },
        ]}
        actions={<>
          <Link href="/mng/cms/settings/product-code" className="admin-btn admin-btn--light"><i className="ri-settings-3-line" /> 빈 자리 표기 설정</Link>
          <Link href="/mng/products" className="admin-btn admin-btn--light"><i className="ri-node-tree" /> 상품 구조</Link>
        </>}
      />
      <section className="admin-card">
        <div className="admin-card__head"><h2>코드 규칙</h2><span className="admin-card__desc">항공 2 + 지역 3 + 호텔 4 + 골프장 2 + 이동 2 = {CODE_MAX}자 — 예: <b className="font-mono text-[var(--admin-text-strong)]">RSTAKSK03SGMV</b></span></div>
        <div className="admin-card__body space-y-3">
          <ol className="grid gap-2 md:grid-cols-5">
            {CODE_SLOTS.map((slot, i) => (
              <li key={slot} className="rounded-xl border border-[var(--admin-border)] p-3">
                <span className="block text-xs font-bold text-[var(--admin-primary)]">{i + 1}번째 자리</span>
                <span className="block text-[15px] font-extrabold text-[var(--admin-text-strong)]">{SLOT_LABEL[slot]}</span>
                <span className="mt-0.5 block text-xs text-[var(--admin-text-muted)]">{source[slot]}</span>
                <span className="mt-1 inline-block rounded bg-[var(--admin-surface-muted)] px-1.5 font-mono text-xs font-bold text-[var(--admin-text-strong)]">{example[slot]}</span>
              </li>
            ))}
          </ol>
          <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--admin-text-muted)]">
            <li>코드는 손으로 적지 않습니다. 여행상품에서 고른 항공사 · 지역 · 호텔 · 골프장 · 차량의 코드로 만들어지고, 기초 코드를 고치면 그 코드를 쓰는 상품 코드도 함께 바뀝니다.</li>
            <li><b>호텔 자리</b>는 호텔 코드 2자 + 박수 2자리입니다(사카이데 3박 → <b className="font-mono">SK03</b>). 호텔을 나눠 묵으면 호텔마다 <b>코드 앞글자 + 그 호텔 박수</b>를 숙박 순서대로 잇습니다(SK 2박 + JQ 1박 → <b className="font-mono">S2J1</b>).</li>
            <li><b>골프장 자리</b>는 골프장이 한 곳이면 그 코드 2자, 여러 곳이면 골프장마다 <b>코드 앞글자</b>를 라운드 순서대로 잇습니다(SH · EH · MG → <b className="font-mono">SEM</b>). 같은 골프장을 여러 번 쳐도 한 번만 들어갑니다.</li>
            <li>박수는 호텔 자리에 들어가고, 그 밖의 옵션(홀수 · 기타 원가)은 코드에 넣지 않습니다. 구성과 박수가 같은 여행상품은 코드가 같습니다.</li>
            <li>현지착은 항공 자리에 <b className="font-mono">{data.rule.noAir}</b> 표기가 들어갑니다(항공 자리는 항공사 코드와 같은 2자입니다). 호텔을 세 곳 이상 나눠 묵거나 골프장이 세 곳 이상이면 기준 길이를 넘고, 그때는 코드 옆에 글자 수가 표시됩니다(막지는 않습니다).</li>
            <li>코드를 아직 적지 않은 자리는 <span className="rounded bg-[var(--admin-warning-soft)] px-1 font-mono font-bold text-[var(--admin-warning)]">?</span> 로 보이고 그 상품 코드는 ‘미완성’으로 표시됩니다.</li>
          </ul>
        </div>
      </section>
      <CodeBoard data={data} region={region} />
    </>
  );
}
