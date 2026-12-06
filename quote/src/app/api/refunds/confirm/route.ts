import { fail, handle, json, parseBody } from "@/lib/api";
import { refundConfirmSchema } from "@/lib/schemas";
import { confirmRefund, RefundError } from "@/lib/trips/refunds";

/**
 * 환불 현황 › 이 금액으로 확정: `{ bookingId, expect }` → 서버가 취소 수수료 표로 환불 예정액을 다시 계산해 그 예약의 환불 금액 칸에 적는다.
 * 금액은 요청 값에서 받지 않는다. expect(화면에서 본 금액)가 지금 계산과 다르면 409 + 이유.
 * 예약 수정(환불 금액 칸을 직접 고치는 일)과 같은 권한이다 — 로그인한 계정이면 된다.
 */
export const POST = handle(async (req: Request) => {
  const r = await parseBody(req, refundConfirmSchema);
  if ("error" in r) return r.error;
  try {
    return json({ ok: true, ...(await confirmRefund(r.data.bookingId, r.data.expect)) });
  } catch (e) {
    if (e instanceof RefundError) return fail(e.message, e.status);
    throw e;
  }
});
