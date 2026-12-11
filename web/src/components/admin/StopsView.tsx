"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { errorMessage, useStops, useToggleStop } from "@/hooks/admin/use-stops";
import { useStopsViewState } from "@/hooks/admin/use-stops-view-state";
import type { AdminStop } from "@/lib/api/schemas";
import { DeleteStopDialog } from "./DeleteStopDialog";
import { StopDetailSheet } from "./StopDetailSheet";
import { StopFormDialog } from "./StopFormDialog";
import { StopsTable, type StopAction } from "./StopsTable";
import { StopsToolbar } from "./StopsToolbar";

type Panel =
  | { kind: "none" }
  | { kind: "form"; stop: AdminStop | null }
  | { kind: "detail"; stop: AdminStop }
  | { kind: "delete"; stop: AdminStop };

const NONE: Panel = { kind: "none" };

export function StopsView() {
  const pathname = usePathname();
  const [state, update] = useStopsViewState();
  const stops = useStops();
  const toggleStop = useToggleStop();
  const [panel, setPanel] = useState<Panel>(NONE);

  function handleAction(action: StopAction, stop: AdminStop) {
    if (action === "toggle") toggleStop.mutate(stop);
    else if (action === "detail") setPanel({ kind: "detail", stop });
    else if (action === "edit") setPanel({ kind: "form", stop });
    else setPanel({ kind: "delete", stop });
  }

  return (
    <>
      <StopsToolbar
        state={state}
        onChange={update}
        onCreate={() => setPanel({ kind: "form", stop: null })}
      />
      <StopsTable
        stops={stops.data}
        loading={stops.isPending}
        error={stops.isError ? errorMessage(stops.error) : null}
        state={state}
        onChange={update}
        onRetry={() => void stops.refetch()}
        onAction={handleAction}
        pathname={pathname}
      />
      <StopFormDialog
        open={panel.kind === "form"}
        stop={panel.kind === "form" ? panel.stop : null}
        onOpenChange={(open) => !open && setPanel(NONE)}
      />
      <StopDetailSheet
        stop={panel.kind === "detail" ? panel.stop : null}
        onOpenChange={(open) => !open && setPanel(NONE)}
        onEdit={(stop) => setPanel({ kind: "form", stop })}
      />
      <DeleteStopDialog
        stop={panel.kind === "delete" ? panel.stop : null}
        onClose={() => setPanel(NONE)}
      />
    </>
  );
}
