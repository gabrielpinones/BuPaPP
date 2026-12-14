"use client";

import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api/client";
import { statsOverviewSchema } from "@/lib/api/schemas";

export const STATS_QUERY_KEY = ["admin", "stats"] as const;

export function useStats() {
  return useQuery({
    queryKey: STATS_QUERY_KEY,
    queryFn: ({ signal }) =>
      apiFetch("/admin/stats/overview", { schema: statsOverviewSchema, signal }),
  });
}
