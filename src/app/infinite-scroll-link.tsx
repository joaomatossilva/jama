"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef } from "react";

type InfiniteScrollLinkProps = {
  href: string;
  children: ReactNode;
};

export function InfiniteScrollLink({ href, children }: InfiniteScrollLinkProps) {
  const router = useRouter();
  const sentinelRef = useRef<HTMLParagraphElement>(null);
  const didNavigateRef = useRef(false);

  useEffect(() => {
    didNavigateRef.current = false;
  }, [href]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (!entry?.isIntersecting || didNavigateRef.current) {
          return;
        }

        didNavigateRef.current = true;
        router.push(href, { scroll: false });
      },
      { rootMargin: "256px 0px" }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [href, router]);

  return (
    <p ref={sentinelRef} data-infinite-scroll="true">
      <Link href={href}>{children}</Link>
    </p>
  );
}
