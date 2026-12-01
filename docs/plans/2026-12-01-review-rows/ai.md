# AI용 계획: 봉사자 리뷰 조건별 줄 + 맨 아래 문단

- 승인: 2026-12-01 이용자 "A로 진행해줘". B~D는 답이 없어 추천안(B① 조건 줄 모두 + 확인 못 한 줄은 고정 문장, C① 예산 줄 고정 문장, D① 이용자 화면 기존 칸 숨김).
- 추가 요청: 줄 입력칸은 토스 입력창(이름 위 작은 글씨, 옅은 회색 칸, 둥근 모서리, 초점 파랑) 참고. 검수를 마친 결과는 토스 거래내역 확인서처럼 모달 창(제목·닫기, 왼쪽 이름·오른쪽 값, 구역 구분선, 아래 안내).
- 1쪽 요약: `docs/plans/2026-12-01-review-rows/human.md`. 사람이 본 것은 1쪽 요약이고 이 파일이 실행 기준이다.
- 작업 트리: `.claude/worktrees/review-rows`(브랜치 `feat/demo7/review-rows`, github/main 8284bf8에서). 커밋·푸시는 이용자가 시킬 때.

## 완료 조건
- `apps/web`에서 `npm run check` 통과(lint·typecheck·단위).
- 단위 시험: 형식 왕복·옛 글, 줄 목록 순서·이름 바꾸기·예산 고정·긴 질문 제외·needs 없음, 줄 검사(금액·재고·없는 기종·주소), PUT 줄 이름 바꿔치기 거부·빈 줄 채움, 보내기 줄 구조 유지.
- DB(supabase) 변경 없음.

## 형식
- `review.text` = `라벨: 값` 줄들 + 빈 줄 + 문단(한 줄). 줄이 없으면 문단만(옛 형식과 같음).
- 줄: 요청 상품(기종 칸, AI 없음) → 예산(고정 "가격은 쇼핑몰에서 직접 확인해 주세요.", 편집 불가) → 상품 상태 조건(요청 condition) → 요청 qa 순서(원하는 제품·예산 제외, 원하는 옵션→선호 조건, 질문 20자 넘으면 제외, 같은 이름 중복 제외), 최대 10줄. needs가 없으면 줄 없음.
- 줄 값: 한 줄, 2문장 이하, AI 80자·편집 100자 이하, 기호·목록·금액·재고·없는 기종·주소·전화번호 금지. 걸린 AI 줄만 "봉사자가 확인하지 못했어요."로 바꾼다.
- 문단: 기존 검사. 편집 상한 800자(리뷰 jsonb 8000바이트 안).

## 바꿀 곳
`src/lib/reviewFormat.ts`(새), `researchReview.ts`, `researchReviewApi.ts`, `research/review/route.ts`, `researchResult.ts`, `resultInput.ts`(guideMax), `researchChatView.ts`, `ReviewCard.tsx`, `ReviewEditor.tsx`(새 `ReviewReceipt.tsx`), `SentChat.tsx`, `ResearchConversation.tsx`, 봉사자 CSS, `public/voice/requests.js`·`index.html`·`requests.css`.

## 멈춤 조건
- DB 함수·표를 바꿔야 하면 멈추고 묻는다.

## 진행 기록
날짜 | 단계 | 결과 | 근거
2026-12-01 | 구현 | 완료(커밋 전) | npm run check 종료 0, 단위 2316 통과. 새 e2e 2개 통과
2026-12-01 | 실패 1 | 고침 | public/voice/requests.js의 정규식 줄바꿈 깨짐으로 a-voice-home 6개 실패 → 고친 뒤 통과
2026-12-01 | e2e 기존 실패 | 기록 | research-chat 7개는 main 8284bf8에서도 실패(히어로 문구·양쪽 창). 이번 변경과 무관
2026-12-01 | 시험 기준 이동 | 기록 | resultInput 가이드 상한 시험 1000→2200(상한을 올림)
2026-12-01 | 훅 차단 1 | 우회 안 함 | 작업 트리 파일 목록에서 환경 파일 이름을 거르는 grep 명령이 guard.js에 막힘(키 값은 읽지 않음). 서버 설정은 playwright.config.ts에서 읽음
2026-12-01 | 로컬 확인 서버 | 실행 | review-rows에서 next start -p 3200(가짜 AI·메모리 저장소), 조건 있는 시험 요청 1건 접수
