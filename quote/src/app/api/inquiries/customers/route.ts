import { json } from "@/lib/api";
import { withFlow } from "@/lib/inquiries/flow-api";
import { searchCustomers } from "@/lib/inquiries/flow-service";

/** 고객 불러오기: 이름 · 연락처로 찾은 고객(최대 8명, 일행 칸을 채우는 값만) */
export const GET = withFlow(async (req: Request) => json({ items: await searchCustomers(new URL(req.url).searchParams.get("q") ?? "") }));
