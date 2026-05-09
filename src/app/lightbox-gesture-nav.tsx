"use client";

import { useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type LightboxGestureNavProps = {
  previousHref?: string;
  nextHref?: string;
  children: ReactNode;
};

const SWIPE_THRESHOLD_PX = 48;

export function LightboxGestureNav({ previousHref, nextHref, children }: LightboxGestureNavProps) {
  const router = useRouter();
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);

  function navigate(href: string | undefined) {
    if (href) {
      router.push(href);
    }
  }

  return (
    <div
      data-lightbox-gesture-nav="true"
      tabIndex={0}
      role="group"
      aria-label="Lightbox gesture and keyboard navigation region"
      className="outline-none"
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          navigate(previousHref);
        }
        if (event.key === "ArrowRight") {
          event.preventDefault();
          navigate(nextHref);
        }
      }}
      onTouchStart={(event) => {
        const touch = event.changedTouches[0];
        if (!touch) {
          return;
        }
        touchStartX.current = touch.clientX;
        touchStartY.current = touch.clientY;
      }}
      onTouchEnd={(event) => {
        const touch = event.changedTouches[0];
        const startX = touchStartX.current;
        const startY = touchStartY.current;
        touchStartX.current = null;
        touchStartY.current = null;

        if (!touch || startX === null || startY === null) {
          return;
        }

        const deltaX = touch.clientX - startX;
        const deltaY = touch.clientY - startY;
        if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX || Math.abs(deltaX) < Math.abs(deltaY)) {
          return;
        }

        if (deltaX > 0) {
          navigate(previousHref);
          return;
        }

        navigate(nextHref);
      }}
    >
      {children}
    </div>
  );
}
