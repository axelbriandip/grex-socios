"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";

function NavigationProgressInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [state, setState] = React.useState<"idle" | "loading" | "finishing">(
    "idle"
  );
  const [progress, setProgress] = React.useState(0);
  const timerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);

  const stopTimer = React.useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const startProgress = React.useCallback(() => {
    stopTimer();
    setState("loading");
    setProgress(18);
    timerRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        const step = prev < 50 ? 12 : prev < 75 ? 6 : 2;
        return Math.min(90, prev + step);
      });
    }, 180);
  }, [stopTimer]);

  // Al cambiar la ruta o query params, completamos la barra suavemente
  React.useEffect(() => {
    stopTimer();
    if (state === "loading") {
      setProgress(100);
      setState("finishing");
      const doneTimer = setTimeout(() => {
        setState("idle");
        setProgress(0);
      }, 220);
      return () => clearTimeout(doneTimer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, searchParams]);

  // Interceptar clics en enlaces internos <a> para reaccionar al instante
  React.useEffect(() => {
    function handleDocumentClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;

      const href = anchor.getAttribute("href");
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        anchor.target === "_blank" ||
        anchor.hasAttribute("download")
      ) {
        return;
      }

      try {
        const destUrl = new URL(anchor.href, window.location.href);
        if (destUrl.origin !== window.location.origin) return;
        // No disparar para descargas de PDF o APIs
        if (destUrl.pathname.startsWith("/api/")) return;

        const currentFull = window.location.pathname + window.location.search;
        const nextFull = destUrl.pathname + destUrl.search;
        if (currentFull === nextFull) return;

        startProgress();
      } catch {
        // Ignorar URLs malformadas
      }
    }

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
      stopTimer();
    };
  }, [startProgress, stopTimer]);

  if (state === "idle") return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] bg-transparent"
    >
      <div
        className="h-full bg-[var(--club-primary)] transition-all duration-200 ease-out"
        style={{
          width: `${progress}%`,
          opacity: state === "finishing" ? 0 : 1,
        }}
      />
    </div>
  );
}

export function NavigationProgress() {
  return (
    <React.Suspense fallback={null}>
      <NavigationProgressInner />
    </React.Suspense>
  );
}
