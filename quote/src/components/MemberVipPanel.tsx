import Link from "next/link";
import { VIP_APPLICATION_COLLECTION, type VipLookup } from "@/lib/members/vip-match";

const STATUS_CHIP: Record<string, string> = { new: "admin-chip--warning", contacted: "admin-chip--gray", joined: "admin-chip--success", cancelled: "admin-chip--gray" };

/**
 * 회원 한 명의 화면에 놓는 칸: 이 회원의 휴대폰 번호와 같은 번호로 접수된 VIP 가입 신청(예전 사전신청 포함)을 보여 준다.
 * 번호는 회원이 직접 적은 값이라 같은 사람인지는 담당자가 확인한다 — 이 칸은 알려 주기만 하고 등급을 바꾸지 않는다.
 * `lookup` 이 null 이면 신청 목록을 읽지 못한 것이다(회원 수정 화면은 그대로 뜬다).
 */
export default function MemberVipPanel({ memberName, grade, lookup }: { memberName: string; grade: string; lookup: VipLookup | null }) {
  const matches = lookup?.matches ?? [];
  const listLink = <Link href={`/mng/cms/${VIP_APPLICATION_COLLECTION}`} className="font-semibold text-[var(--admin-primary)] hover:underline">VIP 가입 신청 목록</Link>;
  return (
    <section className="admin-card" aria-label="VIP 가입 신청">
      <div className="admin-card__head">
        <div>
          <h2><i className="ri-vip-crown-line" /> VIP 가입 신청</h2>
          <p className="admin-card__desc">이 회원의 휴대폰 번호와 같은 번호로 접수된 VIP 신청(사전신청 포함)을 찾아 보여 줍니다. 회원의 번호는 본인이 직접 적은 값이라(본인 인증 없음) <b>같은 사람인지는 담당자가 확인</b>합니다. 등급은 저절로 바뀌지 않습니다.</p>
        </div>
      </div>
      <div className="admin-card__body space-y-3 text-sm">
        {lookup === null ? (
          <p className="text-[var(--admin-danger)]" role="status">VIP 가입 신청 목록을 읽지 못했습니다. 잠시 뒤 화면을 다시 열어 주세요.</p>
        ) : !lookup.phoneOk ? (
          <p className="text-[var(--admin-text-muted)]">이 회원의 휴대폰 번호가 비어 있거나 휴대폰 번호 형식이 아니어서 찾지 않았습니다. 번호를 고쳐 저장하면 다시 찾습니다. 그 전에는 {listLink}에서 이름으로 찾아보세요.</p>
        ) : matches.length === 0 ? (
          <p className="text-[var(--admin-text-muted)]">같은 휴대폰 번호의 VIP 신청이 없습니다. 다른 번호로 신청했을 수 있으니 필요하면 {listLink}에서 이름으로 찾아보세요.</p>
        ) : (
          <>
            <p><b className="text-[var(--admin-text-strong)]">같은 번호의 VIP 신청이 {matches.length}건 있습니다.</b>{grade === "vip" ? " 이 회원은 이미 VIP 등급입니다." : " 연회비 입금을 확인했다면 위의 등급을 VIP 로 바꿔 저장하세요."}</p>
            <div className="overflow-x-auto">
              <table className="admin-table w-full whitespace-nowrap text-sm">
                <thead><tr><th>신청자</th><th>이름 견주기</th><th>가입 신청일시</th><th>첫 신청일시</th><th>상태</th><th>관심 여행지</th><th>SGL 이용</th><th>인스타그램</th><th /></tr></thead>
                <tbody>
                  {matches.map((m) => (
                    <tr key={m.id}>
                      <td className="font-semibold text-[var(--admin-text-strong)]">{m.name || "-"}</td>
                      <td>{m.sameName
                        ? <span className="admin-chip admin-chip--success">회원 이름과 같음</span>
                        : <span className="admin-chip admin-chip--warning" title={`회원 이름: ${memberName || "(없음)"} / 신청자 이름: ${m.name || "(없음)"}`}>회원 이름과 다름</span>}</td>
                      <td className="tabular-nums">{m.joinedAt.slice(0, 16) || <span className="text-[var(--admin-text-muted)]">사전신청만</span>}</td>
                      <td className="tabular-nums">{m.createdAt.slice(0, 16) || "-"}</td>
                      <td><span className={`admin-chip ${STATUS_CHIP[m.status] ?? "admin-chip--gray"}`}>{m.statusLabel || "-"}</span></td>
                      <td>{m.regions.length ? m.regions.join(" · ") : "-"}</td>
                      <td>{m.usedBefore ? "이용해 봄" : "-"}</td>
                      <td>{m.instagram || "-"}</td>
                      <td className="text-right"><Link href={`/mng/cms/${VIP_APPLICATION_COLLECTION}/${encodeURIComponent(m.id)}`} className="admin-btn admin-btn--light admin-btn--xs">신청 열기</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {matches.some((m) => !m.sameName) && <p className="text-[var(--admin-text-muted)]">이름이 다른 신청은 가족 · 지인의 번호로 신청했거나 회원이 번호를 잘못 적었을 수 있습니다. 통화로 확인한 뒤 등급을 바꿔 주세요.</p>}
          </>
        )}
      </div>
    </section>
  );
}
