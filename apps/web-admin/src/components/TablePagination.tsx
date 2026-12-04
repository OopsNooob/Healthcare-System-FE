import { useTranslation } from "react-i18next";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@repo/ui/components/ui/pagination";

export interface TablePaginationProps {
  page: number;
  mode?: "pages" | "cursor";
  totalPages?: number;
  totalItems?: number;
  pageSize?: number;
  shownCount?: number;
  hasNextPage?: boolean;
  disabled?: boolean;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

type VisiblePageEntry = number | "ellipsis-left" | "ellipsis-right";

function getVisiblePages(currentPage: number, totalPages: number): VisiblePageEntry[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const windowStart = Math.max(2, currentPage - 1);
  const windowEnd = Math.min(totalPages - 1, currentPage + 1);
  const items: VisiblePageEntry[] = [1];

  if (windowStart > 2) {
    items.push("ellipsis-left");
  }

  for (let p = windowStart; p <= windowEnd; p++) {
    items.push(p);
  }

  if (windowEnd < totalPages - 1) {
    items.push("ellipsis-right");
  }

  items.push(totalPages);
  return items;
}

export function TablePagination({
  page,
  mode = "pages",
  totalPages = 1,
  totalItems,
  pageSize,
  shownCount,
  hasNextPage = false,
  disabled = false,
  onPageChange,
  className,
}: TablePaginationProps) {
  const { t } = useTranslation();

  const safeTotalPages = Math.max(1, totalPages);
  const safePage =
    mode === "cursor"
      ? Math.max(1, page)
      : Math.min(Math.max(1, page), safeTotalPages);

  let summaryText: string;
  if (mode === "cursor") {
    summaryText = t("common.pagination.showingCursor", {
      page: safePage,
      count: shownCount ?? 0,
    });
  } else if (totalItems !== undefined) {
    if (totalItems === 0 || (shownCount !== undefined && shownCount === 0)) {
      summaryText = t("common.pagination.empty");
    } else if (pageSize && pageSize > 0) {
      const from = (safePage - 1) * pageSize + 1;
      const to = Math.min(totalItems, from + (shownCount ?? pageSize) - 1);
      summaryText = t("common.pagination.showingRange", {
        from,
        to,
        total: totalItems,
      });
    } else {
      summaryText = t("common.pagination.showingOf", {
        shown: shownCount ?? 0,
        total: totalItems,
      });
    }
  } else {
    summaryText = t("common.pagination.pageOf", {
      page: safePage,
      totalPages: safeTotalPages,
    });
  }

  const isPrevDisabled = disabled || safePage <= 1;
  const isNextDisabled =
    disabled || (mode === "cursor" ? !hasNextPage : safePage >= safeTotalPages);

  const visiblePages =
    mode === "pages" ? getVisiblePages(safePage, safeTotalPages) : [];

  const handleGoToPage = (targetPage: number) => {
    if (disabled) return;
    if (mode === "cursor") {
      if (targetPage < 1) return;
      if (targetPage > safePage && !hasNextPage) return;
      if (targetPage !== safePage) onPageChange(targetPage);
      return;
    }
    const clamped = Math.min(Math.max(1, targetPage), safeTotalPages);
    if (clamped !== safePage) {
      onPageChange(clamped);
    }
  };

  return (
    <div
      className={`flex flex-col gap-3 border-t border-slate-200 dark:border-slate-800 px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between${
        className ? ` ${className}` : ""
      }`}
    >
      <p>{summaryText}</p>

      <Pagination className="mx-0 w-auto justify-end">
        <PaginationContent>
          <PaginationItem>
            <PaginationPrevious
              href="#"
              text=""
              aria-label={t("common.previous")}
              aria-disabled={isPrevDisabled}
              className={isPrevDisabled ? "pointer-events-none opacity-40" : ""}
              onClick={(e) => {
                e.preventDefault();
                if (!isPrevDisabled) {
                  handleGoToPage(safePage - 1);
                }
              }}
            />
          </PaginationItem>

          {mode === "cursor" ? (
            <PaginationItem>
              <PaginationLink
                href="#"
                isActive
                onClick={(e) => e.preventDefault()}
                className="h-7 min-w-7 px-2 rounded-lg text-xs pointer-events-none"
              >
                {safePage}
              </PaginationLink>
            </PaginationItem>
          ) : (
            visiblePages.map((entry) =>
              entry === "ellipsis-left" || entry === "ellipsis-right" ? (
                <PaginationItem key={entry}>
                  <PaginationEllipsis />
                </PaginationItem>
              ) : (
                <PaginationItem key={entry}>
                  <PaginationLink
                    href="#"
                    isActive={entry === safePage}
                    onClick={(e) => {
                      e.preventDefault();
                      handleGoToPage(entry);
                    }}
                    className={`h-7 min-w-7 px-2 rounded-lg text-xs${
                      disabled ? " pointer-events-none opacity-60" : ""
                    }`}
                  >
                    {entry}
                  </PaginationLink>
                </PaginationItem>
              ),
            )
          )}

          <PaginationItem>
            <PaginationNext
              href="#"
              text=""
              aria-label={t("common.next")}
              aria-disabled={isNextDisabled}
              className={isNextDisabled ? "pointer-events-none opacity-40" : ""}
              onClick={(e) => {
                e.preventDefault();
                if (!isNextDisabled) {
                  handleGoToPage(safePage + 1);
                }
              }}
            />
          </PaginationItem>
        </PaginationContent>
      </Pagination>
    </div>
  );
}

