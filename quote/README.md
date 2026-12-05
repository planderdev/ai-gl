# 골프투어 견적 시스템 (ai-gl)

여행사(SGL 등)의 골프 패키지 **원가표 엑셀**을 자동으로 만드는 서비스.
숙박·골프·차량·항공 원가와 마진(15%/20%)을 날짜별로 계산해 기존 수작업 원가표와 같은 형식의 `.xlsx` 를 내려받고,
항공 운임은 외부 크롤러가 API 로 밀어 넣는다.

## 실행
```bash
npm install
npm run dev            # http://localhost:3000
npm run import:costsheet -- "원가표.xlsx"   # 기존 원가표를 상품/운임/마스터로 가져오기
npm run export:costsheet -- out.xlsx        # 전체 상품 원가표 파일 생성(CLI)
```
데이터는 `./.data/*.json` 파일 스토어(`src/lib/store`)에 저장된다. 인터페이스(`Collection<T>`)를 유지한 채 Supabase 어댑터로 교체 가능.

## 상품 구조 (상하 관계)
```
국가 › 지역 › 상품군(ProductGroup) › 원가표(Product) › 출발일별 행(QuoteRow)
                 └ 엑셀 파일 1개      └ 시트 1장
지역 › 호텔 · 골프장 · 차량 규칙(단가)  ← 원가표가 참조
```
- **상품군** = 같은 지역·항공·호텔 조합의 원가표 묶음(원가표 엑셀 파일 1개). `/products` 가 이 트리를 보여 주고, 상품군 단위로 묶음 엑셀을 내려받는다.
- **원가표** = 일정(박수·홀수)과 구성(숙박·골프·차량·기타 원가·항공)을 정한 시트 1장. 판매 유형은 두 가지.
  - `air` 항공 포함: 인디비(크롤링 운임)·그룹(그룹가+유택) 두 가지 원가 — 0904 에어서울 원가표 양식
  - `land` 현지착: 항공을 원가에서 빼고 운임은 참고용으로만 표시 — 1108 마쓰야마 원가표 양식
- 단가(호텔·골프장·차량)는 지역에 속하고 여러 원가표가 함께 쓴다. 단가를 고치면 그 단가를 쓰는 모든 원가표가 바뀐다.

## 계산 규칙 (`src/lib/pricing/engine.ts`)
| 항목 | 규칙 |
|---|---|
| 호텔 ¥ | 체크인일부터 N박. 숙박 구성(`stays`, 예: 쥬라쿠 1박 + 넘버원 2박) 순서대로 각 숙박일의 단가 합. 단가는 **일자별 요금(`dateRates`) → 시즌 구간 → 요일 단가** 순 |
| 골프 ¥ | 일자별 홀수(`golfPlan`, 예 `[0,18,18,0]`, 조조 항공편은 `[18,18,18,0]`)가 있는 날마다 라운드. 라운드별 골프장(`golfCourseIds`)과 플레이 스타일(`golfStyles`)로 요금표의 **평일/주말/연휴(일본 공휴일)** 단가 × 홀수/18. 스타일을 지정하면 그 스타일 행만, 아니면 스타일 없는 행만 본다. 같은 풀 안에서는 먼저 맞는 기간이 우선(특별요금일을 앞에 둔다) |
| 차량+지원비 ₩ | **출발 요일별** 금액 |
| 기타 원가 ₩ | 석식 등 1인 고정 항목(`extras`, 원 또는 엔)의 합 |
| 항공(인디비) ₩ | 출발편(출발일) + 귀국편(귀국일) 크롤링 운임. 없으면 `미정`, `운항없음`/`마감` 전파. 현지착은 설정 편명의 운임만 참고로 표시 |
| 항공(그룹) ₩ | 날짜별 그룹가 + 월별 유류할증·택스(유택) |
| 원가합 | 항공 포함: 인디비 = 항공+호텔+골프+차량+기타+항공추가금 / 그룹 = 항공(그룹)+호텔+골프+차량+기타. 현지착: 호텔+골프+차량+기타 |
| 판매가 | 원가 ÷ (1 − 마진) — 마진 목록은 상품별 설정. 실제 판매가(`directSalePrice`, "84,9" = 849,000원)를 넣으면 판매 수익률 = 1 − 원가 ÷ 판매가 |

엔→원 환산은 상품별 환율. 어떤 셀이든 표에서 직접 값을 넣으면 **수동조정(override)** 으로 저장되고(주황), 비우면 자동계산으로 돌아간다.

## 엑셀 출력 (`src/lib/excel/export.ts`)
- **항공 포함 양식**: 날짜·요일·출발편·귀국일·귀국편·그룹가·유택·항공(인디비)·항공(그룹)·호텔(₩/¥)·골프(₩/¥)·차량·항공추가금·원가합·마진별 판매가·인스타직판·메모. 수식(H=SUM(C,E), J=K*$B$4, P=SUM(H,J,L,N,O), R=P/0.85 …), 환율은 B4 셀. 기타 원가가 있는 상품만 차량 뒤에 열이 하나 더 생긴다.
- **현지착 양식**: 날짜·요일·출발편·귀국편·항공(빈칸)·호텔(₩/¥)·골프(₩/¥)·차량·기타 원가…·원가합·수익 N%·판매가·메모. L=SUM(E,F,H,J,K), M=SUM(L)/0.85, 환율은 4행 셀. 오른쪽(Y열~)에 라운드별 기준 요금과 출발일별 라운드 금액.
- 뒤쪽 시트: 골프장 요금표(스타일별 행), 일자별 요금을 쓰는 호텔이 있으면 호텔 요금표(숙박일별 단가 + 출발일별 1~N박 합계).
- `/api/product-groups/:id/export` 는 상품군의 원가표를 박수·홀수 순 시트로 묶은 파일을 만든다.

## 엑셀 가져오기 (`src/lib/excel/import*.ts`)
파일 1개 = 상품군, A5 가 `날짜` 인 시트 1장 = 원가표. 5행 머리글에 `그룹` 열이 있으면 항공 포함 양식, 없으면 현지착 양식으로 읽는다.
현지착 양식은 요금표 시트의 "출발일별 1~N박 단가" 블록을 호텔 일자별 요금으로, 오른쪽 위 기준표(골프장·주중·주말)를 골프장 요금 구간으로 바꾼다. 달력상 평일인데 모든 라운드가 주말 요금으로 잡힌 날은 특별요금일(연말연시 등)로 등록한다.
호텔·골프장은 기존 단가와 이름을 맞춰(`matchByName`: 정규화 일치 → 지역명만 다른 포함 관계 → 자모 편집 거리 1) 중복 등록하지 않는다. 규칙으로 재현되지 않는 셀만 수동조정으로 남는다.

## 원가표 입력표 (`src/lib/excel/input-*.ts`)
원가표를 만드는 데 필요한 값을 한 파일에 적는 엑셀 양식. `GET /api/input-template` 은 빈 양식, `?group=<상품군 id>` 는 그 상품군의 현재 값으로 채운 양식을 준다. 올리는 곳은 기존 원가표와 같은 `/api/import` 이고, A1 이 `원가표 입력표` 로 시작하는 시트가 있으면 입력표로 읽는다.

| 시트 | 내용 |
|---|---|
| 1 원가표 | 세로 양식. 상품군(이름·국가·지역) + 열 하나가 원가표 하나: 판매 유형·항공편·박수·일자별 홀수·출발일·환율·마진·숙박 구성·골프 구성·차량 규칙·기타 원가·머리글 문구 |
| 2 호텔 | 요일별 1인 1박 요금(엔) |
| 3 호텔 일자별 요금 | 가로 양식(숙박일 · 요일 · 호텔명…). 적힌 날은 `dateRates` 로 들어간다 |
| 4 골프장 요금 | 기간·스타일별 주중/주말/연휴. 적은 골프장은 요금 구간 전체를 교체(위 줄 우선) |
| 5 차량 | 출발 요일별 1인 금액(원) |
| 6 날짜별 입력 | 판매가·그룹가·유택·직접 넣을 운임/금액·강조/마감/숨김. 줄이 있는 원가표는 날짜별 값을 통째로 교체, 없으면 기존 값 유지 |
| 참고 등록된 단가 | 등록된 호텔·골프장·차량 이름과 요금(읽지 않음) |

- 양식 정의는 `input-sheet.ts` 한 곳(쓰기 `input-export.ts`, 읽기 `input-import.ts` 공용). 읽을 때 시트·열은 머리글 문구로 찾으므로 문구를 바꾸면 양쪽이 함께 바뀐다.
- 숙박 구성 `호텔명 N박 + …`, 골프 구성 `골프장명(스타일) + …`, 기타 원가 `항목 40000원 + 항목 3000엔` 은 `+` 로 잇는 글이다. 이름은 2·4·5 시트나 같은 지역의 등록 단가와 맞춘다(글자 그대로 → 업종어를 뺀 이름).
- 이름이 같은 상품군·원가표·호텔·골프장·차량은 새로 만들지 않고 고친다. 고칠 곳이 하나라도 있으면 `InputIssues` 로 전부 모아 422 로 돌려주고 아무것도 저장하지 않는다.
- 입력표의 운임(직접) 칸은 공용 운임이 아니라 그 원가표의 수동조정(`outboundFare`/`inboundFare`)으로 들어간다.
- 채운 양식을 그대로 다시 올리면 금액이 달라지지 않아야 한다(상품군 전체 왕복 검증으로 확인).

