import Link from "next/link";
import CodeBoard from "@/components/CodeBoard";
import PageHead from "@/components/PageHead";
import { CODE_MAX, CODE_SLOTS, SLOT_LABEL, type CodeSlot } from "@/lib/products/codes";
import { codeBoard } from "@/lib/products/codes-service";

export const dynamic = "force-dynamic";

/**
 * 기초데이터 · 상품 코드: 국가 → 지역 → 호텔 → 골프장 → 이동(차량) 순서로 코드를 등록하고, 그 코드로 만든 원가표별 상품 코드를 본다(2026-12-08 회의).
 * ?region= 으로 한 지역의 호텔 · 골프장 · 이동과 상품 코드만 본다. 단가(금액)는 싣지 않는다.
 */
export default async function ProductCodesPage({ searchParams }: PageProps<"/mng/products/codes">) {
  const sp = await searchParams;
  const data = await codeBoard();
  const want = typeof sp?.region === "string" ? sp.region : "";
  const region = data.regions.some((r) => r.name === want) ? want : "";
  const items = [...data.hotels, ...data.courses, ...data.vehicles];
  const done = data.products.filter((p) => p.code.complete).length;
  const source: Record<CodeSlot, string> = {
    region: "지역 관리의 지역 코드",
    air: `원가표의 항공사 코드 · 현지착은 ${data.rule.noAir}`,
    hotel: `호텔 코드 · 없으면 ${data.rule.noHotel}`,
    golf: `골프장 코드 · 없으면 ${data.rule.noGolf}`,
    vehicle: `차량 규칙 코드 · 없으면 ${data.rule.noVehicle}`,
  };
  return (
    <>
      <PageHead
        crumb="상품/행사 › 기초데이터"
        title="기초데이터 · 상품 코드"
        desc={<>상품 코드는 <b>지역 → 항공 → 호텔 → 골프장 → 이동(렌터카)</b> 순서로, 등록해 둔 기초데이터의 코드를 이어 붙여 자동으로 만듭니다. 국가 → 지역 → 호텔 → 골프장 → 이동 순서로 코드를 적어 두면 원가표를 만들 때 코드가 저절로 붙습니다.</>}
        stats={[
          { label: "지역 코드", value: `${data.regions.filter((r) => r.code).length} / ${data.regions.length}` },
          { label: "호텔 · 골프장 · 이동 코드", value: `${items.filter((x) => x.code).length} / ${items.length}` },
          { label: "상품 코드 완성", value: `${done} / ${data.products.length}` },
        ]}
        actions={<>
          <Link href="/mng/cms/settings/product-code" className="admin-btn admin-btn--light"><i className="ri-settings-3-line" /> 빈 자리 표기 설정</Link>
          <Link href="/mng/products" className="admin-btn admin-btn--light"><i className="ri-node-tree" /> 상품 구조</Link>
        </>}
      />
      <section className="admin-card">
        <div className="admin-card__head"><h2>코드 규칙</h2><span className="admin-card__desc">전체 길이는 {CODE_MAX}자 안팎이 기준입니다(넘어도 막지 않고 표시만 합니다)</span></div>
        <div className="admin-card__body space-y-3">
          <ol className="grid gap-2 md:grid-cols-5">
            {CODE_SLOTS.map((slot, i) => (
              <li key={slot} className="rounded-xl border border-[var(--admin-border)] p-3">
                <span className="block text-xs font-bold text-[var(--admin-primary)]">{i + 1}번째 자리</span>
                <span className="block text-[15px] font-extrabold text-[var(--admin-text-strong)]">{SLOT_LABEL[slot]}</span>
                <span className="mt-0.5 block text-xs text-[var(--admin-text-muted)]">{source[slot]}</span>
              </li>
            ))}
          </ol>
          <ul className="list-disc space-y-1 pl-5 text-sm text-[var(--admin-text-muted)]">
            <li>코드는 손으로 적지 않습니다. 원가표에서 고른 지역 · 항공사 · 호텔 · 골프장 · 차량의 코드로 만들어지고, 기초 코드를 고치면 그 코드를 쓰는 상품 코드도 함께 바뀝니다.</li>
            <li>옵션(박수 · 홀수 · 기타 원가)은 코드에 넣지 않습니다. 구성이 같은 원가표는 코드가 같습니다.</li>
            <li>호텔을 나눠 묵거나 골프장이 여러 곳이면 <b>첫 호텔 · 첫 라운드의 골프장</b> 코드가 들어갑니다.</li>
            <li>코드를 아직 적지 않은 자리는 <span className="rounded bg-[var(--admin-warning-soft)] px-1 font-mono font-bold text-[var(--admin-warning)]">??</span> 로 보이고 그 상품 코드는 ‘미완성’으로 표시됩니다.</li>
          </ul>
        </div>
      </section>
      <CodeBoard data={data} region={region} />
    </>
  );
}
