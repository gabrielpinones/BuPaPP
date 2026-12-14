import type { MouseEvent } from "react";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

type PageSlot = number | "gap-start" | "gap-end";

export function pageSlots(page: number, pageCount: number): PageSlot[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, index) => index + 1);
  const slots: PageSlot[] = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pageCount - 1, page + 1);
  if (from > 2) slots.push("gap-start");
  for (let current = from; current <= to; current += 1) slots.push(current);
  if (to < pageCount - 1) slots.push("gap-end");
  slots.push(pageCount);
  return slots;
}

interface StopsPaginationProps {
  page: number;
  pageCount: number;
  hrefFor: (page: number) => string;
  onPageChange: (page: number) => void;
}

export function StopsPagination({ page, pageCount, hrefFor, onPageChange }: StopsPaginationProps) {
  if (pageCount <= 1) return null;

  const go = (target: number) => (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (target >= 1 && target <= pageCount && target !== page) onPageChange(target);
  };
  const disabledClass = "pointer-events-none opacity-50";

  return (
    <Pagination aria-label="Paginación de paraderos" className="mx-0 w-auto justify-end">
      <PaginationContent>
        <PaginationItem>
          <PaginationPrevious
            href={hrefFor(Math.max(1, page - 1))}
            onClick={go(page - 1)}
            text="Anterior"
            aria-label="Página anterior"
            aria-disabled={page === 1}
            tabIndex={page === 1 ? -1 : undefined}
            className={page === 1 ? disabledClass : undefined}
          />
        </PaginationItem>
        {pageSlots(page, pageCount).map((slot) =>
          typeof slot === "number" ? (
            <PaginationItem key={slot}>
              <PaginationLink
                href={hrefFor(slot)}
                onClick={go(slot)}
                isActive={slot === page}
                aria-label={`Página ${slot}`}
              >
                {slot}
              </PaginationLink>
            </PaginationItem>
          ) : (
            <PaginationItem key={slot}>
              <PaginationEllipsis />
            </PaginationItem>
          ),
        )}
        <PaginationItem>
          <PaginationNext
            href={hrefFor(Math.min(pageCount, page + 1))}
            onClick={go(page + 1)}
            text="Siguiente"
            aria-label="Página siguiente"
            aria-disabled={page === pageCount}
            tabIndex={page === pageCount ? -1 : undefined}
            className={page === pageCount ? disabledClass : undefined}
          />
        </PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}