## 문의관리 (`src/lib/inquiries/`, `/inquiries`)
인스타(플러그인)·카카오 채널·직판·홈페이지로 들어온 문의와 상담 경과. 담당자가 쓰던 엑셀 '문의관리현황 목록'(직판문의 · 채널 문의 · 인스타문의(플러그인) · 출발날짜 · 이름 · 상품내용 · 고객이 원하는 지역 · 출발 확정 · 인스타 재방문 확정 · 비고)을 그대로 옮긴 것이다. 엑셀에서는 채널 칸에 접수일을 적는다 — 어느 칸에 날짜가 있느냐가 접수 채널.

- 저장: 관리 문의(엑셀·직접 등록)는 컬렉션 `inquiries`(한 파일), 고객 사이트 상담 폼 접수분은 기존 `cms-inquiries`(건별). `listInquiries()` 가 둘을 같은 모양(`Inquiry`)으로 합치고, 상담 폼 접수분을 고치면 그쪽에 다시 쓴다.
- 출발날짜·지역은 적힌 글 그대로 저장하고, 날짜·출발지·목적지·인원·확정 인원은 읽을 때 풀어낸다(`parse.ts` 의 `viewOf`). 지역 오타(마스야마 → 마쓰야마)는 `DESTINATIONS` 표로 맞춘다. 연도는 접수일 기준(출발 달이 접수 달보다 앞이면 다음 해).
- 상태: `new` 신규 · `in_progress` 상담중 · `confirmed` 출발 확정 · `closed` 종료. 엑셀의 출발 확정·재방문 확정 칸이 채워진 줄은 `confirmed`.
- 달력(`calendar.ts`, `InquiryCalendar.tsx`): 화면 오른쪽 위에서 목록·달력을 바꾼다. 기준은 문의일(접수일)과 출발일. 출발일은 `tripDateOf` — 출발이 확정된 문의는 확정 문구의 날짜, 아니면 희망 출발일 — 이고, 요약의 출발 달·출발 달 조건도 같은 값(`tripMonthOf`)을 쓴다. 달력 보기에서는 달력의 달이 그 기준의 달 조건을 대신하고 고른 날이 조건에 더해지므로, 요약·목록·건수가 모두 달력에 보이는 달(또는 고른 날)을 가리킨다. 달만 적힌 문의는 달력 아래 묶음으로, 날짜를 모르는 문의는 건수만 보인다.
- 엑셀 가져오기(`POST /api/inquiries/import`)는 머리글 문구로 열을 찾고, 이름·채널·접수일이 같은 문의는 이미 있는 것으로 보아 건너뛴다(`overwrite=1` 이면 엑셀 내용으로 고침). 내려받기(`GET /api/inquiries/export`)는 같은 열 뒤에 홈페이지 문의·연락처·상태를 붙인다.
- API: `/api/inquiries`(GET/POST), `/api/inquiries/:id`(GET/PATCH/DELETE). 외부 자동화가 `x-api-key` 로 POST 하면 `source: "api"` 로 등록된다.
- 이름·연락처·상담 내용은 개인정보다. 로그에 남기지 않고, 고객 화면·공개 API 로 내보내지 않는다.

## 정산관리 (`src/lib/settlements/`, `/settlements`)
예약(행사) 한 건 = 정산 한 건. 고객에게 받은 돈(판매금액·입금 내역)과 거래처에 줄 돈(지급 항목)을 맞춰 수익을 본다. 여행사 ERP 의 행사별정산 흐름(원가 가져오기 → 지급 처리 → 정산확정 → 정산마감 → 정산서·수익 현황)을 원가표 데이터에 맞춰 옮긴 것이다.
- `Settlement`(컬렉션 `settlements`, 한 파일): 머리(정산번호 `S-YYMMDD-NN` · 원가표 · 예약자 · 출발일 · 인원 · 판매금액 · 기준 환율 · 담당자) + `lines`(지급 항목) + `receipts`(입금 내역). `paidAmount` 는 저장할 때 입금 합계로 맞춘다.
- 지급 항목 줄: 구분(항공비 · 호텔비 · 골프비 · 차량·이동비 · 식비 · 보험료 · 기타경비 · 기타수익) · 직/후불(직불 · 후불 · 선급) · 지출거래처 · 지출항목 · 화폐(KRW/JPY) · 단가 · 수량(인원) · 환율 · 지급상태(미지급 → 지급요청 → 지급완료) · 지급요청일 · 지급일자. 원화합계 = 단가 × 수량 × 환율, `amountKrw` 가 있으면 그 값(실제 송금액).
- **원가 가져오기** `linesFromCost`(`calc.ts`, 순수 함수): `computeRow` 결과에서 호텔은 이어 묵는 호텔별, 골프는 라운드별, 차량·기타 원가는 항목별, 항공은 인디비 운임으로 줄을 만든다(1인 단가 × 인원). 줄 합계 ÷ 인원 = 원가표의 그 날짜 원가합. 원가표에서 합계를 직접 고친 날은 한 줄로 묶는다. 운임이 미정·마감이면 항공비 0원 + 비고.
- 수익 = 판매금액 + 기타수익 − 총경비. 미수금 = 판매금액 − 입금 합계.
- 단계: 정산중(전부 수정) → **정산확정**(금액·거래처 잠금, 입금·지급 정보·담당자·메모만) → **정산마감**(전부 잠금, 마감취소만). 규칙 위반은 409. 확정·확정취소·마감·마감취소와 확정된 정산의 삭제는 관리자만 한다(아니면 403, 아래 “계정 역할 · 권한”).
- **지급 처리** `payLines`(`service.ts`): 지급 내역에서 고른 줄을 지급요청·지급완료·미지급으로 바꾼다. 마감된 정산의 줄은 건너뛴다(`skipped`). **지출결의서에 묶인 줄은 결의서로만 지급 상태를 바꾼다** — 여기서는 건너뛰고 `linked`(줄 수) · `linkedCodes`(결의번호) · `linkedReason`(이유 문구)으로 알려 주며, 묶인 줄뿐이라 한 줄도 바꾸지 못했으면 409 + 이유(“지출결의서(V-…)에 묶인 줄입니다. 지급 상태는 회계관리 › 지출결의서에서 바꾸세요…”). 화면(`/settlements/payables`)은 같은 계산(`expenses/labels.ts` 의 `voucherCodeByLine`)으로 묶인 줄의 선택 칸을 잠그고 결의번호를 보여 준다. 화면을 연 뒤에 묶인 줄을 보내 거절되면 이유를 보여 주고 목록을 새로 읽는다.
- **정산 상세의 저장**(`updateSettlement`)도 묶인 줄의 지급 상태·지급요청일·지급일자는 바꾸지 않는다. 보낸 값과 상관없이 지금 값을 지킨다(`keepLinkedPay`, 정산중·정산확정 모두). 거절하지 않고 지키는 이유: 화면은 줄을 통째로 보내므로, 열어 둔 사이에 결의서가 지급처리되면 손대지 않은 저장도 예전 값을 싣고 오기 때문이다. 금액·거래처·직후불·비고는 전처럼 고친다. 화면(`/settlements/[id]`)은 같은 계산으로 그 세 칸을 잠그고 결의번호를 보여 준다.
- 결제된 고객 사이트 예약(`cms-bookings` 의 결제완료·예약확정 중 `source: sgl-web` 이거나 원가표와 이어진 것)은 정산 목록을 읽을 때 `syncPaidBookings` 가 정산으로 만든다. 예약관리에 손으로 넣은 예약은 정산 등록에서 직접 만든다. 예약 결제 금액은 입금 내역의 `rc_bk_<예약번호>` 한 줄로 맞추고, 관리자가 넣은 입금 줄은 건드리지 않는다.
- 화면: `/settlements`(정산 현황 — 조건·일괄 확정/마감·등록), `/settlements/[id]`(정산 상세 — 탭별 항목·입금·단계), `/settlements/payables`(지급 내역 — 거래처별·일괄 지급 처리), `/settlements/report`(수익 현황 — 출발 월·지역·상품별).
- API (세션 또는 `x-api-key`)

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET · POST | `/api/settlements` | 목록(합계 포함, 예약 동기화) / 등록 `{ productId?, departDate, people, customerName, saleAmount?, paidAmount?, paidDate?, manager?, memo? }` — `productId` 가 없으면 `productName · region · nights` |
| GET | `/api/settlements/preview?productId=&date=&people=` | 등록 전 미리 보기: 1인 판매가 · 원가 합계 · 항공 운임 유무 |
| GET · PATCH · DELETE | `/api/settlements/[id]` | 한 건. PATCH 는 보낸 칸만(`lines` · `receipts` 는 통째로), `confirmed` · `closed` 로 단계 변경. 지출결의서에 묶인 줄의 `payStatus` · `payRequestDate` · `payDate` 는 보낸 값을 쓰지 않고 그대로 둔다 |
| POST | `/api/settlements/[id]/reload-cost` | 원가표에서 다시 가져오기(정산중만) |
| POST | `/api/settlements/stage` | `{ ids, action: confirm \| unconfirm \| close \| reopen }` 일괄 단계 변경 |
| POST | `/api/settlements/pay` | `{ lines: [{ settlementId, lineId }], payStatus, date? }` 일괄 지급 처리 → `{ updated, skipped, linked, linkedCodes?, linkedReason? }`. 마감된 정산의 줄(`skipped`)과 지출결의서에 묶인 줄(`linked`)은 건너뛰고, 묶인 줄뿐이라 바꾼 줄이 없으면 409 |
| GET | `/api/settlements/[id]/export` · `/api/settlements/export[?month=YYYY-MM]` | 정산서(한 건) / 정산 현황 · 지급 내역 · 월별 수익 엑셀 |

