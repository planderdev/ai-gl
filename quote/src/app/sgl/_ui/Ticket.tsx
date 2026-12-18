import Link from "next/link";
import { airportName, dateKo, won, type PublicLeg } from "@/lib/sgl/config";
import { Emblem, regionEmblem } from "./emblems";
import { Icon } from "./icons";
import type { TicketPick } from "./themes";

const city = (code: string) => airportName(code).replace(/\(.*\)$/, "");

/** 티에서 깃대까지 날아가는 공의 궤적. 공의 자리는 sgl.css 의 .sgl-shot__ball(같은 경로)이 정하고, 티켓에 마우스를 올리면 홀까지 굴러간다 */
function Shot() {
  return (
    <svg className="sgl-shot" viewBox="0 0 160 56" aria-hidden>
      <path className="sgl-shot__green" d="M112 50c0-3 10-5 22-5s22 2 22 5-10 5-22 5-22-2-22-5Z" />
      <path className="sgl-shot__line" d="M8 48C36 2 98-4 134 49" />
      <path d="M4 50h8M8 50v-2.500M134 49V18l14 5.500-14 5.500" />
      <circle className="sgl-shot__ball" r="4" />
    </svg>
  );
}

function Airport({ leg, side }: { leg: PublicLeg; side: "origin" | "destination" }) {
  return <span className="sgl-ticket__port"><b>{leg[side]}</b><small>{city(leg[side])} {side === "origin" ? leg.dep : leg.arr}</small></span>;
}

/** 출발 티켓: 그 달에 1인 요금이 가장 낮은 출발일 하나. 누르면 그 일정 · 출발일이 골라진 상세 화면이 열린다 */
export default function Ticket({ pick: { pkg, sheet, dep } }: { pick: TicketPick }) {
  const air = sheet.saleType === "air", leg = sheet.outbound;
  return (
    <Link className="sgl-ticket" href={`/sgl/p/${encodeURIComponent(pkg.id)}?sheet=${encodeURIComponent(sheet.id)}&date=${dep.d}`}>
      <span className="sgl-ticket__main">
        <span className="sgl-ticket__date"><b>{dateKo(dep.d)}</b><small>{sheet.label}</small></span>
        <span className="sgl-ticket__route">
          {/* 현지 합류 일정에는 항공권이 없으므로 항공편 시각을 적지 않는다 */}
          {air ? <Airport leg={leg} side="origin" /> : <span className="sgl-ticket__port"><b className="is-word">개별 출발</b><small>항공 별도</small></span>}
          <Shot />
          {air ? <Airport leg={leg} side="destination" /> : <span className="sgl-ticket__port"><b>{leg.destination}</b><small>{city(leg.destination)} 합류</small></span>}
        </span>
        <span className="sgl-ticket__name"><Emblem name={regionEmblem(pkg.region)} size={26} />{pkg.title}</span>
      </span>
      <span className="sgl-ticket__stub">
        <span><small>1인</small> <b>{won(dep.p)}</b>{sheet.careFee && <small className="sgl-ticket__fee">케어비 별도</small>}</span>
        <span className="sgl-ticket__go">일정 보기<Icon name="next" size={16} stroke={2} /></span>
      </span>
    </Link>
  );
}
