import CostTabs from "@/components/CostTabs";
import PageHead from "@/components/PageHead";
import RateConverter from "@/components/RateConverter";
import { convertAiStatus } from "@/lib/convert/ai";

export const dynamic = "force-dynamic";
/** 요금표 변환기: 받은 표(엑셀 · 이미지 · 변환표)를 원가표(호텔 · 골프장 · 차량)의 칸에 맞춰 넣는다 */
export default async function ConvertPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const region = typeof sp?.region === "string" ? sp.region : "";
  const ai = await convertAiStatus().catch(() => ({ ready: false, note: "AI 변환 상태를 읽지 못했습니다." }));
  return (
    <>
      <PageHead crumb="상품/행사 › 원가표 › 요금표 변환기" title="요금표 변환기" desc="거래처에서 받은 요금표(일자별 요금 엑셀 · 요금 확인서 이미지 · 패키지 요금표)를 호텔 · 골프장 · 차량 원가표의 칸에 맞춰 넣습니다. 먼저 무엇이 얼마나 바뀌는지 보여 주고, ‘반영’을 눌러야 저장됩니다." />
      <CostTabs current="convert" region={region || undefined} />
      <RateConverter ai={ai} region={region || undefined} />
    </>
  );
}
