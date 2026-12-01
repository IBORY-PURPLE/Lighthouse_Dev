"use client";

import { useEffect, useRef, type Ref } from "react";
import { parseReview } from "@/lib/reviewFormat";

/**
 * 리뷰 글 보기: 이용자 요청 조건별 줄(왼쪽 이름·오른쪽 내용) 다음 맨 아래 문단.
 * 줄이 없는 옛 리뷰는 문단만 보인다. 화면 낭독기도 이 순서(줄 → 문단)로 읽는다.
 */
export function ReviewSheet({ text, testId }: { text: string; testId?: string }) {
  const { rows, paragraph } = parseReview(text);
  if (rows.length === 0) {
    return (
      <p className="vc-review-body" data-testid={testId}>
        {paragraph}
      </p>
    );
  }
  return (
    <div className="vc-receipt-sheet" data-testid={testId}>
      <dl className="vc-receipt-rows">
        {rows.map((row) => (
          <div key={row.label} className="vc-receipt-row">
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
      <div className="vc-receipt-para">
        <p className="vc-receipt-sub">리뷰</p>
        <p className="vc-review-body">{paragraph}</p>
      </div>
    </div>
  );
}

/**
 * 검수를 마친 리뷰의 결과 창(모달). 토스 거래내역 확인서처럼 제목·닫기, 조건별 줄, 맨 아래 문단, 안내 글을 한 장에 보인다.
 * 네이티브 dialog(showModal)라 바깥은 눌리지 않고 Esc로 닫힌다. [보내기]는 sendRef로 초점을 받는다.
 */
export function ReviewResultDialog({
  open,
  text,
  sending,
  sendRef,
  onClose,
  onEdit,
  onSend,
}: {
  open: boolean;
  text: string;
  sending: boolean;
  sendRef: Ref<HTMLButtonElement>;
  onClose: () => void;
  onEdit: () => void;
  onSend: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="vc-receipt-dialog"
      aria-labelledby="vc-receipt-title"
      data-testid="review-result"
      onClose={onClose}
      onClick={(event) => {
        // 어두운 바깥(dialog 자신)을 누르면 닫는다. 안쪽 카드를 누른 것은 무시한다.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="vc-receipt">
        <header className="vc-receipt-head">
          <h2 id="vc-receipt-title" className="vc-receipt-title">
            이용자에게 보낼 리뷰
          </h2>
          <button type="button" className="vc-receipt-close" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <div className="vc-review-tags">
          <span className="vc-tag vc-tag--ink">봉사자 검수 완료</span>
          <span className="vc-tag">VoiceOver로 읽혀요</span>
        </div>
        <ReviewSheet text={text} testId="review-result-body" />
        <p className="vc-receipt-foot">
          보내면 이용자에게 이 순서대로 전해지고 화면 낭독기가 위에서부터 읽어요. 보낸 뒤에는 고칠 수 없어요.
        </p>
        <div className="vc-receipt-actions">
          <button type="button" className="vc-btn" onClick={onEdit}>
            다시 편집하기
          </button>
          <button
            ref={sendRef}
            type="button"
            className="vc-btn vc-btn--ink"
            aria-disabled={sending ? true : undefined}
            onClick={() => {
              if (!sending) onSend();
            }}
          >
            보내기
          </button>
        </div>
        <p className="vc-receipt-brand" aria-hidden="true">
          LightHouse
        </p>
      </div>
    </dialog>
  );
}