## 첫 화면 · 메뉴 구성 (2026-12-06)
여행사 업무가 흘러가는 순서(상품 → 상담·예약 → 정산 → 고객 → 회계 → 인사 → 부가정보 → 사이트)로 첫 화면과 메뉴 묶음을 다시 짰다. 화면 주소와 저장 구조는 그대로다.

- 첫 화면(`/`)은 **종합 예약 현황**이다: 월별 출발 현황(1~12월 판매금액·출발 인원, `?year=YYYY` 로 해를 바꾼다) · 예약 현황(오늘·이번 달·올해 예약 인원, 오늘 출발·오늘 귀국·여행 중) · 공지사항(사내 공지) · 오늘의 할 일 · 최근 문의 · 최근 예약. 숫자와 줄은 모두 해당 조회 화면으로 이어진다.
- 집계는 `src/lib/trips/dashboard.ts` 의 순수 함수(`monthlyDepartures` · `bookedBetween` · `todayMoves`)가 `listTrips()` 를 읽어 만든다. 취소 건은 빼고, 금액을 다시 계산하지 않는다.
- 그래프는 `src/components/MonthlyDepartChart.tsx`. 단위가 다른 판매금액(만원)과 인원(명)을 한 축에 겹치지 않고 위아래 두 그래프로 나눈다. 달 위에 올리면 요약이 그 달 값으로 바뀌고, 누르면 그 달의 예약 현황으로 간다. ‘표로 보기’로 같은 값을 표로 본다.
- 메뉴는 `src/components/AdminNav.tsx` 한 곳에서 묶는다. 한 화면은 한 묶음에만 두고, 주소가 겹치면(`/settlements` 와 `/settlements/receipts`) 가장 길게 맞는 줄이 든 묶음 하나만 펼친다. 묶음을 옮기거나 이름을 바꾸면 그 화면의 `PageHead` crumb · 사용 가이드(`/guide`) · 기능소개서(`src/lib/features/catalog.ts`)를 함께 고친다.

| 묶음 | 화면 |
|---|---|
| 상품/행사 | 상품 구조·원가표, 새 원가표, 엑셀 가져오기·양식·전체 다운로드 / 호텔·골프장·차량 단가(`/masters`), 항공 운임(`/fares`), 차량 요금표(`/vehicles`) |
| 상담/예약 | 문의관리 / 예약 목록·등록·현황·캘린더 / 라운딩·숙박 현황 / 입금·환불·미수 현황 / 실적 현황 |
| 정산 | 정산 현황, 수지계산서, 수익 현황 |
| 고객 | 고객 목록·등록, 고객 분석 |
| 회계 | 지출결의서, 은행 입금, 지급 내역(`/settlements/payables`), 거래처별 지급 현황 |
| 인사 | 직원, 부서 |
| 부가정보 | 사내 공지, 안내 문구 템플릿, 거래처, 로그인 이력 |
| 사이트관리 | 고객 사이트 열기·설정, 사이트 상품, 이벤트·VIP, 콘텐츠(공지·FAQ·배너) |
| 설정 · 도움말 | 기본·결제·취소/환불·API 설정 / 사용 가이드, 기능소개서 |

## 업무 조회 · 회계 · 기준정보 (2026-12-05)
여행사 ERP 의 업무 흐름(예약 현황 → 수배 → 입금·미수 → 결의·지급 → 실적·고객 분석)을 ai-gl 의 예약·정산 데이터 위에 다시 만든 화면들이다. 화면·코드는 ai-gl 관리자 디자인 시스템으로 따로 구현했다.

### 행사(Trip) — 조회 화면 공용 목록 (`src/lib/trips/`)
- `listTrips()`(`service.ts`): 예약관리(`cms-bookings`)와 정산(`settlements`)을 예약 한 건 = 한 줄로 합친 **읽기 전용** 목록. 예약에 정산이 붙어 있으면 판매금액·입금액은 정산 값을 쓰고, 정산 등록으로 직접 만든 건(예약 없음)도 한 줄로 들어온다. 저장하지 않는다.
- `arrangementsOf()`(`rounds.ts`): 원가표에 이어진 행사의 출발일을 `computeRow` 에 넣어 날짜별 골프 라운드·호텔 숙박을 뽑는다. 티오프 시간·메모만 `round-notes` 컬렉션에 따로 저장한다(id = `행사|날짜|골프장`).
- 기간·조건은 주소(`from` · `to` · `basis` …)로 받는다. 공용 도우미는 `src/lib/period.ts`.

| 화면 | 경로 | 내용 |
|---|---|---|
| 예약 현황 | `/bookings/status[?sel=<예약번호 또는 정산 id>][&tab=party\|money\|costs\|arrange\|log][&cat=<경비 구분>]` | 출발일·예약일 기간의 예약, 인원·판매·입금·미수 합계. 줄마다 확정서·일정표 버튼. 줄을 누르면 표 아래에 그 예약의 상세 탭 |
| 예약 문서 | `/bookings/docs/<예약번호 또는 정산 id>[?doc=itinerary][&memo=off]` | 예약 한 건의 예약 확정서 · 여행 일정표(인쇄 · PDF 저장용) |
| 라운딩·숙박 현황 | `/bookings/rounds[?view=stays]` | 날짜별 골프장 라운딩(티오프·메모 입력)과 호텔 숙박 |
| 실적 현황 | `/bookings/performance` | 예약일·출발일·취소일 기준 월별·지역별·접수 경로별·상품별 |
| 입금 현황 | `/settlements/receipts` | 정산의 입금 내역(입금일·출발일 기준) |
| 미수 현황 | `/settlements/receivables` | 미수·완납·과납, 담당자·지역·출발 월로 묶기 |
| 환불 현황 | `/settlements/refunds` | 취소 예약의 환불 요청·완료 |
| 수지계산서 | `/settlements/statement` | 정산 한 건 = 한 줄, 경비 구분을 칸으로 |
| 고객 분석 | `/customers/analysis` | 여행 횟수별·지역 상품별·연령대별·여행 기록(`src/lib/customers/analysis.ts`) |

### 예약 현황의 하단 상세 탭 (`src/lib/trips/detail.ts`, `src/components/TripDetailPanel.tsx`)
예약 현황에서 줄을 누르면(`sel`) 표 아래에 그 예약 한 건의 상세가 탭(`tab`)으로 열린다. 주소로만 고르므로 새로 고치거나 주소를 넘겨도 같은 화면이 열린다. **읽기 전용**이고, 고치는 일은 예약 상세 · 정산 상세 · 라운딩 현황으로 보낸다.

| 탭 | 내용 | 읽는 곳 |
|---|---|---|
| 판매요금 | 판매금액 · 인원 · 1인 요금 · 입금액 · 미수 · 결제 구분/수단/상태 · 예약금 · 잔금 · 입금 기한 | 행사(Trip) + 예약 기록 |
| 예약 일행 | 예약자 · 연락처 · 이메일 · 접수 경로 · 담당자 · 동행자 · 요청 사항 | 행사 + 예약 기록 |
| 입금 · 환불 | 정산의 입금 내역(입금일 · 금액 · 수단 · 메모)과 합계, 예약 기록의 결제 정보, 취소 · 환불 | 정산 + 예약 기록 |
| 지급 항목 | 정산의 지급 줄(구분 · 거래처 · 내역 · 단가 · 수량 · 환율 · 원화 금액 · 지급 상태). `cat` 으로 경비 구분만 본다 | 정산(`totalsOf` · `lineKrw`) |
| 라운딩 · 숙박 | 원가표 일정에 출발일을 대입한 날짜별 골프장 · 호텔, 적어 둔 티오프 · 메모 | `arrangementsOf` + `round-notes` |
| 변경 이력 | 예약 상태 변경 이력, 정산 단계 · 확정일 · 마감일, 운영 메모 · 정산 메모 | 예약 기록 + 정산 |

