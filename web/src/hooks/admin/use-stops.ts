"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiFetch } from "@/lib/api/client";
import {
  adminStopListSchema,
  adminStopSchema,
  deleteStopResponseSchema,
  type AdminStop,
} from "@/lib/api/schemas";
import type { StopCreatePayload, StopPatchPayload } from "@/lib/admin/stop-form";
import { STATS_QUERY_KEY } from "./use-stats";

export const STOPS_QUERY_KEY = ["admin", "stops"] as const;

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return "Ocurrió un error inesperado";
}

/** Los errores que el formulario o el diálogo muestran en su lugar no van también al toast. */
function shownInline(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    ((error.code === "VALIDATION_ERROR" && error.fieldIssues.length > 0) || error.code === "IN_USE")
  );
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: STOPS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: STATS_QUERY_KEY }),
    ]);
}

function onMutationError(prefix: string) {
  return (error: unknown) => {
    if (!shownInline(error)) toast.error(`${prefix}: ${errorMessage(error)}`);
  };
}

export function useStops() {
  return useQuery({
    queryKey: STOPS_QUERY_KEY,
    queryFn: ({ signal }) => apiFetch("/admin/stops", { schema: adminStopListSchema, signal }),
  });
}

export function useCreateStop() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (payload: StopCreatePayload) =>
      apiFetch("/admin/stops", { method: "POST", body: payload, schema: adminStopSchema }),
    onSuccess: async (stop) => {
      toast.success(`Paradero ${stop.code} creado`);
      await invalidate();
    },
    onError: onMutationError("No se pudo crear el paradero"),
  });
}

export function useUpdateStop() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: StopPatchPayload }) =>
      apiFetch(`/admin/stops/${id}`, { method: "PATCH", body: patch, schema: adminStopSchema }),
    onSuccess: async (stop) => {
      toast.success(`Paradero ${stop.code} actualizado`);
      await invalidate();
    },
    onError: onMutationError("No se pudo guardar el paradero"),
  });
}

export function useToggleStop({ inlineErrors = false }: { inlineErrors?: boolean } = {}) {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (stop: AdminStop) =>
      apiFetch(`/admin/stops/${stop.id}`, {
        method: "PATCH",
        body: { isActive: !stop.isActive },
        schema: adminStopSchema,
      }),
    onSuccess: async (stop) => {
      toast.success(`Paradero ${stop.code} ${stop.isActive ? "activado" : "desactivado"}`);
      await invalidate();
    },
    onError: (error: unknown) => {
      if (!inlineErrors) toast.error(`No se pudo cambiar el estado: ${errorMessage(error)}`);
    },
  });
}

export function useDeleteStop() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (stop: AdminStop) =>
      apiFetch(`/admin/stops/${stop.id}`, { method: "DELETE", schema: deleteStopResponseSchema }),
    onSuccess: async (_result, stop) => {
      toast.success(`Paradero ${stop.code} eliminado`);
      await invalidate();
    },
    onError: onMutationError("No se pudo eliminar el paradero"),
  });
}
