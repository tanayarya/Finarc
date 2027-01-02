"use client";

import * as React from "react";
import useSWR from "swr";
import useSWRInfinite from "swr/infinite";
import type { TransactionRow } from "@/hooks/use-data";

const PAGE = 50;

interface Page {
  items: TransactionRow[];
  total: number;
  runningBalances: Record<string, string> | null;
}

/**
 * The transactions matching `filters`. Wider screens turn pages; phones
 * (`flowing`) keep adding the next one below as `more` is called.
 */
export function useTransactionPages(filters: string, page: number, flowing: boolean) {
  const url = (index: number) => `/api/transactions?${filters}${filters ? "&" : ""}take=${PAGE}&skip=${index * PAGE}`;
  const [extra, setExtra] = React.useState(0);
  // Other filters start again from the top.
  const [seen, setSeen] = React.useState(filters);
  if (seen !== filters) {
    setSeen(filters);
    setExtra(0);
  }

  const reload = React.useRef<() => void>(() => {});
  const head = useSWR<Page>(url(flowing ? 0 : page), {
    // Saving or deleting anything reads this page again; the ones below follow.
    onSuccess: () => reload.current(),
  });
  const rest = useSWRInfinite<Page>((index) => (flowing && index < extra ? url(index + 1) : null), {
    initialSize: Math.max(1, extra),
    revalidateFirstPage: false,
    revalidateOnMount: true,
    parallel: true,
  });
  const { setSize, mutate } = rest;
  React.useEffect(() => void setSize(Math.max(1, extra)), [extra, setSize]);
  reload.current = () => {
    if (extra > 0) void mutate();
  };

  const added = React.useMemo(() => (flowing && extra > 0 ? (rest.data ?? []).filter(Boolean) : []), [flowing, extra, rest.data]);
  const data = React.useMemo<Page | undefined>(() => {
    if (!head.data || added.length === 0) return head.data;
    // Something saved meanwhile shifts the pages by one, so a row can come twice.
    const byId = new Map([head.data, ...added].flatMap((p) => p.items).map((t) => [t.id, t]));
    return {
      items: [...byId.values()],
      total: head.data.total,
      runningBalances: head.data.runningBalances && Object.assign({}, ...[head.data, ...added].map((p) => p.runningBalances)),
    };
  }, [head.data, added]);

  const loadedAll = !data || data.items.length >= data.total;
  const waiting = flowing && added.length < extra;
  const more = React.useCallback(() => setExtra((n) => n + 1), []);
  return {
    data,
    isLoading: head.isLoading,
    pageSize: PAGE,
    /** Phones: more to come, and whether it is on its way. */
    hasMore: flowing && !loadedAll,
    waiting,
    failed: waiting && Boolean(rest.error),
    retry: () => void mutate(),
    more,
  };
}