- `tripDetail()` 은 예약 기록에서 화면에 쓰는 칸만 꺼낸다(PG 주문번호 · 결제키 · 동의 기록은 넘기지 않는다). 원가표 대입은 라운딩 · 숙박 탭을 열 때만 한다.
- 수익 · 수익률은 `profit.view` 권한이 있을 때만 지급 항목 탭에 나온다(지급 줄 자체는 정산 상세 · 지급 내역과 같이 담당자도 본다).
- 줄 고르기는 `SelectRow`(줄 전체를 누르면 주소만 바꾼다)와 줄 앞의 버튼(키보드용) 두 가지다. 여권 · 생년월일 같은 탑승자 정보, 결제대행 내역 · 현금영수증 탭은 만들지 않았다.

### 예약 문서 — 예약 확정서 · 여행 일정표 (`src/lib/trips/docs.ts`, `/bookings/docs/[key]`)
예약(행사) 한 건을 고객에게 보내는 문서 두 가지로 연다. 화면 위쪽의 ‘인쇄 · PDF 저장’을 누르면 브라우저 인쇄 창이 뜨고, 사이드바·버튼·안내 줄은 빠진 채 A4 종이만 인쇄된다(대상을 ‘PDF로 저장’으로 고르면 PDF). 여는 곳: 예약 현황의 ‘문서’ 칸, 정산 상세 위쪽, 예약관리 상세 위쪽.

- **고객에게 나가는 문서라 원가·마진·거래처 지급 금액은 싣지 않는다.** `tripDocument()` 는 행사(`listTrips()`)의 판매금액·입금액·미수만 읽고, 정산의 지급 줄·원가·내부 메모·담당자·고객 연락처는 읽지 않는다. 금액은 다시 계산하지 않는다.
- **예약 확정서**(`?doc=confirm`, 기본): 예약번호 · 예약 상태 · 예약자 · 인원 · 출발·귀국일 · 상품명 / 일정 요약(항공 · 숙박 · 골프) / 결제 내역(판매금액 · 입금액 · 잔금, 잔금이 남았으면 입금 계좌 · 잔금 기한) / 포함 · 불포함 사항 / 안내 사항(예약 · 결제 · 취소·환불).
- **여행 일정표**(`?doc=itinerary`): 출발일부터 귀국일까지 하루 한 묶음. 항공편(항공 포함 상품만) · 골프 라운드 · 그날 숙박. 날짜별 라운드·숙박은 `arrangementsOf()` 에서, 티오프 시간·메모는 `round-notes` 에서 가져온다. 티오프가 비어 있으면 ‘티오프 미정’. 현지착 상품은 오는 편이 없어 귀국일 줄이 통째로 비므로 그날에 ‘귀국’이라고만 적는다(편명·시간은 지어내지 않고 비운다. 항공 포함 상품은 오는 편이 그 줄이다). 메모는 기본으로 실리고, 수배용 메모처럼 고객에게 보이면 안 되는 내용이면 화면의 ‘메모 빼기’(`&memo=off`)로 빼고 인쇄한다.
- 제목은 예약 상태가 **예약확정**일 때만 ‘예약 확정서’이고, 그 전(예약대기 · 입금대기 등)에는 ‘예약 확인서’로 나간다. **취소된 예약은 문서를 만들지 않는다.**
- 상품명은 고객이 본 이름을 쓴다: 예약의 상품명 → 상품군의 고객용 이름 · 일정(예: 3박 4일 72홀) → 행사의 상품명 순. 원가표(시트) 이름은 내부용이라 앞의 둘이 없을 때만 쓰인다. 패키지 그린피처럼 원가 계산용으로 만든 가상 골프장은 ‘○○ 지역 골프장’으로 적는다.
- 포함·불포함·일정 문구는 고객 사이트와 같은 함수(`publicOutline` · `cancelPolicy`)로 만든다. 고객 사이트(`/sgl`)와 문서의 안내가 서로 달라지지 않게 하기 위해서다.
- 원가표와 이어지지 않은 예약(상품 ID 없음)은 날짜만 채우고 일정·포함·불포함을 빈칸으로 둔다(화면에 안내가 뜬다). 정산 상세에서는 정산 id 로 연다(`findTrip` 이 예약번호 → 정산 id 순으로 찾는다).
- 인쇄 규칙은 `globals.css` 의 `.doc-*` 와 `@media print`. 용지(`@page` A4, 여백 12·13mm)는 이 화면에서만 넣는다. 보통 예약은 문서마다 A4 한 장이고, 안내 문구가 길면 두 장으로 넘어간다(묶음 중간에서 잘리지 않는다).

**설정에서 채울 것** — 문서 머리·꼬리와 결제 칸은 설정 값만 쓴다. 비어 있으면 지어내지 않고 빈칸으로 나간다(확정서 화면 위에 무엇이 비었는지 안내가 뜬다).

| 문서의 칸 | 설정 위치 | 비어 있으면 |
|---|---|---|
| 입금 계좌 | 설정 › 결제 설정 › 무통장입금 계좌 정보(은행명 · 예금주 · 계좌번호) **+ ‘예약 문서에 계좌 표시’ 켜기** | 빈칸. 계좌가 적혀 있어도 스위치를 켜기 전에는 인쇄하지 않는다(처음 넣어 둔 예시 계좌가 고객 문서에 나가지 않게). 실제 입금 계좌인지 확인한 뒤 켠다 |
| 잔금 기한 | 설정 › 결제 설정 › 잔금 기한(출발 며칠 전) | 줄을 싣지 않는다(고객 사이트의 기본 30일을 문서에는 쓰지 않는다). 기한이 이미 지난 예약도 싣지 않는다 |
| 안내 사항 — 예약 · 결제 | 설정 › 기본 설정 › 예약 안내 문구, 결제 설정 › 결제 안내 문구 | 그 묶음을 싣지 않는다. 결제 안내는 잔금이 남았을 때만 싣는다 |
| 안내 사항 — 취소 · 환불 | 설정 › 취소/환불 설정 | 그 묶음을 싣지 않는다 |
| 브랜드 · 상호 · 대표자 · 사업자등록번호 · 관광사업 등록번호 · 주소 · 고객센터 | 설정 › 고객 사이트 › 브랜드 · 상담 채널, 사업자 정보 | 고객 사이트와 같은 기본값(`src/lib/sgl/config.ts` 의 `SGL_DEFAULTS`)이 나간다. 문서를 보내기 전에 맞는지 확인한다 |

### 지출결의서 (`src/lib/expenses/`, `/expenses`)
- `ExpenseVoucher`(컬렉션 `expense-vouchers`): 결의번호 `V-YYMMDD-NN` · 결의일 · 사용계정 · 거래처 · 적요 · 화폐 · 금액 · 지급 방법·계좌 · 진행 단계. 진행은 **작성 → 결재상신 → 결재완료 → 지급완료** 이고 `setVoucherStatus` 한 곳에서만 넘긴다(단계가 맞지 않는 결의서는 건너뜀). 결재완료·지급처리·지급취소는 관리자만 한다(아니면 403). 결재상신·반려는 누구나 한다.
- 금액·거래처는 작성 단계에서만 고친다. 그 뒤에는 지급 계좌·지급 예정일·메모만(위반은 409). 작성 단계의 결의서만 지울 수 있다.
- **지급 내역 → 결의서**: `createVouchersFromLines` 가 고른 정산 줄을 거래처·화폐별로 한 장씩 묶고(`links`), 그 줄을 지급요청으로 올린다. 이미 묶인 줄·지급완료 줄·마감된 정산의 줄은 건너뛴다. 지급 계좌는 부가정보 › 거래처에서 이름이 같은 거래처의 계좌를 가져온다.
- 지급완료로 넘기면 묶인 정산 줄도 `payLines` 로 지급완료(그 지급일)가 되고, 지급취소하면 지급요청으로 돌아간다. 묶인 결의서를 지우면 줄은 미지급으로 돌아간다.
- **묶인 줄의 지급 상태는 결의서로만 바꾼다.** 지급 내역의 직접 지급 처리(`POST /api/settlements/pay`)나 정산 상세의 저장(`PATCH /api/settlements/[id]`)이 묶인 줄을 바꾸면 결의서는 결재완료인데 줄은 지급완료, 결의서는 지급완료인데 줄은 미지급처럼 서로 어긋나고, 관리자만 하는 지급처리를 거치지 않게 된다. 그래서 `payLines` 는 결의서를 읽어 묶인 줄을 건너뛰고 `updateSettlement` 는 그 줄의 지급 상태·날짜를 지키며(위 “정산관리”), 결의서 쪽 호출(`setVoucherStatus` · `removeVoucher` · `createVouchersFromLines`)만 `{ fromVoucher: true }` 로 그 줄을 바꾼다. 묶음을 풀려면 결의서를 작성 단계로 되돌려(반려) 지운다 — 결재완료 뒤에는 작성으로 되돌리는 단계가 없어, 그 줄은 지급처리로만 지급완료가 된다.
- 아직 막지 않은 것: 묶인 줄이 **없어지는** 경우는 살피지 않는다. 정산 상세에서 묶인 줄을 지우거나(정산중), ‘원가 가져오기’를 하거나(원가에서 온 줄의 id 가 새로 만들어진다), 정산을 지우면 모두 200 이고 결의서의 `links` 는 없는 줄을 가리킨 채 남는다(2026-12-06 로컬에서 확인). 결재완료된 결의서는 작성으로 되돌릴 수 없어, 막으려면 그 줄·정산을 지울 길도 함께 정해야 한다.
- **마감된 정산에 묶인 결의서**는 지급처리·지급취소·삭제를 하지 않는다(마감된 정산은 줄을 바꿀 수 없어, 결의서만 바뀌고 정산 줄은 그대로 남기 때문). `setVoucherStatus` 가 그런 결의서를 건너뛰고(`skipped` 에 포함) `locked`(장수) · `lockedCodes` · `lockedReason`(이유 문구)으로 알려 주며, 그 때문에 한 장도 넘기지 못했으면 409 + 이유(“마감된 정산(S-…)에 묶인 결의서입니다. 먼저 정산 마감을 취소하세요.”)를 돌려준다. 삭제도 409. 화면(`/expenses`)은 같은 계산(`labels.ts` 의 `closedLinksOf`)으로 그 결의서에 ‘정산 마감’을 표시하고 지급처리·지급취소·지우기 버튼을 잠근 채 이유를 보여 준다. 결재상신·결재완료·반려는 정산 줄을 바꾸지 않으므로 마감과 상관없이 된다.

