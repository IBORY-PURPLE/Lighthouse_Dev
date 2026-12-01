// 리뷰 글 형식(브라우저·서버 공용). 저장소는 리뷰를 글 한 칸(review.text)으로만 두므로,
// 이용자 요청 조건별 줄과 맨 아래 문단을 한 글에 담는다: "라벨: 값" 줄들 + 빈 줄 + 문단.
// 줄이 없으면 문단만이라 옛 리뷰(한 문단)와 같다. public/voice/requests.js에 같은 읽기 함수가 있다(바꾸면 같이 바꾼다).

export interface ReviewRow {
  label: string;
  value: string;
}

export interface ReviewParts {
  rows: ReviewRow[];
  paragraph: string;
}

/** 봉사자 자료로 확인하지 못한 줄에 쓰는 고정 문장. */
export const ROW_NOT_FOUND = "봉사자가 확인하지 못했어요.";
/**
 * 예산 줄의 기본 문장. AI는 가격을 알 수 없어 초안은 늘 이 문장이다.
 * 봉사자는 구매 화면에서 확인한 가격으로 바꿀 수 있고, 비워 두면 이 문장으로 보낸다.
 */
export const ROW_BUDGET = "가격은 쇼핑몰에서 직접 확인해 주세요.";
/** 봉사자가 고칠 때 줄 하나의 최대 글자 수. */
export const ROW_EDIT_MAX = 100;
/** 줄이 있을 때 문단 최대 글자 수(리뷰 저장 칸 8,000바이트 안에 줄 10개와 함께 들어가게). */
export const REVIEW_PARAGRAPH_MAX = 800;

/** 줄 이름 최대 글자 수. */
export const ROW_LABEL_MAX = 20;
const ROW_LINE = /^([^:\n]{1,20}): (\S.*)$/;

const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();

/** 줄과 문단을 저장할 글 하나로 만든다. 줄이 없으면 문단만. */
export function formatReview(rows: readonly ReviewRow[], paragraph: string): string {
  const body = oneLine(paragraph);
  const lines = rows.map((row) => `${oneLine(row.label)}: ${oneLine(row.value)}`);
  return lines.length === 0 ? body : `${lines.join("\n")}\n\n${body}`;
}

/** 저장된 글을 줄과 문단으로 나눈다. 모양이 맞지 않으면(옛 리뷰) 줄 없이 글 전체가 문단이다. */
export function parseReview(text: string): ReviewParts {
  const normalized = text.replace(/\r\n?/g, "\n").trim();
  const split = normalized.indexOf("\n\n");
  if (split < 0) return { rows: [], paragraph: normalized };
  const head = normalized.slice(0, split).split("\n");
  const rows: ReviewRow[] = [];
  for (const line of head) {
    const match = ROW_LINE.exec(line.trim());
    if (!match) return { rows: [], paragraph: normalized };
    rows.push({ label: match[1].trim(), value: match[2].trim() });
  }
  return { rows, paragraph: oneLine(normalized.slice(split + 2)) };
}
