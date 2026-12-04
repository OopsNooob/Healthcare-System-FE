import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  correctHealthMetric,
  createHealthMetric,
  deleteHealthMetric,
  getAllHealthMetrics,
  getHealthMetricAlerts,
  getHealthMetricsPage,
  markHealthMetricAsReviewed,
  voidHealthMetric,
  type HealthMetric,
  type HealthMetricsQuery,
  type MetricValueDetail,
  updateHealthMetric,
} from "../services/health-metrics.service";
import type { MetricReading, MetricsTypes } from "../utils/useMetricStatus";

type UseHealthMetricsOptions = HealthMetricsQuery & {
  enabled?: boolean;
  paginated?: boolean;
};

export type CreateEntryInput = {
  metricType: MetricsTypes;
  recordedAt: string;
  primaryValue: number;
  secondaryValue?: number;
  recordedTimezone?: string;
};

export type UpdateEntryInput = CreateEntryInput & {
  id: string;
  reason?: string;
};

export function useHealthMetrics(options: UseHealthMetricsOptions = {}) {
  const {
    enabled = true,
    paginated = false,
    type,
    metricType,
    patientId,
    startDate,
    endDate,
    page,
    limit,
    cursor,
    sortBy,
    sortOrder,
  } = options;
  const [data, setData] = useState<HealthMetric[]>([]);
  const [alerts, setAlerts] = useState<HealthMetric[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const reqSeqRef = useRef(0);
  const loadMoreLockRef = useRef(false);

  const fetchMetrics = useCallback(async () => {
    const reqSeq = ++reqSeqRef.current;
    loadMoreLockRef.current = false;
    setIsLoadingMore(false);
    setLoadMoreError(null);
    if (!enabled) return;

    setIsLoading(true);
    setError(null);

    try {
      const requestQuery: HealthMetricsQuery = {
        ...(type !== undefined ? { type } : {}),
        ...(metricType !== undefined ? { metricType } : {}),
        ...(patientId !== undefined ? { patientId } : {}),
        ...(startDate !== undefined ? { startDate } : {}),
        ...(endDate !== undefined ? { endDate } : {}),
        ...(page !== undefined ? { page } : {}),
        ...(limit !== undefined ? { limit } : {}),
        ...(cursor !== undefined ? { cursor } : {}),
        ...(sortBy !== undefined ? { sortBy } : {}),
        ...(sortOrder !== undefined ? { sortOrder } : {}),
      };

      if (paginated) {
        const targetPage = page ?? 1;
        const pageRes = await getHealthMetricsPage({
          ...requestQuery,
          page: targetPage,
          limit: limit ?? 20,
        });
        if (reqSeq !== reqSeqRef.current) return;
        setData(pageRes.data);
        const resolvedPage = pageRes.pagination?.page ?? targetPage;
        const resolvedPages = Math.max(
          1,
          pageRes.pagination?.pages ?? resolvedPage,
        );
        const resolvedTotal = pageRes.pagination?.total ?? pageRes.data.length;
        setCurrentPage(resolvedPage);
        setTotalPages(resolvedPages);
        setTotal(resolvedTotal);
        setHasMore(
          typeof pageRes.hasNextPage === "boolean"
            ? pageRes.hasNextPage
            : resolvedPage < resolvedPages,
        );
      } else {
        const metrics = await getAllHealthMetrics(requestQuery);
        if (reqSeq !== reqSeqRef.current) return;
        setData(metrics);
        setCurrentPage(1);
        setTotalPages(1);
        setTotal(metrics.length);
        setHasMore(false);
      }
    } catch (err) {
      if (reqSeq !== reqSeqRef.current) return;
      setError(
        err instanceof Error ? err.message : "Failed to load health metrics",
      );
    } finally {
      if (reqSeq === reqSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [
    enabled,
    paginated,
    type,
    metricType,
    patientId,
    startDate,
    endDate,
    page,
    limit,
    cursor,
    sortBy,
    sortOrder,
  ]);

  const loadMore = useCallback(async () => {
    if (
      !enabled ||
      !paginated ||
      isLoading ||
      isLoadingMore ||
      !hasMore ||
      loadMoreLockRef.current
    ) {
      return;
    }

    loadMoreLockRef.current = true;
    const reqSeq = reqSeqRef.current;
    setIsLoadingMore(true);
    setLoadMoreError(null);

    try {
      const nextPageNum = currentPage + 1;
      const pageRes = await getHealthMetricsPage({
        ...(type !== undefined ? { type } : {}),
        ...(metricType !== undefined ? { metricType } : {}),
        ...(patientId !== undefined ? { patientId } : {}),
        ...(startDate !== undefined ? { startDate } : {}),
        ...(endDate !== undefined ? { endDate } : {}),
        ...(sortBy !== undefined ? { sortBy } : {}),
        ...(sortOrder !== undefined ? { sortOrder } : {}),
        page: nextPageNum,
        limit: limit ?? 20,
      });
      if (reqSeq !== reqSeqRef.current) return;

      setData((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of pageRes.data) {
          if (item.id && seen.has(item.id)) continue;
          if (item.id) seen.add(item.id);
          merged.push(item);
        }
        return merged;
      });

      const resolvedPage = pageRes.pagination?.page ?? nextPageNum;
      const resolvedPages = Math.max(
        1,
        pageRes.pagination?.pages ?? resolvedPage,
      );
      setCurrentPage(resolvedPage);
      setTotalPages(resolvedPages);
      if (pageRes.pagination?.total !== undefined) {
        setTotal(pageRes.pagination.total);
      }
      setHasMore(
        typeof pageRes.hasNextPage === "boolean"
          ? pageRes.hasNextPage
          : resolvedPage < resolvedPages,
      );
    } catch (err) {
      if (reqSeq === reqSeqRef.current) {
        setLoadMoreError(
          err instanceof Error
            ? err.message
            : "Failed to load more health metrics",
        );
      }
      throw err;
    } finally {
      loadMoreLockRef.current = false;
      if (reqSeq === reqSeqRef.current) {
        setIsLoadingMore(false);
      }
    }
  }, [
    currentPage,
    enabled,
    endDate,
    hasMore,
    isLoading,
    isLoadingMore,
    limit,
    metricType,
    paginated,
    patientId,
    sortBy,
    sortOrder,
    startDate,
    type,
  ]);

  const refreshAlerts = useCallback(async () => {
    if (!enabled) return [];
    const list = await getHealthMetricAlerts();
    setAlerts(list);
    return list;
  }, [enabled]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  const readings = useMemo(() => {
    const mapped = data
      .map((metric) => toMetricReading(metric))
      .filter((entry): entry is MetricReading => entry !== null);

    return mapped;
  }, [data]);

  const addEntry = useCallback(async (input: CreateEntryInput) => {
    setError(null);
    const values = buildMetricValues(
      input.metricType,
      input.primaryValue,
      input.secondaryValue,
      input.recordedAt,
    );

    const created = await createHealthMetric({
      type: input.metricType,
      metricType: input.metricType,
      values,
      recordedTimezone: input.recordedTimezone,
      recordedAt: input.recordedAt,
    });

    setData((prev) => [created, ...prev]);
    setTotal((prev) => prev + 1);
    return created;
  }, []);

  const updateEntry = useCallback(async (input: UpdateEntryInput) => {
    setError(null);
    const values = buildMetricValues(
      input.metricType,
      input.primaryValue,
      input.secondaryValue,
      input.recordedAt,
    );

    const updated = await updateHealthMetric(input.id, {
      type: input.metricType,
      metricType: input.metricType,
      values,
      recordedTimezone: input.recordedTimezone,
      recordedAt: input.recordedAt,
      reason: input.reason ?? "User correction",
    });

    setData((prev) =>
      prev.map((item) => (item.id === input.id ? updated : item)),
    );
    return updated;
  }, []);

  const correctEntry = useCallback(
    async (
      id: string,
      input: {
        metricType: MetricsTypes;
        primaryValue: number;
        secondaryValue?: number;
        recordedAt: string;
        recordedTimezone?: string;
        reason: string;
      },
    ) => {
      setError(null);
      const values = buildMetricValues(
        input.metricType,
        input.primaryValue,
        input.secondaryValue,
        input.recordedAt,
      );
      const corrected = await correctHealthMetric(id, {
        values,
        recordedAt: input.recordedAt,
        recordedTimezone: input.recordedTimezone,
        reason: input.reason,
      });
      setData((prev) => [
        corrected,
        ...prev.filter((item) => item.id !== id),
      ]);
      return corrected;
    },
    [],
  );

  const voidEntry = useCallback(async (id: string, reason = "Voided by user") => {
    setError(null);
    const voided = await voidHealthMetric(id, reason);
    setData((prev) => prev.filter((item) => item.id !== id));
    setTotal((prev) => Math.max(0, prev - 1));
    return voided;
  }, []);

  const reviewEntry = useCallback(async (id: string) => {
    setError(null);
    const reviewed = await markHealthMetricAsReviewed(id);
    setAlerts((prev) => prev.filter((item) => item.id !== id));
    return reviewed;
  }, []);

  const removeEntry = useCallback(async (id: string) => {
    setError(null);
    await deleteHealthMetric(id);
    setData((prev) => prev.filter((item) => item.id !== id));
    setTotal((prev) => Math.max(0, prev - 1));
  }, []);

  return {
    data,
    alerts,
    readings,
    isLoading,
    error,
    page: currentPage,
    total,
    totalPages,
    hasMore,
    isLoadingMore,
    loadMoreError,
    addEntry,
    updateEntry,
    correctEntry,
    voidEntry,
    reviewEntry,
    removeEntry,
    refresh: fetchMetrics,
    refreshAlerts,
    loadMore,
  };
}

function buildMetricValues(
  metricType: MetricsTypes,
  primaryValue: number,
  secondaryValue: number | undefined,
  recordedAt: string,
): Record<string, MetricValueDetail> {
  const recordedDetail = (value: number) => ({
    value,
    recordedAt,
  });

  if (metricType === "blood_pressure") {
    if (!Number.isFinite(secondaryValue)) {
      throw new Error("Diastolic value is required for blood pressure");
    }
    return {
      systolic: recordedDetail(primaryValue),
      diastolic: recordedDetail(secondaryValue as number),
    };
  }

  if (metricType === "water_intake" || metricType === "kcal_intake") {
    return {
      amount: recordedDetail(primaryValue),
    };
  }

  return {
    value: recordedDetail(primaryValue),
  };
}

function toMetricReading(metric: HealthMetric): MetricReading | null {
  const metricType = metric.type as MetricsTypes;
  const values = metric.values ?? {};

  if (metricType === "blood_pressure") {
    const systolic = values.systolic?.value;
    const diastolic = values.diastolic?.value;

    if (!Number.isFinite(systolic) || !Number.isFinite(diastolic)) {
      return null;
    }

    return {
      id: metric.id,
      recordedAt: metric.recordedAt,
      primaryValue: Number(systolic),
      secondaryValue: Number(diastolic),
      status: "normal",
    };
  }

  const primary = values.value?.value ?? values.amount?.value;
  if (!Number.isFinite(primary)) {
    return null;
  }

  return {
    id: metric.id,
    recordedAt: metric.recordedAt,
    primaryValue: Number(primary),
    status: "normal",
  };
}