### 은행 입금 (`src/lib/deposits/`, `/deposits`)
- `BankDeposit`(컬렉션 `bank-deposits`): 입금일 · 은행 · 입금자 · 금액 · 구분(예약 입금 / 기타 입금) · `matches`(연결한 정산).
- **정산 연결** `matchDeposit`: 정산의 입금 내역에 `rc_dp_<입금 id>_<순번>` 줄을 넣는다(`updateSettlement` 를 거치므로 마감된 정산은 409). 한 입금을 여러 정산에 나눌 수 있고 합계가 입금액을 넘으면 409. `unmatchDeposit` 은 그 줄을 지운다.
- 연결된 입금은 금액·날짜를 고치거나 지울 수 없다. 정산 상세에서 그 입금 줄을 직접 지우면 은행 입금 화면에 ‘정산에서 빠짐’으로 표시되고, 연결을 풀어 정리한다.
- 여러 건 붙여넣기는 화면에서 줄을 읽어(탭 · 두 칸 이상 띄움 · 한 칸 띄움 순) 날짜·금액·입금자·은행을 찾는다. 날짜와 금액이 없는 줄은 등록하지 않는다.

### 기준정보 (`/cms/partners` · `departments` · `staff` · `staff-notices` · `message-templates`)
- 메뉴에서는 직원·부서가 **인사**, 사내 공지·안내 문구 템플릿·거래처·로그인 이력이 **부가정보** 묶음에 있다.
- CMS 컬렉션으로 정의했다(`src/lib/cms/schema.ts`). 거래처는 정산 줄의 지출거래처와 **이름**으로 잇는다(`src/lib/partners/service.ts`).
- `/partners/ledger`: 정산의 지급 항목을 거래처로 모은 지급 현황. `GET /api/partners/statement?name=&from=&to=&open=1` 은 거래처 지급 명세서 엑셀.
- 직원 정보에는 주민등록번호·집 주소·급여를 두지 않는다. 안내 문구 템플릿은 문구를 모아 두기만 하고 문자를 보내지 않는다(문자 발송 업체 미정).
- 로그인 이력(`src/lib/logs/`, 컬렉션 `login-logs`, `/logs/logins`): 로그인 성공·실패를 일시·아이디·접속 주소·브라우저로 남긴다. 최근 1,000건만 보관하고 비밀번호는 적지 않는다. 관리자만 본다.
- 거래처·부서·직원은 누구나 보고, 등록·수정·삭제는 관리자만 한다(`CollectionDef.writePerm`, 아니면 403).

| 메서드 | 경로 | 설명 |
|---|---|---|
| GET · POST | `/api/expenses` | 결의서 목록 / 작성 `{ date, payee, summary, amountKrw, account?, currency?, foreignAmount?, payMethod?, bankInfo?, payDueDate?, memo? }` |
| PATCH · DELETE | `/api/expenses/[id]` | 고치기(보낸 칸만) / 지우기(작성 단계만) |
| POST | `/api/expenses/status` | `{ ids, action: submit \| approve \| reject \| pay \| unpay, date? }` 일괄 단계 변경 → `{ updated, skipped, lines, lineSkipped, locked, lockedCodes?, lockedReason? }`. `pay` · `unpay` 는 마감된 정산에 묶인 결의서를 건너뛰고, 넘긴 것이 없으면 409 |
| POST | `/api/expenses/from-lines` | `{ lines: [{ settlementId, lineId }], date? }` 정산 줄 → 거래처별 결의서 |
| GET · POST | `/api/deposits` | 입금 목록 / 등록 `{ rows: [{ date, depositor, amount, bank?, memo?, kind? }] }` |
| PATCH · DELETE | `/api/deposits/[id]` | 고치기 / 지우기(연결 없는 입금만) |
| POST · DELETE | `/api/deposits/[id]/match` | 정산 연결 `{ matches: [{ settlementId, amount }] }` / 연결 풀기(`?receipt=` 로 한 건만) |
| PUT | `/api/rounds/notes` | `{ id, teeOff?, memo? }` 라운딩 티오프·메모(둘 다 비우면 삭제) |
| POST | `/api/customers/sync` | 예약자를 고객 목록에 넣고 예약 수·누적 결제·최근 예약 갱신(연락처 기준) |
| GET | `/api/partners/statement` | 거래처 지급 명세서 엑셀 |

## 기능소개서 (`/features`, `src/lib/features/catalog.ts`)
지금 제공하는 기능을 업무 영역별 표(기능 · 설명 · 화면)로 정리한 문서 화면. 사이드바 ‘기능소개서’에서 열고, ‘인쇄 · PDF 저장’을 누르면 사이드바·버튼을 뺀 본문만 A4 로 나간다.
- 목록은 `catalog.ts` 한 곳에 있다(`FEATURE_MODULES` 업무 영역 › 기능, `FLOW` 업무 흐름, `PLANNED` 준비 중인 기능). 화면은 이 목록을 그리기만 한다.
- **지금 되는 것만 적는다.** 아직 없는 기능은 `PLANNED` 에 두고, 만들면 `FEATURE_MODULES` 로 옮긴다. 화면·기능을 더하거나 없애면 이 목록도 함께 고친다.
- 관리자만 하는 일은 `perm` 으로 표시(‘관리자’ 표시)하고, 화면 자체가 관리자 전용이면 `gated` 를 붙인다 — 담당자에게는 링크 대신 잠금 표시가 나온다.
- 고객이나 거래처에 보여 줄 수 있는 문서다. 계정 아이디·거래처 이름·금액 같은 운영 자료는 싣지 않는다.

## 계정 역할 · 권한 (`src/lib/auth/roles.ts`, `src/lib/auth/access.ts`)
로그인한 계정을 관리자·담당자 두 단계로 나눈다(2026-12-05). 관리자는 담당자의 일을 모두 한다.

| 역할 | 값 | 할 수 있는 일 |
|---|---|---|
| 담당자 | `staff` | 예약·문의·정산 작성, 입금 입력·은행 입금 연결, 지출결의서 작성·결재상신·반려, 기준정보 조회 |
| 관리자 | `admin` | + 결의서 결재완료·지급처리·지급취소 / 정산확정·확정취소·정산마감·마감취소·확정된 정산 삭제 / 수익 현황·수지계산서(정산 엑셀의 월별 수익 시트 포함) / 로그인 이력 / 기준정보(거래처·부서·직원) 등록·수정·삭제 |

