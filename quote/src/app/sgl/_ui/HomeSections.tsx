import type { HomeSection } from "@/lib/sgl/section-rules";
import { Emblem, isEmblem, regionEmblem, type EmblemName } from "./emblems";
import PackageCard from "./PackageCard";
import Rail from "./Rail";
import { THEME_CONDITIONS } from "./themes";

/** 그림을 고르지 않은 구역은 조건(테마)의 그림, 없으면 지역의 그림, 그것도 없으면 깃대 */
const emblemOf = (sec: HomeSection): EmblemName =>
  isEmblem(sec.emblem) ? sec.emblem : THEME_CONDITIONS.find((t) => t.key === sec.condition)?.emblem ?? (sec.region ? regionEmblem(sec.region) : "hole");

/**
 * 홈의 주제 구역 하나(사이트관리 › 홈 주제 구역): 주제(그림 · 제목 · 설명) 아래에 상품 카드를 놓는다.
 * 모양은 셋 — 가로로 넘기기(`rail`) · 남색 소개 칸 + 카드(`lead`) · 격자(`grid`). 카드는 다른 목록과 같은 `PackageCard` 다.
 */
function Section({ sec }: { sec: HomeSection }) {
  const emblem = emblemOf(sec), hid = `sec-${sec.id}-title`;
  const cards = sec.items.map(({ pkg, sheetId }) => <PackageCard key={pkg.id} pkg={pkg} pick={sheetId ? { sheetId } : undefined} />);
  if (sec.layout === "lead") return (
    <section className="sgl-sec" aria-labelledby={hid}>
      <div className="sgl-lead">
        <div className="sgl-lead__panel">
          <Emblem name={emblem} size={64} />
          <div><h2 className="sgl-h2" id={hid}>{sec.title}</h2>{sec.sub && <p>{sec.sub}</p>}</div>
          <span className="sgl-lead__count">상품 {sec.items.length}개</span>
        </div>
        <Rail label={sec.title}>{cards}</Rail>
      </div>
    </section>
  );
  return (
    <section className="sgl-sec" aria-labelledby={hid}>
      <div className="sgl-sec__head">
        <div className="sgl-sec__title"><Emblem name={emblem} size={44} /><div><h2 className="sgl-h2" id={hid}>{sec.title}</h2>{sec.sub && <p className="sgl-sub">{sec.sub}</p>}</div></div>
      </div>
      {sec.layout === "grid" ? <div className="sgl-grid">{cards}</div> : <Rail label={sec.title}>{cards}</Rail>}
    </section>
  );
}

export default function HomeSections({ sections }: { sections: HomeSection[] }) {
  return <>{sections.map((sec) => <Section key={sec.id} sec={sec} />)}</>;
}
