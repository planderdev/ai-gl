import { EMBLEM_LABEL } from "@/app/sgl/_ui/emblems";
import { THEME_CONDITIONS } from "@/app/sgl/_ui/themes";
import type { CollectionDef } from "@/lib/cms/schema";
import { loadCatalog } from "@/lib/sgl/catalog";
import { won } from "@/lib/sgl/config";
import { resolveSection, toRule } from "@/lib/sgl/section-rules";
import { sectionChoices } from "@/lib/sgl/sections";

/**
 * 홈 주제 구역(`sgl-sections`)의 수정 화면에만 쓰는 것. 지역 · 조건 · 그림 · 상품의 선택지는 코드에 적어 두지 않고
 * 지금 자료(상품군 · 홈의 테마 조건 · 그림 아이콘)로 채운다 — 테마나 상품이 늘면 선택지도 함께 는다.
 */
export async function sectionForm(c: CollectionDef): Promise<CollectionDef> {
  const { regions, packages } = await sectionChoices();
  const more: Record<string, [string, string][]> = { region: regions, condition: THEME_CONDITIONS.map((t) => [t.key, t.label]), emblem: Object.entries(EMBLEM_LABEL), picks: packages };
  return { ...c, sections: c.sections.map((sec) => ({ ...sec, fields: sec.fields.map((f) => (more[f.name] ? { ...f, options: [...(f.options ?? []), ...more[f.name]] } : f)) })) };
}

/** 저장된 구역이 지금 홈에 놓는 상품. 고객 화면과 같은 계산(`resolveSection`)이라 여기 보이는 대로 놓인다. 판매가만 적는다(고객 화면에 나가는 값) */
export async function SectionPreview({ item }: { item: Record<string, unknown> }) {
  const rule = toRule(item);
  const { packages } = await loadCatalog();
  const { items, note } = rule ? resolveSection(rule, packages, THEME_CONDITIONS) : { items: [], note: "주제 제목이 없어 고객 화면에 놓이지 않습니다" };
  const live = item.status === "publish";
  return (
    <section className="admin-card">
      <div className="admin-card__head">
        <h3>지금 홈에 놓이는 상품</h3>
        <span className={`admin-chip ${live && items.length ? "admin-chip--success" : "admin-chip--gray"}`}>{!live ? "공개 전" : items.length ? `카드 ${items.length}개` : "보이지 않음"}</span>
      </div>
      <div className="admin-card__body space-y-2 text-sm">
        <p className="text-[var(--admin-text-muted)]">
          저장된 내용 기준입니다(아래에서 고친 값은 저장한 뒤에 반영됩니다).
          {!live && " 상태가 ‘공개’가 아니라 고객 화면에는 보이지 않습니다 — 공개하면 아래 상품이 놓입니다."}
          {live && !items.length && " 놓을 상품이 없어 이 구역은 고객 화면에서 빠져 있습니다."}
        </p>
        {items.length > 0 ? (
          <ol className="grid gap-x-6 gap-y-1 md:grid-cols-2">
            {items.map(({ pkg, sheetId }, i) => {
              const sheet = pkg.sheets.find((x) => x.id === sheetId);
              const price = (sheet ?? pkg).minPrice;
              return <li key={pkg.id} className="flex gap-2"><span className="num w-5 text-[var(--admin-text-soft)]">{i + 1}</span><span className="min-w-0 flex-1 truncate">{pkg.region} · {pkg.title}{sheet ? ` (${sheet.label})` : ""}</span><span className="num text-[var(--admin-text-muted)]">{price != null ? `${won(price)}~` : "가격 문의"}</span></li>;
            })}
          </ol>
        ) : <p className="font-bold text-[var(--admin-text-strong)]">{note}</p>}
      </div>
    </section>
  );
}
