<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# ai-gl — 골프투어 견적 시스템
- 도메인 설명·계산 규칙·API 계약은 [README.md](README.md) 참고. 계산은 `src/lib/pricing/engine.ts` 의 순수 함수만 수정하고, 화면/엑셀은 `QuoteRow` 를 소비만 한다.
- 데이터는 `.data/*.json`(gitignore). 스키마 변경 시 `src/types/index.ts` → `src/lib/schemas.ts`(zod) → 화면 순으로 맞춘다.
- PATCH 용 zod 스키마는 `.default()` 가 없는 원형에서 `.partial()` 로 만든다. zod 4 는 partial 뒤에도 기본값을 채워, 보내지 않은 필드(overrides 등)를 빈 값으로 덮어쓴다.
- 상품은 국가 › 지역 › 상품군(`ProductGroup`, 엑셀 파일) › 원가표(`Product`, 시트) 구조다. 판매 유형 `air`(항공 포함)·`land`(현지착)에 따라 표와 엑셀 양식이 갈린다.
- 동적 세그먼트 id 는 한글일 수 있으므로 라우트/페이지에서 `decodeId()` 로 복원한다.
- 엑셀 출력은 원본 원가표 열 배치를 유지한다(여행사 담당자가 그대로 쓰는 양식). 열을 바꾸려면 사용자 확인.
- 고객 사이트(`/sgl`)는 `src/lib/sgl/catalog.ts` 가 만든 `Public*` 데이터만 화면에 넘긴다. 원가·마진·운임을 고객 화면이나 공개 API 응답에 싣지 않는다. 금액은 예약 시 서버가 다시 계산한다.
- 정산(`src/lib/settlements/`)은 원가표를 읽기만 한다. 줄 합계·수익 계산은 `calc.ts` 의 순수 함수(`lineKrw`·`totalsOf`·`linesFromCost`)만 고치고, 단계 잠금(정산중 → 정산확정 → 정산마감)은 `service.ts` 의 `updateSettlement` 한 곳에서 지킨다.
- 조회 화면(예약 현황·실적·라운딩·입금·미수·환불·수지계산서·고객 분석)은 `src/lib/trips/` 의 `listTrips()` 와 정산을 **읽기만** 한다. 새 조회 화면도 여기서 읽고, 화면에서 금액을 다시 계산하지 않는다.
- 예약 현황의 하단 상세 탭(`src/lib/trips/detail.ts` · `src/components/TripDetailPanel.tsx`)은 **읽기 전용**이다. 여기에 입력 칸을 만들지 않고 고치는 일은 예약 상세 · 정산 상세 · 라운딩 현황으로 보낸다. 예약 기록에서는 화면에 쓰는 칸만 꺼내고(PG 키 · 동의 기록 제외), 수익 · 수익률은 `profit.view` 가 있을 때만 보인다.
- 라운딩 · 숙박의 수배 상태(미수배 · 수배 요청 · 수배 확정)는 라벨 · 계산을 `src/lib/trips/labels.ts` 에 두고, 저장은 `rounds.ts` 의 `saveNote` 한 곳에서 한다(라운드 `round-notes`, 숙박 `stay-notes`). 미수배는 저장하지 않고, 누가 바꿨는지 적지 않는다. 수배 상태 · 숙박 메모는 고객 문서에 싣지 않는다.
- 예약을 예약확정으로 바꾸는 길을 새로 만들면 `customerOnBookingSaved(before, after, today)` 를 부른다(지금은 `/api/cms/bookings` 의 POST · PUT 두 곳). 고객 등록 실패가 예약 저장을 실패시키면 안 되고, 로그에 이름 · 연락처를 적지 않는다(예약번호와 오류만). 고객 한 명 처리와 수동 버튼은 `customerChange` 를 함께 쓴다.
- 예약 문서(`src/lib/trips/docs.ts`, `/bookings/docs/[key]`)는 **고객에게 나가는 문서**다. 행사(Trip)의 판매·입금·미수만 싣고, 정산의 지급 줄·원가·마진·내부 메모·담당자·연락처는 읽지 않는다. 포함·불포함·취소 안내는 고객 사이트와 같은 함수(`publicOutline`·`cancelPolicy`)로 만들고, 계좌·기한처럼 설정에 없는 값은 지어내지 않고 빈칸으로 둔다(입금 계좌는 ‘예약 문서에 계좌 표시’를 켜야 인쇄).
- 지출결의서(`src/lib/expenses/`)의 단계(작성 → 결재상신 → 결재완료 → 지급완료, 되돌리기는 지급취소 → 결재취소 → 반려)는 `setVoucherStatus` 한 곳에서만 넘긴다. 정산 줄의 지급 상태는 반드시 `payLines` 로 바꾼다. `payLines` 는 마감된 정산의 줄을 건너뛰므로, 줄을 함께 바꾸는 일(지급처리·지급취소·결의서 삭제)은 결의서를 저장하기 **전에** 마감 여부를 보고 막는다(`closedLinksOf` — 결의서만 바뀌고 정산 줄이 남으면 안 된다).
- 결의서에 묶인 정산 줄(`ExpenseVoucher.links`)은 **결의서로만** 지급 상태를 바꾼다. `payLines` 는 결의서를 읽어 묶인 줄을 건너뛰고(`linked` · `linkedCodes` · `linkedReason`, 그 때문에 바꾼 줄이 없으면 409), `expenses/service.ts` 의 호출만 `{ fromVoucher: true }` 로 그 줄을 바꾼다. 이 옵션을 API 요청 값으로 받거나 다른 모듈에서 넘기지 않는다. 묶였는지는 `expenses/labels.ts` 의 `voucherCodeByLine` · `lineKey` 로 계산하고, 지급 내역 화면도 같은 계산으로 미리 잠근다. 줄의 지급 상태를 바꾸는 길을 새로 만들 때는 `payLines` 를 거친다. 정산 상세의 저장(`updateSettlement`)은 줄을 통째로 받으므로 `keepLockedPay` 로 묶인 줄의 지급 상태·요청일·지급일을 지금 값으로 지킨다(거절하지 않는다 — 열어 둔 화면의 저장이 결의서 지급처리를 덮어쓰지 않게). 묶인 줄은 결의서가 있는 동안 **없어지면 안 된다**: 줄을 뺀 저장(`keepLockedPay` 안의 `assertLinkedKept`) · 정산 삭제(`removeSettlement`) · 묶인 줄이 빠지는 원가 가져오기(`reloadCost`)는 409 + `linkedRemoveMessage` 로 거절하고, 정산 상세 화면은 같은 계산으로 미리 잠근다. `reloadCost` 는 같은 줄의 줄 id 를 그대로 둔다 — 줄을 다시 만드는 코드를 고칠 때 id 를 새로 만들지 않는다. 정산 줄·정산을 지우는 길을 새로 만들 때도 `linkedCodeOf` 로 묶였는지 먼저 본다.
- 정산 줄을 지급완료로 바꾸거나 지급완료를 되돌리는 일은 관리자만 한다(권한 `line.pay`). 지급요청과 그 취소는 담당자도 한다. 서버는 두 곳에서 지킨다: `payLines` 는 요청한 사람을 `opts.actor` 로 받고(없으면 권한 없음 — API 라우트는 `currentActor()` 를 넘긴다), `updateSettlement` 의 `keepLockedPay` 는 권한 없는 저장이 줄을 지급완료로 바꾸면 403, 이미 지급완료인 줄의 지급 정보는 지금 값으로 지킨다. 줄의 지급 상태를 바꾸는 길을 새로 만들 때는 이 둘 중 하나를 거치고 actor 를 넘긴다. 결의서 쪽 호출(`fromVoucher`)은 `voucher.pay` 를 이미 검사했으므로 `payLines` 가 다시 보지 않는다 — `fromVoucher` 를 넘기는 곳을 늘리면 이 검사를 건너뛰게 된다. 지급완료된 줄이 **없어지는 일**도 같은 권한이다(`assertPaidKept`): 줄을 뺀 저장(`keepLockedPay` 안) · 지급완료된 줄이 빠지는 원가 가져오기(`reloadCost(id, actor)`) · 정산 삭제(`removeSettlement`)는 권한 없으면 403 + `paidRemoveNote`. 지급완료된 줄의 **내용이 바뀌는 일**(구분·거래처·내역·화폐·단가·수량·환율·원화합계 — `calc.ts` 의 `sameLineBody`)도 같은 권한이다(`assertPaidSame`): 내용을 고친 저장과 새 원가 값으로 금액이 바뀌는 원가 가져오기는 권한 없으면 403 + `paidEditNote`(지급 정보처럼 조용히 지키지 않고 거절한다). 비고·직후불은 잠그지 않는다. 정산 줄·정산을 지우거나 줄의 내용을 바꾸는 길을 새로 만들 때는 `linkedCodeOf` 와 함께 `assertPaidKept` · `assertPaidSame` 도 거치고 actor 를 넘긴다. 줄에 금액에 닿는 칸을 더하면 `sameLineBody` 의 `LINE_BODY` 에도 더한다. 화면(`PayableBoard` · `SettlementEditor` 의 `canPay`)은 같은 기준으로 잠그기만 한다.
- 은행 입금(`src/lib/deposits/`)은 정산의 입금 내역을 `updateSettlement` 로만 고친다(마감 잠금을 그대로 따른다). 입금 줄 id 는 `rc_dp_` 로 시작한다.
- 같은 입금 판정은 `src/lib/deposits/labels.ts` 의 `depositKey` · `markDuplicates` 한 곳에서 한다(화면 미리 보기와 서버가 같은 함수). 중복은 막지 않고 경고한 뒤 담당자가 고른다 — 막는 판단은 서버가 하고(409 + `duplicate`) 화면은 미리 알리기만 한다. `allowDuplicate` 는 요청 값일 뿐 저장하지 않는다. 입금자를 고칠 때 정산 입금 줄 메모를 맞추는 일(`syncReceiptMemo`)도 `updateSettlement` 로만 한다.
- 지출결의서의 사용계정 목록은 `loadAccounts()`(서버) · `accountList()`(순수 함수)로만 읽는다. 계정 이름을 코드에 새로 적지 않는다(설정 › 회계 설정이 원본, 비어 있을 때의 기본 목록만 `labels.ts` 에 있다). 값이 틀린 요청은 `ExpenseInputError` → 400.
- 거래처 전달용 지급 명세서(`buildPartnerStatementForSend`, `for=partner`)는 **거래처에 나가는 문서**다. 환율 · 원화 환산 · 비고 · 내부 메모 · 원가표 이름 · 판매금액 · 수익 · 다른 거래처의 줄 · 담당자 이름 · 고객 연락처를 싣지 않는다. 금액은 그 줄의 화폐 그대로, 합계도 화폐별로 낸다. 칸을 더하려면 사용자 확인. 내부 확인용 명세서는 거래처에 보내지 않는다.
- CMS 목록·엑셀·수정 화면은 선택 칸의 저장 코드(`bank` · `pending` …)를 그대로 보여 주지 않는다. 라벨은 `src/lib/cms/schema.ts` 의 `optionsOf` · `optionLabel` 로 찾고, 검색 칸 안내는 `searchHint` 로 만든다(필드 이름을 화면에 내지 않는다).
- 고객에게 보이는 수배 범위 문구(항공·골프장·숙소)는 `arrangeScope(판매 유형)` 으로 만든다. 현지착은 항공을 고객이 직접 준비하므로 항공을 빼고, 판매 유형을 모르면 범위를 적지 않는다. 예약 폼의 동의 문구에도 들어가므로, 이 문구나 다른 동의 문구를 바꾸면 `SGL_CONSENT_VERSION` 을 올리고 상수 위 주석에 바뀐 내용을 적는다.
- 화면(클라이언트 컴포넌트)에서 쓰는 라벨·계산은 `labels.ts` 에 둔다. `service.ts` 는 저장소를 읽으므로 클라이언트에서 가져오지 않는다.
- 계정 역할(담당자 < 관리자)은 `src/lib/auth/roles.ts`(권한 정의, 화면·서버 공용)와 `src/lib/auth/access.ts`(`LOGIN_ADMIN_IDS` 읽기, 서버 전용)에 있다. 역할로 막는 일은 **서버**에서 검사한다: 서비스는 `assertCan(actor, 권한)`, API 라우트는 `currentActor()` · `requireActor()`, 페이지는 `requirePage()`. 거절은 `ForbiddenError` → 403 + 이유 문구(`handle` 이 바꾼다). 화면은 `can()` 으로 메뉴·버튼을 숨기거나 잠그기만 하고, 화면에서만 막는 일을 만들지 않는다.
- 새로 막을 일은 `Permission` 에 더한다. 단계를 바꾸는 함수(`setVoucherStatus` · `setStage` · `updateSettlement` · `removeSettlement`)를 API 에서 부를 때는 요청한 사람(actor)을 넘긴다. actor 없이 부르면 단계를 바꿀 수 없다. 역할을 세션 쿠키나 저장소에 넣지 않는다. 적용되는 관리자가 없으면 ‘관리자 지정 전’으로 모든 계정이 관리자로 동작한다(`roleSetup()`) — 이 동작을 없애려면 사용자 확인.
- 건별 총경비 · 수익(구분별 합계 · 총경비 · 수익 · 수익률)은 `profit.view` 가 있는 역할에만 보낸다. 정산을 읽는 화면 · API · 엑셀을 더할 때는 `can(role, "profit.view")` 로 값을 **서버에서 빼고**(화면에서만 숨기지 않는다) 넘긴다 — `buildStatementWorkbook` · `buildSettlementWorkbook` 의 `{ profit }`, `/api/settlements/preview`. 지급 줄 하나하나의 금액은 담당자도 본다(줄을 넣는 사람이라 감추지 않는다).
- 사람을 가리는 규칙(본인이 결재상신한 결의서는 본인이 결재완료 못 함 — `selfSubmitted`)은 `Actor.pending`(관리자 지정 전)일 때 적용하지 않는다. 상신 기록(`submittedById`)은 `setVoucherStatus` 의 `submit` 만 쓰고 `reject` 가 비운다.
- CMS 컬렉션의 `writePerm` 은 등록 · 수정 · 삭제를 모두 막는다. 등록만 열려면 `createOpen: true`(거래처), 같은 값의 중복 등록을 막으려면 `uniqueField` 를 쓴다. 정산 줄의 지출거래처 추천 목록은 등록된 ‘거래중’ 거래처만 쓴다 — 호텔 · 골프장 단가 이름을 다시 섞지 않는다. 서버가 미등록 거래처 이름을 거절하게 바꾸려면 사용자 확인(원가 가져오기와 예전 정산이 막힌다).
- 관리자 메뉴는 `src/components/AdminNav.tsx` 한 곳에서 묶는다(상품/행사 · 상담/예약 · 정산 · 고객 · 회계 · 인사 · 부가정보 · 사이트관리). 한 화면은 한 묶음에만 두고, 묶음을 옮기거나 이름을 바꾸면 그 화면의 `PageHead` crumb 과 사용 가이드(`/guide`)도 함께 고친다. 첫 화면(`/`, 종합 예약 현황)의 집계는 `src/lib/trips/dashboard.ts` 의 순수 함수에 두고 화면에서 금액을 다시 계산하지 않는다.
- 머리줄 알림은 `src/lib/alerts/labels.ts` 의 `ALERTS` 에 정의하고 `service.ts` 에서 센다. 알림을 더할 때는 **센 조건과 눌러서 열리는 목록의 조건을 같게** 맞추고(기간이 있으면 주소에 싣는다), 역할로 가릴 알림은 `perm` 을 적어 서버에서 거른다. 건수만 내보내고 고객 이름·내용은 응답에 싣지 않는다. 알림을 읽는 일은 페이지 렌더링에 넣지 않는다(`/api/alerts` 로 따로 읽는다).
- 유류할증료 기준 자료(`src/lib/surcharges/`, `/cms/fuel-surcharges`)는 **참고 자료**다. 원가표 계산(`engine.ts`)이 이 자료를 읽게 만들려면 사용자 확인을 받는다(원가표 숫자가 사람 손을 거치지 않고 바뀐다). 원가표의 유택은 사람이 ‘원가표에 반영’을 누른 달만 `applyTax`(`surcharges/service.ts`) 한 곳에서 바꾼다 — 금액을 요청 값에서 받지 않고 서버에서 다시 계산하며, 화면에서 본 값과 다르면 건너뛰는 검사(`from` · `expect`)와 `canReplace`(숫자 · ‘미정’만, 0원 제외)를 지킨다. 자동 반영(저장할 때 · 주기적으로)은 만들지 않는다. 금액은 1인 원화이고 왕복 합계는 `roundTripKrw` 한 곳에서 낸다. 교통편(`carriers`)의 기본 항목은 `format.ts` 의 `AIRLINES` 에서 만든다 — 항공사를 더할 때는 그 표에 더한다.
- 취소 수수료 · 환불 계산은 `src/lib/sgl/cancel.ts` 의 순수 함수만 고친다(고객 화면 · 관리자 화면 · 서버가 함께 쓴다). 환불 현황 화면과 확정 API 는 같은 함수(`refundEstimateOf`)를 쓰고, 화면에서 금액을 따로 계산하지 않는다. 약관의 숫자를 코드에 적지 않는다(표는 설정 `cancel_fee_table` 에 사용자가 넣는다). 계산에 필요한 값이 없으면 이유를 돌려주고 숫자를 지어내지 않는다.
- 취소 수수료 표가 비어 있을 때 `cancelFeeLines` 가 내는 두 문장은 한 글자도 바꾸지 않는다(예약 폼의 동의 문구에 실린다 — 바꾸면 `SGL_CONSENT_VERSION` 을 올린다).
- 환불액을 적는 길은 `confirmRefund` 처럼 **서버에서 다시 계산**하고 `expect` 로 견준다. 금액을 요청 값에서 받지 않는다. 취소일은 `cancel_date` 칸이나 상태 이력의 취소 기록만 믿는다(`trustedCancelDate`) — `updated_at` 으로 계산하지 않는다.
- 첫 화면 ‘오늘의 할 일’은 `src/lib/trips/dashboard.ts` 의 `todoList` 한 곳에서 건수와 주소를 함께 만든다. 줄을 더할 때 **센 조건 = 열리는 목록의 조건**. 첫 화면의 읽기는 `.catch` 로 감싸 null 을 넘긴다(한 곳이 실패해도 화면은 뜬다).
- `src/proxy.ts` 의 `SELF_AUTH_PATHS`(세션 없이 통과시키는 경로)에 경로를 더할 때는 그 라우트가 스스로 인증하는지 먼저 본다. `INQUIRY_FORM_KEY` 를 proxy 에서 읽지 않는다(그 열쇠로 다른 화면 · API 가 열리면 안 된다). 문의폼 접수 응답에 다른 문의 · 상태 · 비고를 싣지 않고, 고객 이름 · 전화를 서버 로그에 남기지 않는다.
- 로그인 이력을 지우는 규칙은 `src/lib/logs/service.ts` 의 `pruneLogs`(순수 함수) 한 곳이다. 설정을 읽지 못하면 기간으로 지우지 않는다 — 기본값으로 넘어가 무언가를 **지우는** 코드는 `readDoc`(실패하면 기본값) 대신 `readDocStrict` 로 읽는다.
- 화면·기능을 더하거나 없애면 기능소개서 목록(`src/lib/features/catalog.ts`, `/features`)도 함께 고친다. 지금 되는 것만 `FEATURE_MODULES` 에 적고, 아직 없는 기능은 `PLANNED` 에 둔다.
- 직원(`cms-staff`)에 주민등록번호·주소·급여 칸을 추가하지 않는다. 급여·문자 발송은 권한 분리와 발송 업체가 정해진 뒤에 만든다.