- 관리자 아이디를 환경 변수 `LOGIN_ADMIN_IDS`(콤마 구분, `LOGIN_ALLOWED_IDS` 와 같은 형식, 예 `owner@example.com,acct`)에 적는다. 적지 않은 계정은 담당자다. 세션 쿠키에 넣지 않고 요청마다 읽으므로, 값을 바꾸고 재배포하면 다시 로그인하지 않아도 적용된다.
- **관리자 지정 전**: 적용되는 관리자가 한 명도 없으면(값이 비었거나, 적은 계정이 아래 조건에 맞지 않으면) 역할을 넣기 전과 똑같이 동작한다. 모든 계정과 크롤러 키 요청이 관리자로 통과하고, 화면 위쪽과 계정 표시에 ‘관리자 지정 전’ 안내가 나온다. 그래서 값을 넣기 전에 배포해도 아무도 막히지 않는다.
- 운영에서는 **주인만 로그인할 수 있는 계정**만 관리자로 적용한다: 개별 비밀번호(`LOGIN_ACCOUNTS`)가 있거나, 공용 비밀번호(`APP_PASSWORD`)를 쓰는 허용 계정이 그 계정 하나뿐일 때. 공용 비밀번호를 여럿이 쓰면 남의 아이디로 로그인할 수 있기 때문이다. 로컬 개발(`next dev`)은 적힌 대로 적용한다.
- 인사 › 직원의 `login_id` 는 역할에 쓰지 않는다. 화면에서 바로 바꿀 수 있어 편하지만, 직원 정보를 고칠 수 있는 사람이 자기 역할을 올릴 수 있고 첫 관리자를 정할 방법이 따로 필요하며 요청마다 저장소를 읽어야 한다. 환경 변수는 바꿀 때 재배포가 필요한 대신 화면에서 바꿀 수 없다.
- 검사는 **서버**에서 한다. 권한은 `roles.ts` 의 `Permission` 에 정의하고, 서비스는 `assertCan(actor, 권한)`, API 라우트는 `currentActor()` · `requireActor()`, 페이지는 `requirePage()`(→ `forbidden()` → `src/app/(admin)/forbidden.tsx`)로 검사한다. 거절은 `ForbiddenError` → `handle` 이 **403 과 이유 문구**로 돌려준다. 화면은 같은 `can()` 으로 메뉴·버튼을 숨기거나 잠그기만 한다.
- 단계 변경은 `setVoucherStatus` · `setStage` · `updateSettlement` · `removeSettlement` 가 지킨다. `updateSettlement` 는 단계가 실제로 바뀔 때만 역할을 보고, actor 없이 부르는 내부 호출(은행 입금 연결)은 단계를 바꿀 수 없다.
- 크롤러 키(`x-api-key`) 요청: 운임 수집·문의 등록 같은 기존 호출은 역할과 상관없이 그대로다. 관리자를 지정한 뒤에는 세션 없이 키만으로 위 표의 관리자 일(결재완료·정산 단계·기준정보 수정 등)을 할 수 없다(403).
- 막지 않은 것: 정산 현황·정산 상세의 건별 원가·수익(담당자가 정산을 작성하므로 그대로 보인다), 정산 줄의 지급 상태(지급 내역 화면의 지급요청·지급완료 — 역할을 보지 않는다. 다만 지출결의서에 묶인 줄은 결의서로만 바뀌므로, 그 줄의 지급완료는 관리자의 지급처리를 따른다), 설정 화면.
- 운영에 적용하려면 `LOGIN_ADMIN_IDS` 를 넣고 재배포한다(`vercel env add LOGIN_ADMIN_IDS --environment production --force`). 관리자 계정이 공용 비밀번호를 다른 계정과 같이 쓰면 그 계정의 `LOGIN_ACCOUNTS` 항목도 만든다. `forbidden()` 은 `next.config.ts` 의 `experimental.authInterrupts` 로 켠다.

## 크롤러 연동 API
인증: `x-api-key: <CRAWLER_API_KEY>` (로컬에서 미설정이면 생략 가능, 운영은 필수)

| 메서드 | 경로 | 용도 |
|---|---|---|
| POST | `/api/fares/requests/next` | 가장 오래된 대기 요청을 `in_progress` 로 바꾸고 `{request, tasks:[{flightNo,origin,destination,date}]}` 반환 |
| POST | `/api/fares` | `{fares:[{flightNo,origin,destination,date,fareKrw,status?}], requestId?}` 업서트. requestId 주면 요청 `done` |
| PATCH | `/api/fares/requests/:id` | `{status:"failed", error}` 등 상태 보고 |
| GET | `/api/fares?flightNo=&from=&to=` | 운임 조회 |
| GET/POST | `/api/fares/requests` | 요청 목록 / 수동 생성 |
| POST | `/api/products/:id/fare-request[?all=1]` | 상품의 미수집 구간(또는 전체) 크롤링 요청 생성 |

`status`: `ok`(운임) · `no_flight`(운항없음) · `sold_out`(마감) · `unknown`(미정). `fareKrw` 는 세금 포함 1인 총액(원).

## 그 밖의 API
`/api/product-groups`(GET/POST), `/api/product-groups/:id`(GET/PATCH/DELETE — 삭제해도 하위 원가표는 미분류로 남는다), `/api/product-groups/:id/export`(묶음 xlsx), `/api/product-groups/auto`(POST, 미분류 원가표를 지역·호텔·항공편 기준으로 묶기),
`/api/products`, `/api/products/:id`(GET/PATCH/DELETE), `/api/products/:id/quote`(계산 JSON), `/api/products/:id/export`(xlsx), `/api/products/:id/overrides`(PATCH `{date, patch}`),
`/api/hotels`, `/api/golf-courses`, `/api/vehicle-rules`(GET/POST, `/:id` DELETE), `/api/settings`(GET/PUT), `/api/export`(전체 xlsx), `/api/import`(원가표 입력표·기존 원가표 업로드), `/api/input-template`(입력표 양식, `?group=` 로 채운 양식).

## 구조
```
src/types            도메인 타입(Product, Hotel, GolfCourse, VehicleRule, FlightFare, FareRequest, QuoteRow …)
src/lib/pricing      날짜 유틸 + 견적 엔진(순수 함수)
src/lib/excel        import(원가표 → 데이터) / export(데이터 → 원가표)
src/lib/store        JSON 파일 컬렉션 스토어
src/lib/{masters,products,fares}/service.ts   도메인 서비스
src/app/api          REST 라우트
src/app/(pages)      대시보드 / 상품·원가표 / 항공 운임 / 마스터 데이터
src/app/sgl          SGL 고객 사이트(상담·예약·결제) — src/lib/sgl 가 관리자 데이터를 고객용으로 변환
scripts              CLI(import/export)
```

## 항공 운임 크롤러 (`crawler/fares.ts`, `src/lib/crawler/`)
공급자 레지스트리(`providers.ts`)에 항공사별 수집 방식을 두고, 편명 접두(RS/7C)로 자동 선택한다. **조회 기준 인원(pax)** 은 기본 4명이며(두 항공사 달력 API 의 paxCnt / passengers.count), 화면·CLI(`--pax`)·크롤링 요청(`pax`)에서 바꿀 수 있다. 운임에는 `meta.pax` 로 기준 인원이 남는다. 둘 다 홈페이지의 **최저가 달력 API** 를 실제 Chrome 창(headed, 새 컨텍스트)에서 호출한다 — 헤드리스·쿠키 재사용은 봇 차단에 걸린다. 과거 날짜는 저장하지 않는다.

| 공급자 | 노선/편명 | API | 특징 |
|---|---|---|---|
| 에어서울 `airseoul` | ICN–TAK RS741 / TAK–ICN RS742 | `POST /I/KO/searchRouteMinFare.do` (form) | 약 2년치 한 번에. outbound/returnAmount, 금액 0 = 운항없음 |
| 제주항공 `jejuair` | ICN–MYJ 오후편 7C1703(13:05) / 7C1704(15:40), 조조편 7C1721(07:00) / 7C1722(09:35) | `POST sec.jejuair.net/ko/ibe/booking/searchlowestFareCalendar.json` (form `lowestFareCalendar=<JSON>&pageId`, `Channel-Code: WPC`) — 왕복 2구간으로 조회 | 시작 달부터 두 달치씩. 총액 = fareAmount + taxesAndFeesAmount(사이트 달력 표시와 같음). **노선 하루 최저가라 편을 구분하지 못한다**(아래 참고) |
| 진에어 `jinair` | ICN–KKJ LJ349/LJ350, ICN–TAK LJ359/LJ360 | 예약 화면에서 편도·성인 N명 조회 1회 → `POST /booking/getAirAvailabilityJson`(X-CSRF-TOKEN) 날짜별 호출, `GET /booking/bestfares` 로 좌석부족/운항없음 구분 | Cloudflare 매니지드 챌린지 → 자동화 흔적 제거 옵션 필요. **요청 빈도 제한(1015/429)** 이 있어 호출 간격 4초(`JINAIR_PACE_MS`)로 날짜당 1회 호출 → 180일·왕복 노선 하나에 약 25분. 429 시 70초 대기 후 재시도, 계속되면 미정으로 남김. 편별 좌석 기준이라 **인원이 정확히 반영**됨 |

