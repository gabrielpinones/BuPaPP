import { useId, type ReactNode } from "react";
import { ChartNoAxesColumn } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export interface SummaryRow {
  label: string;
  value: string;
}

interface ChartCardProps {
  title: string;
  description: string;
  loading: boolean;
  empty: boolean;
  emptyMessage: string;
  summaryHeaders: [string, string];
  summary: SummaryRow[];
  className?: string;
  children: ReactNode;
}

export function ChartCard({
  title,
  description,
  loading,
  empty,
  emptyMessage,
  summaryHeaders,
  summary,
  className,
  children,
}: ChartCardProps) {
  const titleId = useId();

  return (
    <Card className={cn("min-w-0", className)} aria-labelledby={titleId} role="region">
      <CardHeader>
        <CardTitle>
          <h2 id={titleId} className="text-base font-semibold">
            {title}
          </h2>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex-1">
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : empty ? (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed text-center text-sm text-muted-foreground">
            <ChartNoAxesColumn className="size-6" aria-hidden="true" />
            <p>{emptyMessage}</p>
          </div>
        ) : (
          <>
            <div aria-hidden="true">{children}</div>
            <table className="sr-only">
              <caption>{title}</caption>
              <thead>
                <tr>
                  <th scope="col">{summaryHeaders[0]}</th>
                  <th scope="col">{summaryHeaders[1]}</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td>{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  );
}
