"use client";

import { useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { errorMessage, useDeleteStop, useToggleStop } from "@/hooks/admin/use-stops";
import { ApiError } from "@/lib/api/client";
import type { AdminStop } from "@/lib/api/schemas";

interface DeleteStopDialogProps {
  stop: AdminStop | null;
  onClose: () => void;
}

function DeleteStopBody({ stop, onClose }: { stop: AdminStop; onClose: () => void }) {
  const deleteStop = useDeleteStop();
  const toggleStop = useToggleStop({ inlineErrors: true });
  const [conflict, setConflict] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = deleteStop.isPending || toggleStop.isPending;

  async function confirmDelete() {
    setFailure(null);
    try {
      await deleteStop.mutateAsync(stop);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.code === "IN_USE") setConflict(error.message);
      else setFailure(errorMessage(error));
    }
  }

  async function deactivateInstead() {
    setFailure(null);
    try {
      await toggleStop.mutateAsync(stop);
      onClose();
    } catch (error) {
      setFailure(errorMessage(error));
    }
  }

  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>
          Eliminar el paradero <span className="font-mono">{stop.code}</span>
        </AlertDialogTitle>
        <AlertDialogDescription>
          Vas a eliminar «{stop.name}» del catálogo. Esta acción no se puede deshacer.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {conflict && (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>No se puede eliminar</AlertTitle>
          <AlertDescription>
            <p>{conflict}</p>
            <p>
              {stop.isActive
                ? "Puedes desactivarlo para que deje de aparecer en la app."
                : "El paradero ya está inactivo."}
            </p>
          </AlertDescription>
        </Alert>
      )}
      {failure && (
        <Alert variant="destructive">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
        {conflict ? (
          stop.isActive &&
          !failure && (
            <Button onClick={deactivateInstead} disabled={busy}>
              {toggleStop.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              Desactivar en su lugar
            </Button>
          )
        ) : (
          <Button variant="destructive" onClick={confirmDelete} disabled={busy}>
            {deleteStop.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            Eliminar
          </Button>
        )}
      </AlertDialogFooter>
    </>
  );
}

export function DeleteStopDialog({ stop, onClose }: DeleteStopDialogProps) {
  return (
    <AlertDialog open={stop !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        {stop && <DeleteStopBody key={stop.id} stop={stop} onClose={onClose} />}
      </AlertDialogContent>
    </AlertDialog>
  );
}