```bash
npm run crawl -- --all                       # 두 공급자 전체, 오늘~180일, 4인 기준
npm run crawl -- --all --pax 6               # 6인 기준
npm run crawl:jejuair -- --all --days 240    # 제주항공만
npm run crawl -- --once | --loop 300         # 요청 큐 처리(편명으로 공급자 선택)
# --server URL --api-key KEY --dry-run --route ICN-FUK:RS...:RS...
```
화면: 항공 운임 → 크롤러 카드에서 공급자·기간을 골라 `POST /api/crawl/{airseoul|jejuair|all}` `{mode:"all"|"requests", days}`. 배포 서버에서는 501(로컬에서 CLI 실행).
새 항공사를 추가하려면 `src/lib/crawler/<airline>.ts` 에 수집 함수를 만들고 `providers.ts` 에 등록한다.
### 제주항공 달력의 통화·세금·편 구분 (2026-11-22 수정)
- **통화**: 달력은 조회한 첫 구간 출발지 통화로 내려온다. 편도로 물으면 일본 출발편(MYJ→ICN)이 엔화(JPY)라, 예전 크롤러는 엔화 금액을 원화로 저장했다. 지금은 항상 `tripRoute` 2구간(한국 출발 왕복)으로 물어 두 방향 모두 원화로 받고, 응답의 `currencyCode` 가 KRW 가 아니면 금액을 저장하지 않는다(`status: unknown`, `meta.currency`·`meta.fare`·`meta.tax` 에 원본).
- **세금**: `taxesAndFeesAmount` 가 0 이거나 `includeTaxesAndFees` 가 false 인 응답도 저장하지 않는다(`unknown`). 9월 수집분은 세금이 0 으로 내려온 기본운임이었다.
- **편 구분**: 달력 금액은 그날 그 노선의 최저가다. ICN–MYJ 는 하루 2편이고 편별 차이가 크다(사이트 4인 조회 예: 12/4 MYJ→ICN 7C1722 183,100원 · 7C1704 298,600원, 12/5 는 7C1704 마감). 그래서 같은 공항 쌍에 편이 둘 이상 등록된 노선은 금액을 운임으로 쓰지 않고 `status: unknown` + `meta.dayLowestKrw`(참고값) + `meta.basis: "day-lowest"` 로 저장한다 — 화면에는 “미정 · 최저 N~”. 그날 전체가 마감·비운항이면 모든 편에 그대로 넣는다. 편이 하나뿐인 노선은 달력 최저가 = 그 편의 운임(`ok`)이다.
- **편별 운임**: 예약 조회(`AvailSearch.do`, `getAvailSchedule.json`)는 봇 차단(Akamai) 대상이라 자동화 브라우저에서는 요청이 끊긴다(ERR_HTTP2_PROTOCOL_ERROR). 차단을 피해 가는 설정은 넣지 않았으므로 편별 운임은 사이트에서 확인해 항공 운임 화면에 직접 입력하거나 원가표에서 가져온다. `meta.basis = "day-lowest"` 인 수집값은 가져오거나(`import`) 직접 넣은(`manual`) 운임을 덮어쓰지 않는다(`src/lib/fares/protect.ts`, 서버 `upsertFares` 와 CLI 업로드 양쪽).
- **호출 간격·차단**: 짧은 시간에 여러 번 조회하면 달력 요청에도 봇 확인 페이지(HTTP 200 `text/html`, CORS 헤더 없음 → 페이지에서는 `Failed to fetch`)가 내려온다. 5초 간격으로 부르면 세 번째 호출에서 막혀서 기본 간격을 20초(`JEJUAIR_PACE_MS`, `--pace`)로 두었고, 막히면 60초 뒤 한 번만 다시 시도하고 그만둔다(종료 코드 3, 그때까지 받은 달은 저장). 확인 페이지를 풀거나 피해 가지 않으니 30분 이상 지난 뒤 로그가 알려 주는 달부터 `--from YYYY-MM-01` 로 이어서 실행한다 — 180일 수집은 달력 호출 4번이면 끝난다.

계절에 따라 편명이 바뀌는 노선(진에어 ICN–KKJ: 하계 LJ349/350, 동계 LJ385/386)은 운임을 실제 편명으로 저장하고, 견적 엔진이 설정 편명의 운임이 없으면 **같은 항공사·노선·날짜의 운임**으로 대체한다(`lookupFare`).
잘못 수집된 운임은 `npx tsx scripts/purge-fares.ts --prefix LJ --source crawler` 로 지운다(BLOB 토큰이 있으면 운영 대상). `--source crawler` 를 붙이면 가져온(`import`)·직접 넣은(`manual`) 운임은 남는다.

## 차량 요금표 크롤러 — MK택시 공항 송영 (`src/lib/crawler/mk-taxi.ts`, `/vehicles`)
`https://www.mk-group.co.jp/kr/shuttle/{도시}` 의 정액 요금표(1대 기준 엔)를 fetch + HTML 표 파싱으로 수집한다(정적 페이지라 배포 서버에서도 실행 가능).
rowspan 셀을 펼치고, 표 앞 텍스트의 "■나리타 송영 / ＜하네다 픽업＞ / ＜2026년 5월 21일～＞"를 섹션·적용기간으로 삼으며, 종료일이 지난 표는 건너뛴다.
화면 `/vehicles` 에서 도시를 골라 "지금 수집"(`POST /api/crawl/vehicles/{mk-tokyo|…|all}`), 조회는 `GET /api/vehicle-fares?provider=mk-tokyo`. 저장은 `vehicle-fares` 컬렉션(공급자 단위 교체).

## 관리자 메뉴(CMS) — 캐디스 PHP 관리자 이관 (`src/lib/cms/`, `/cms/*`)
안이슬 팀장의 PHP 관리자(`admin/`)가 관리하던 메뉴를 같은 구조로 옮겼다: 상품관리(전체 상품/골프장·패키지 등록/호텔/국가·지역·테마·배지), 이벤트관리, 예약관리(목록·캘린더·등록), 고객관리, 콘텐츠관리(공지·FAQ·배너), 설정(기본·결제·취소환불·API). 지금 사이드바에서 어느 묶음에 놓이는지는 위 “첫 화면 · 메뉴 구성” 표를 따른다(컬렉션·주소는 그대로).
- 스키마 `src/lib/cms/schema.ts`: 컬렉션마다 목록 컬럼·검색 필드·상태·폼 섹션/필드를 정의(PHP form.php 의 라벨·옵션 기준). 새 컬렉션은 여기에 추가하면 목록/등록/수정 화면과 API(`/api/cms/<collection>`)가 자동으로 생긴다.
- 선택 칸(결제 수단 · 결제 상태 등)은 저장 코드(`bank` · `pending`)가 아니라 라벨(무통장입금 · 결제대기)로 보여 준다: 목록 · 엑셀은 `optionLabel`, 수정 화면은 고르는 칸(`<select>`). 선택지에 없는 값이 이미 저장돼 있으면 지우지 않고 그대로 보여 준다. 목록의 검색 칸 안내는 `searchHint` 가 필드 이름 대신 라벨로 만든다(예: 예약번호 · 고객명 · 연락처 검색).
- 데이터: `cms-<collection>` 컬렉션(로컬 `.data`, 운영 Blob). 최초 이관은 `npm run seed:cms`(저장소 루트의 `admin/data/*.json`, `admin/modules/product/data/products.json` → 컬렉션, `settings.json` → `cms-settings`). `--force` 로 덮어쓰기.
- 이관 이후에는 이 화면이 원본이며 PHP 쪽 json 과 자동 동기화되지 않는다.

## SGL VIP 사전신청 랜딩 (`/sgl-vip`, `src/app/sgl-vip/`, `src/lib/sgl-vip/`)
광고 영상(SGL 인스타그램 운영 1주년, 12월 26일 오픈, 연회비 10만원, 매주 일요일 혜택 공개)에서 유입된 고객이 사전신청하는 공개 페이지. 로그인 없이 열리도록 `src/proxy.ts` matcher 에서 `sgl-vip`, `api/public` 을 제외했다.
- 신청: `POST /api/public/sgl-vip/apply` → CMS 컬렉션 `vip-applications`(관리자: 이벤트관리 → VIP 사전신청, 엑셀 다운로드). 공개 폼이 동시에 쓰므로 `perRecord` 로 **건당 Blob 하나**(`recordCollection`)에 저장한다. id 는 휴대폰 번호 해시라 번호당 한 건이며, 재신청해도 응답은 같고 첫 건이 유지된다.
- 혜택 공개: CMS 컬렉션 `vip-benefits`(이벤트관리 → VIP 혜택 공개). 상태가 공개이고 공개 일시(KST)가 지난 항목만 서버에서 골라 보내므로 공개 전 내용은 페이지 소스에 실리지 않는다. 페이지 캐시 60초 → 최대 1분 지연. 릴스로 공개된 혜택(`VIP_ANNOUNCED_BENEFITS`, 1~5탄)은 컬렉션 기본 항목(`seedItems`)이라 저장소에 없어도 랜딩·관리자에 보이고, 관리자에서 저장하면 저장소 값이 우선한다(삭제 대신 상태 '숨김'). 잠긴 카드의 다음 공개 시각은 공개 예정으로 등록된 혜택이 있으면 그 시각, 없으면 다음 일요일(날짜만 표시, 카운트다운은 그날 0시까지. 일요일 당일에는 새 혜택이 올라올 때까지 그날을 가리킴)이며, 직전 혜택이 일요일보다 당겨 공개됐으면(3탄 토요일) 그 주는 건너뛴다.
- 일정·문구 상수: `src/lib/sgl-vip/config.ts`. 동의 문구를 바꾸면 `VIP_CONSENT_VERSION` 도 올린다.
- 자산: `public/sgl-vip/`. 영상에 자막이 박혀 있어 사진·히어로 클립은 자막 띠를 피해 잘랐다.
- 유입 경로: 광고 링크에 `?utm_source=&utm_medium=&utm_campaign=&utm_content=` 를 붙이면 신청 건에 함께 저장된다.

