"use client";

import { forwardRef, useRef } from "react";
import type { ReviewState } from "@/lib/researchClient";
import { ReviewResultDialog, ReviewSheet } from "./ReviewReceipt";

/**
 * 이용자에게 보낼 리뷰. 조건별 줄이 있으면 줄 다음 맨 아래 문단으로 보인다.
 * draft면 "AI 초안"과 [검수하기]. confirmed면 "봉사자 검수 완료"와 [결과 보기]. 결과 창(모달)은 부모가 연다(검수를 마친 순간).
 * [보내기]는 결과 창 안에 있다. 칸이 바뀌면 서버가 draft로 되돌린다.
 */
export const ReviewCard = forwardRef<
  HTMLButtonElement,
  {
    review: ReviewState;
    sending: boolean;
    /** 결과 창이 열려 있나(부모가 정한다). */
    resultOpen: boolean;
    onResultOpen: (open: boolean) => void;
    onEdit: () => void;
    onSend: () => void;
  }
>(function ReviewCard({ review, sending, resultOpen, onResultOpen, onEdit, onSend }, sendRef) {
  const confirmed = review.status === "confirmed";
  const openRef = useRef<HTMLButtonElement>(null);

  return (
    <section className="vc-card vc-card--review" aria-label="이용자에게 보낼 리뷰" data-state={confirmed ? "confirmed" : "draft"}>
      <div className="vc-review-tags">
        {confirmed ? (
          <>
            <span className="vc-tag vc-tag--ink">봉사자 검수 완료</span>
            <span className="vc-tag">VoiceOver로 읽혀요</span>
          </>
        ) : (
          <>
            <span className="vc-tag">AI 초안</span>
            <span className="vc-tag vc-tag--check">검수 전</span>
          </>
        )}
      </div>
      <ReviewSheet text={review.text ?? ""} />
      <p className="vc-review-hint">
        {confirmed
          ? "결과 보기를 눌러 이용자에게 갈 모습을 확인하고 보내 주세요."
          : "AI가 만든 초안이에요. 검수하기를 눌러 직접 읽고 고친 뒤 검수를 마쳐야 보낼 수 있어요."}
      </p>
      <div className="vc-review-actions">
        <button type="button" className="vc-btn" onClick={onEdit}>
          {confirmed ? "다시 편집하기" : "검수하기"}
        </button>
        {confirmed && (
          <button ref={openRef} type="button" className="vc-btn vc-btn--ink" onClick={() => onResultOpen(true)}>
            결과 보기
          </button>
        )}
      </div>
      {confirmed && (
        <ReviewResultDialog
          open={resultOpen && confirmed}
          text={review.text ?? ""}
          sending={sending}
          sendRef={sendRef}
          onClose={() => {
            if (!resultOpen) return;
            onResultOpen(false);
            openRef.current?.focus();
          }}
          onEdit={() => {
            onResultOpen(false);
            onEdit();
          }}
          onSend={onSend}
        />
      )}
    </section>
  );
});
