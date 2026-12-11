"use client";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { parseViewState, serializeViewState, type StopsViewState } from "@/lib/admin/stops-url";

export function useStopsViewState() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const state = useMemo(() => parseViewState(searchParams), [searchParams]);

  const update = useCallback(
    (changes: Partial<StopsViewState>) => {
      const resetsPage =
        "q" in changes || "sector" in changes || "status" in changes || "sort" in changes;
      const next: StopsViewState = {
        ...parseViewState(new URLSearchParams(window.location.search)),
        ...(resetsPage ? { page: 1 } : null),
        ...changes,
      };
      const query = serializeViewState(next);
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );

  return [state, update] as const;
}