## SGL 고객 사이트 — 상담 · 예약 · 결제 (`/sgl`, `src/app/sgl/`, `src/lib/sgl/`)
관리자에서 만든 상품군·원가표·설정을 고객이 보는 공개 사이트. 로그인 없이 열리도록 `src/proxy.ts` matcher 에서 `sgl`(→ `/sgl`, `/sgl-vip`)과 `api/public` 을 제외했다.

| 화면 | 경로 | 관리자에서 오는 것 |
|---|---|---|
| 랜딩(히어로·검색·상품 목록·이용 방법·FAQ) | `/sgl` | 공개 상품군, 출발일별 판매가, 콘텐츠관리 FAQ, 설정(연락처·결제 수단) |
| 상품 상세(일정 선택·가격 달력·인원) | `/sgl/p/<상품군 id>` | 상품군의 원가표(일정)·숙박·골프장·항공편, 취소/환불 설정 |
| 예약 작성 | `/sgl/book?sheet=&date=&pax=` | 서버가 그 날짜의 판매가를 다시 계산 |
| 예약 현황·결제 | `/sgl/booking/<예약번호>?k=<열람 토큰>` | 결제 설정(수단·계좌·예약금), 예약관리의 상태 |
| 상담 신청 / 예약 조회 | `/sgl/consult`, `/sgl/lookup` | 상담 채널 설정 |

- **상품 = 상품군, 일정 = 원가표.** 상품군의 `publicStatus` 가 `hidden` 이 아니고 출발일이 남은 원가표가 있으면 상품으로 보인다(상품/행사 › 상품군 수정 › 고객 사이트 노출에서 공개/숨김·고객용 이름·사진·소개를 정한다).
- **판매가** (`src/lib/sgl/catalog.ts`): 원가표 행의 실제 판매가(`directSalePrice`) → 없으면 원가 ÷ (1 − 마진)을 올림(인디비 항공이 마감·미정이면 그룹 원가). 둘 다 없으면 "가격 문의"(상담), 인디비 마감이면 마감. 마진·올림 단위·실제 판매가만 공개 여부는 설정 › 고객 사이트. **원가·마진·운임 내역은 고객에게 내려가지 않는다**(`Public*` 타입에 없음). 카탈로그는 인스턴스 메모리에 30초 보관한다.
- **예약** (`src/lib/sgl/bookings.ts`): 예약관리(`cms-bookings`, 건별 저장)에 쌓인다. 예약번호는 `SGL` + 날짜 + 무작위 5자, 예약 화면은 예약번호의 HMAC 토큰(`AUTH_SECRET`)이 주소에 있어야 열리고, 예약 조회는 예약번호 + 휴대폰 번호가 모두 맞아야 그 주소를 준다. 온라인 예약은 설정의 인원 범위·예약 마감일(출발 N일 전) 안에서만 받고, 그 밖은 상담으로 보낸다.
- **결제**: 설정 › 결제 설정을 그대로 따른다. 무통장입금은 계좌번호가 있어야, 카드결제는 `TOSS_CLIENT_KEY`·`TOSS_SECRET_KEY`(토스페이먼츠 결제창 API 개별 연동 키, `test_ck_`/`test_sk_` 또는 `live_`)가 있어야 열린다. '부분결제'를 켜고 예약금 정책(고정·비율, 1인당/건당)을 정하면 예약금만 먼저 결제할 수 있다. 무통장·현장 결제는 신청만 받고, **입금 확인은 관리자가 예약 목록에서 결제 상태를 '결제완료'로 바꾼다** → 고객의 예약 화면에 바로 반영. 카드는 `/api/public/sgl/toss/success` 에서 주문번호·금액을 저장값과 대조한 뒤 승인한다.
- **동의 문구**: 예약 폼(`src/app/sgl/_ui/Forms.tsx`)의 동의 문구를 바꾸면 `SGL_CONSENT_VERSION`(`src/lib/sgl/config.ts`)도 올린다. 접수 때 `consent_version` 으로 남아, 그 고객이 어떤 문구에 동의했는지 알 수 있다. 예약·취소 규정의 "담당자가 …를 확인해 확정" 문구는 판매 유형을 따른다(`arrangeScope` — 현지착은 "골프장·숙소", 항공 포함은 "항공·골프장·숙소"). 바뀐 내용은 상수 위 주석에 적는다.
- **상담**: `POST /api/public/sgl/inquiries` → 상담 문의(`cms-inquiries`)에 쌓이고, 상담/예약 › 문의관리(`/inquiries`)에서 함께 본다.
- **공개 스위치**: 설정 › 고객 사이트의 "고객 사이트(/sgl) 공개"(`sgl_site_open`, 기본 꺼짐)를 켜야 고객에게 열린다. 꺼져 있으면 화면은 404, 공개 API 는 404 이고, 로그인한 관리자만 미리보기 띠와 함께 볼 수 있다(`src/lib/sgl/access.ts`). 켜기 전에 결제 설정의 입금 계좌가 실제 계좌인지 확인한다.
- 공개한 뒤에는 설정 › 기본 설정의 사이트 상태가 `maintenance` 면 점검 안내, `private` 이면 404(관리자는 미리보기).
- 화면: `src/app/sgl/_ui/`(히어로·검색·달력·카드·상세·폼), 스타일 `sgl.css`(모든 규칙이 `.sgl` 아래). 기본 사진·히어로 문구·지역 정보는 `src/lib/sgl/config.ts`. 사진을 지정하지 않은 상품은 분위기 예시 사진(Unsplash)을 쓰므로 실제 사진을 상품군에 넣는 것이 좋다.
- 공개 API(`/api/public/sgl/*`)는 인스턴스별 간이 호출 제한 + 허니팟만 있다. 대량 호출 방어는 Vercel Firewall 로 한다.

## 배포 (Vercel)
- 프로젝트: `planderdevs-projects/ai-gl` → https://ai-gl.vercel.app
- 저장소: Vercel Blob(비공개 스토어 `ai-gl-data`) — `BLOB_READ_WRITE_TOKEN` 이 있으면 `src/lib/store/blob-collection.ts` 가 `.data` 대신 사용. 최초 데이터는 `npm run seed:blob`(로컬 `.data` 업로드, `--force` 로 덮어쓰기).
- 접근 보호: `/login` 에서 이름을 입력하면 서명 쿠키 세션(30일)이 발급된다(`src/lib/auth/session.ts`, `src/proxy.ts`). `LOGIN_ALLOWED_IDS`(콤마 구분 이메일)에 있는 계정만 로그인되며, `APP_PASSWORD` 를 설정하면 공용 비밀번호도 요구. 자기 비밀번호를 쓰는 계정은 `LOGIN_ACCOUNTS`(`아이디:해시` 콤마 구분)에 넣는다 — 해시는 `npm run -s hash-password -- <아이디>` 로 만들고(평문은 넣지 않음) `vercel env add LOGIN_ACCOUNTS --environment production --sensitive --force` 후 재배포. 서명 키는 `AUTH_SECRET`. 크롤러는 `CRAWLER_API_KEY` 헤더로 통과. 계정별 관리자 계정은 `LOGIN_ADMIN_IDS`(위 “계정 역할 · 권한”).
- 크롤러는 배포 서버에서 실행되지 않는다(Chrome 없음). 로컬에서 `npm run crawl -- --all --server https://ai-gl.vercel.app --api-key <CRAWLER_API_KEY>`.
- 재배포: `vercel deploy --prod --yes`. 환경변수 확인: `vercel env ls`.

## SGL 마스터 데이터 시드 (`scripts/seed-sgl-masters.ts`)
```bash
npm run seed:sgl -- "~/Downloads/0309 벳부 카메노이호텔 ... .xlsx"   # 파일 생략 시 마스터만
npm run seed:blob -- --force                                        # 운영(Blob)에 반영 (fares·vehicle-fares 등 크롤링 산출물은 기본 제외, --only/--include-crawled)
```
지역별 호텔(다카마쓰 3 · 벳부 2 · 마쓰야마 3 · 후지 1), 골프장(벳부GC 쯔루미/유후 계약요금, 마쓰야마 9곳(요금 미확보), 후지 6곳 2026.7~10 요금, 세부),
차량 규칙(벳부 3박/4박, 시즈오카 렌터카)을 넣고, 0309 벳부 원가표가 있으면 타이베이(TI750/751) 벳부 상품 2개와 운임을 가져온다.
역산·예상값은 memo/notes 에 "확인 필요"로 표시되어 있다. 골프장 기간표는 **먼저 매칭되는 기간이 적용**되므로 특별요금 기간을 일반 기간보다 앞에 둔다.
