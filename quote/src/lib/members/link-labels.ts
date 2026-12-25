/** 관리자 화면의 ‘마이페이지에 담긴 예약 · 문의’ 칸이 쓰는 이름표와 모양. 클라이언트 컴포넌트도 들여오므로 저장소를 읽는 코드를 두지 않는다 */
export const LINK_VIA_LABEL: Record<string, string> = { web: "로그인한 채 예약", claim: "회원이 예약번호로 가져옴", staff: "담당자가 담아 줌", consult: "상담 폼", form: "문의폼" };
export interface AdminLinkRow { id: string; at: string; via: string; missing: boolean; title: string; when: string; status: string }
export interface AdminLinks { bookings: AdminLinkRow[]; inquiries: AdminLinkRow[] }
