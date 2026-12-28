import { collectionById, optionLabel } from "@/lib/cms/schema";
import { listItems } from "@/lib/cms/service";
import { MEMBER_COLLECTION } from "@/lib/members/labels";
import { isValidPhone, normalizePhone } from "@/lib/sgl-vip/config";

/**
 * 관리자 화면의 회원 한 명 화면에 보이는 ‘같은 휴대폰 번호의 VIP 사전신청’(2026-12-25 사용자 결정 — “휴대폰 번호가 같은 사전신청이 있으면 회원 화면에 표시한다”).
 *
 * 회원의 번호는 본인이 직접 적은 값이라(본인 인증 없음) 번호가 같다는 것은 **담당자에게 주는 단서**일 뿐이다:
 * - 관리자 화면에만 보인다. 고객 화면 · 공개 API · 마이페이지로 내보내지 않는다(남의 번호를 적은 회원에게 그 사람의 신청 정보가 보이면 안 된다).
 * - 등급을 저절로 바꾸지 않고, 회원 · 사전신청 기록에 서로를 적지 않는다(볼 때마다 찾는다 — 저장하는 것이 없다).
 * - 신청자 이름을 함께 보여 주어 담당자가 회원 이름과 견준다.
 *
 * 사전신청은 번호로 만든 id 로 저장되지만(`submitVipApplication`), 담당자가 번호를 고쳤거나 직접 등록한 건도 잡히게 목록에서 번호로 찾는다.
 *
 * 반대 방향도 같은 규칙으로 보여 준다(2026-12-26 사용자 결정 — “VIP 사전신청 화면에도 같은 번호로 가입한 회원을 표시한다”): `memberMatchesOf`.
 */
export interface VipMatch {
  id: string;
  name: string;
  /** 회원 이름과 신청자 이름이 같은가(띄어쓰기 · 대소문자 무시) */
  sameName: boolean;
  createdAt: string;
  /** 가입 신청한 때. 비어 있으면 사전신청만 한 신청이다 */
  joinedAt: string;
  status: string;
  statusLabel: string;
  regions: string[];
  usedBefore: boolean;
  instagram: string;
}

export const VIP_APPLICATION_COLLECTION = "vip-applications";
const plain = (v: unknown) => String(v ?? "").replace(/\s+/g, "").toLowerCase();

export interface VipLookup {
  /** 회원의 휴대폰 번호가 찾을 수 있는 형식인가. false 면 찾지 않았다(`matches` 는 빈 목록) */
  phoneOk: boolean;
  matches: VipMatch[];
}

/** `member` 는 회원 기록(이름 `name` · 휴대폰 `phone` 만 읽는다) */
export async function vipMatchesOf(member: Record<string, unknown>): Promise<VipLookup> {
  const digits = normalizePhone(String(member.phone ?? ""));
  if (!isValidPhone(digits)) return { phoneOk: false, matches: [] }; // 번호가 비었거나 형식이 다르면 찾지 않는다(빈 번호끼리 맞는 일이 없게)
  const c = collectionById(VIP_APPLICATION_COLLECTION);
  if (!c) return { phoneOk: true, matches: [] };
  const me = plain(member.name);
  const matches = (await listItems(c))
    .filter((it) => normalizePhone(String(it.phone ?? "")) === digits)
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .map((it) => ({
      id: it.id,
      name: String(it.name ?? ""),
      sameName: !!me && plain(it.name) === me,
      createdAt: String(it.created_at ?? ""),
      joinedAt: String(it.join_applied_at ?? ""),
      status: String(it.status ?? ""),
      statusLabel: optionLabel(c, "status", it.status),
      regions: Array.isArray(it.regions) ? it.regions.map(String) : [],
      usedBefore: it.used_sgl_before === true,
      instagram: String(it.instagram ?? ""),
    }));
  return { phoneOk: true, matches };
}

/** VIP 사전신청 한 건의 화면에 보이는 ‘같은 휴대폰 번호로 가입한 회원’. 회원 기록에서는 화면에 쓰는 칸만 꺼낸다(카카오 회원번호 · 운영 메모 · 동의 기록 제외) */
export interface MemberMatch {
  id: string;
  name: string;
  /** 신청자 이름과 회원 이름이 같은가(띄어쓰기 · 대소문자 무시) */
  sameName: boolean;
  nickname: string;
  grade: string;
  gradeLabel: string;
  vipSince: string;
  status: string;
  statusLabel: string;
  createdAt: string;
  lastLoginAt: string;
}
export interface MemberLookup {
  /** 사전신청의 휴대폰 번호가 찾을 수 있는 형식인가. false 면 찾지 않았다(`matches` 는 빈 목록) */
  phoneOk: boolean;
  matches: MemberMatch[];
}

/** `application` 은 VIP 사전신청 기록(이름 `name` · 휴대폰 `phone` 만 읽는다). 알려 주기만 한다 — 회원 등급 · 사전신청 상태를 바꾸지 않는다 */
export async function memberMatchesOf(application: Record<string, unknown>): Promise<MemberLookup> {
  const digits = normalizePhone(String(application.phone ?? ""));
  if (!isValidPhone(digits)) return { phoneOk: false, matches: [] };
  const c = collectionById(MEMBER_COLLECTION);
  if (!c) return { phoneOk: true, matches: [] };
  const me = plain(application.name);
  const matches = (await listItems(c))
    .filter((it) => normalizePhone(String(it.phone ?? "")) === digits)
    .sort((a, b) => String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")))
    .map((it) => ({
      id: it.id,
      name: String(it.name ?? ""),
      sameName: !!me && plain(it.name) === me,
      nickname: String(it.nickname ?? ""),
      grade: String(it.grade ?? ""),
      gradeLabel: optionLabel(c, "grade", it.grade),
      vipSince: String(it.vip_since ?? ""),
      status: String(it.status ?? ""),
      statusLabel: optionLabel(c, "status", it.status),
      createdAt: String(it.created_at ?? ""),
      lastLoginAt: String(it.last_login_at ?? ""),
    }));
  return { phoneOk: true, matches };
}
