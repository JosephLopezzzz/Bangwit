"use client";

import { useEffect, useState } from "react";

type FishGuide = typeof import("@/lib/guide-match");

/** Loads the fish guide after the page is up, so the journal itself stays small and fast to open. */
export function useFishGuide(): FishGuide | null {
  const [guide, setGuide] = useState<FishGuide | null>(null);
  useEffect(() => {
    let active = true;
    import("@/lib/guide-match").then(
      (loaded) => {
        if (active) setGuide(loaded);
      },
      () => {
        /* The journal works without suggestions. */
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return guide;
}
