import { useEffect, useRef, useState } from 'react';

export default function Modal({
  onClose,
  children,
  widthClass = 'w-full max-w-md',
  titleId,
  descriptionId,
  initialFocusRef,
  closeOnOverlayClick = false,
}) {
  const containerRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const closeTimerRef = useRef(null);
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    function handleKey(e) {
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === 'Tab') {
        const focusable = containerRef.current?.querySelectorAll(
          "a[href], button, textarea, input, select, [tabindex]:not([tabindex='-1'])"
        );
        if (!focusable || focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', handleKey);

    const firstInput = containerRef.current?.querySelector(
      "a[href], button, textarea, input, select, [tabindex]:not([tabindex='-1'])"
    );
    if (initialFocusRef?.current) {
      initialFocusRef.current.focus();
    } else {
      firstInput?.focus();
    }

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const visibleTimer = window.setTimeout(() => setVisible(true), 10);

    return () => {
      window.clearTimeout(visibleTimer);
      window.clearTimeout(closeTimerRef.current);
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = originalOverflow;
      if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
    };
  }, [initialFocusRef]);

  function handleClose() {
    setClosing(true);
    setVisible(false);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => onCloseRef.current(), 300);
  }

  function handleOverlayClick(e) {
    if (e.target !== e.currentTarget) return;
    e.stopPropagation();
    if (!closeOnOverlayClick) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    handleClose();
  }

  return (
    <div
      className={`fixed inset-0 bg-black bg-opacity-40 flex items-center justify-center z-50 transition-opacity duration-300 px-4 ${visible && !closing ? 'opacity-100' : 'opacity-0'}`}
      role="presentation"
      onClick={closeOnOverlayClick ? handleOverlayClick : undefined}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className={`bg-white dark:bg-gray-800 p-6 rounded-lg shadow-lg space-y-4 transform transition-all duration-300 ${visible && !closing ? 'scale-100 opacity-100' : 'scale-95 opacity-0'} ${widthClass} max-h-[85vh] overflow-y-auto`}
      >
        {children}
      </div>
    </div>
  );
}
