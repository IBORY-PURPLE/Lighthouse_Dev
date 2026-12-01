"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { REVIEW_MAX, REVIEW_MIN } from "@/lib/researchChatView";
import {
  formatReview,
  parseReview,
  REVIEW_PARAGRAPH_MAX,
  ROW_BUDGET,
  ROW_EDIT_MAX,
  ROW_NOT_FOUND,
} from "@/lib/reviewFormat";

/** 예산 줄(서버 줄 목록에서 이름이 '예산'인 줄은 이것 하나다). */
const isPriceRow = (label: string) => label === "예산";

/**
 * 리뷰 편집. 조건별 줄이 있으면 줄마다 입력칸(토스 입력창처럼 이름 위·옅은 회색 칸)과 맨 아래 문단 칸,
 * 없으면(옛 리뷰) 문단 칸 하나. 예산 줄에는 봉사자가 구매 화면에서 확인한 가격을 쓴다(비우면 기본 문장으로 보낸다).
 * 서버가 막으면(422) 이유를 맨 위 경고와 그 줄 아래에 함께 보이고 입력은 그대로 둔다. 문단 칸에서는 Enter가 줄바꿈이다.
 */
export function ReviewEditor({
  initial,
  busy,
  reasons,
  onCancel,
  onFinish,
}: {
  initial: string;
  busy: boolean;
  reasons: string[];
  onCancel: () => void;
  onFinish: (text: string) => void;
}) {
  const parsed = useMemo(() => parseReview(initial), [initial]);
  const rows = parsed.rows;
  // 예산 줄이 아직 기본 문장이면 빈 칸으로 열어 확인한 가격을 바로 쓰게 한다.
  const [values, setValues] = useState(() =>
    rows.map((row) => (isPriceRow(row.label) && row.value === ROW_BUDGET ? "" : row.value)),
  );
  const [text, setText] = useState(parsed.paragraph);
  const firstRef = useRef<HTMLTextAreaElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const target = firstRef.current ?? areaRef.current;
    if (!target) return;
    target.focus();
    target.setSelectionRange(target.value.length, target.value.length);
  }, []);

  const withRows = rows.length > 0;
  const paragraphMax = withRows ? REVIEW_PARAGRAPH_MAX : REVIEW_MAX;
  const length = [...text.trim()].length;
  const short = length < REVIEW_MIN;
  const long = length > paragraphMax;
  const rowLong = values.some((value) => [...value.trim()].length > ROW_EDIT_MAX);
  const blocked = busy || short || long || rowLong;

  const reasonFor = (label: string) =>
    reasons.filter((reason) => reason.startsWith(`${label}: `)).map((reason) => reason.slice(label.length + 2));
  const paragraphReasons = reasonFor("리뷰 문단");

  const finish = () => {
    if (blocked) return;
    if (!withRows) {
      onFinish(text.trim());
      return;
    }
    const filled = rows.map((row, index) => ({
      label: row.label,
      value: values[index].trim() || (isPriceRow(row.label) ? ROW_BUDGET : ROW_NOT_FOUND),
    }));
    onFinish(formatReview(filled, text));
  };

  return (
    <section className="vc-card vc-card--review is-editing" aria-label="리뷰 편집">
      <div className="vc-review-head">
        <h3 className="vc-review-title">{withRows ? "조건별 줄과 리뷰 편집 중" : "리뷰 문단 편집 중"}</h3>
      </div>
      {reasons.length > 0 && (
        <div role="alert" className="vc-alert">
          <p className="vc-alert-title">아직 검수를 마칠 수 없어요.</p>
          <ul>
            {reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
      {withRows && (
        <div className="vc-fields">
          {rows.map((row, index) => {
            const id = `vc-row-${index}`;
            const price = isPriceRow(row.label);
            const errors = reasonFor(row.label);
            const count = [...values[index].trim()].length;
            const over = count > ROW_EDIT_MAX;
            const ref = index === 0 ? firstRef : undefined;
            return (
              <div key={row.label} className="vc-field" data-invalid={errors.length > 0 || over ? "true" : undefined}>
                <div className="vc-field-top">
                  <label htmlFor={id} className="vc-field-label">
                    {row.label}
                  </label>
                  <span className="vc-field-count" aria-hidden="true">
                    {count}/{ROW_EDIT_MAX}
                  </span>
                </div>
                <textarea
                  ref={ref}
                  id={id}
                  className="vc-field-input"
                  rows={2}
                  value={values[index]}
                  placeholder={price ? "예: 32만 9천 원이에요. 예산 안이에요." : undefined}
                  aria-invalid={errors.length > 0 || over ? true : undefined}
                  aria-describedby={`${id}-note`}
                  onKeyDown={(event) => {
                    // 줄 값은 한 줄이다. Enter로 줄바꿈하지 않는다.
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  onChange={(event) => {
                    const next = event.target.value.replace(/\s*\n\s*/g, " ");
                    setValues((prev) => prev.map((value, at) => (at === index ? next : value)));
                  }}
                />
                <p id={`${id}-note`} className={errors.length > 0 || over ? "vc-field-error" : "vc-field-note"}>
                  {errors.length > 0
                    ? errors.join(" ")
                    : over
                      ? `${ROW_EDIT_MAX}자 이하로 줄여 주세요.`
                      : price
                        ? `구매 화면에서 확인한 가격을 적어 주세요. 비워 두면 '${ROW_BUDGET}'로 보내요.`
                        : "확인하지 못했으면 비워 두세요. 보낼 때 '확인하지 못했어요'로 채워요."}
                </p>
              </div>
            );
          })}
        </div>
      )}
      <div className="vc-field vc-field--para" data-invalid={paragraphReasons.length > 0 || long ? "true" : undefined}>
        <div className="vc-field-top">
          <label htmlFor="vc-review-text" className="vc-field-label">
            {withRows ? "맨 아래 리뷰 문단" : "이용자에게 보낼 리뷰 문단"}
          </label>
          <span className="vc-field-count" data-testid="review-count">
            글자 수 {length}자
          </span>
        </div>
        <textarea
          ref={areaRef}
          id="vc-review-text"
          className="vc-field-input vc-review-text"
          value={text}
          rows={7}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={paragraphReasons.length > 0 || long ? true : undefined}
          aria-describedby="vc-review-hint"
        />
        <p id="vc-review-hint" className={paragraphReasons.length > 0 ? "vc-field-error" : "vc-field-note"}>
          {paragraphReasons.length > 0
            ? paragraphReasons.join(" ")
            : short
              ? `${REVIEW_MIN}자 이상 적어 주세요.`
              : long
                ? `${paragraphMax}자 이하로 줄여 주세요.`
                : withRows
                  ? "문단에는 가격·재고를 넣지 않아요. 가격은 '예산' 줄에 적어 주세요. 봉사자님이 직접 겪은 일만 써 주세요."
                  : "가격 숫자와 품절 정보는 넣지 않아요. 봉사자님이 직접 겪은 일만 써 주세요."}
        </p>
      </div>
      <div className="vc-review-actions">
        <button type="button" className="vc-btn" onClick={onCancel}>
          편집 취소
        </button>
        <button type="button" className="vc-btn vc-btn--ink" aria-disabled={blocked ? true : undefined} onClick={finish}>
          검수 마치기
        </button>
      </div>
    </section>
  );
}
