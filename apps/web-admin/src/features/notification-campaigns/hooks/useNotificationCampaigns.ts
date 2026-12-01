import { useCallback, useRef, useState } from "react";
import { type FeTypes } from "@/lib/api";
import {
  notificationCampaignsService,
  parseCampaignError,
} from "../services/notification-campaigns.service";

export function useNotificationCampaigns() {
  const [campaigns, setCampaigns] = useState<FeTypes.NotificationCampaign[]>(
    [],
  );
  const [statusFilter, setStatusFilter] = useState<
    "all" | FeTypes.CampaignStatus
  >("all");
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [featureDisabled, setFeatureDisabled] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const refreshingRef = useRef(false);

  const loadCampaigns = useCallback(
    async (
      mode: "initial" | "refresh" = "initial",
      targetPage = page,
      targetStatus = statusFilter,
    ) => {
      if (mode === "refresh" && refreshingRef.current) return;
      if (mode === "initial") setIsLoading(true);
      if (mode === "refresh") {
        refreshingRef.current = true;
        setIsRefreshing(true);
      }
      setLoadError(null);

      try {
        const res = await notificationCampaignsService.listCampaigns({
          page: targetPage,
          limit: 20,
          ...(targetStatus !== "all" ? { status: targetStatus } : {}),
        });
        setCampaigns(res.items);
        setPage(res.page);
        setHasNextPage(res.hasNextPage);
        setFeatureDisabled(false);
        setForbidden(false);
      } catch (err) {
        const parsed = parseCampaignError(err);
        if (parsed.kind === "feature_disabled") {
          setFeatureDisabled(true);
        } else if (parsed.kind === "forbidden") {
          setForbidden(true);
        } else {
          setLoadError(parsed.message);
        }
      } finally {
        if (mode === "initial") setIsLoading(false);
        if (mode === "refresh") {
          refreshingRef.current = false;
          setIsRefreshing(false);
        }
      }
    },
    [page, statusFilter],
  );

  const refreshDetail = useCallback(async (id: string) => {
    const fresh = await notificationCampaignsService.getCampaign(id);
    setCampaigns((prev) =>
      prev.map((item) => (item.id === fresh.id ? fresh : item)),
    );
    return fresh;
  }, []);

  return {
    campaigns,
    statusFilter,
    setStatusFilter,
    page,
    setPage,
    hasNextPage,
    isLoading,
    isRefreshing,
    featureDisabled,
    forbidden,
    loadError,
    busyAction,
    setBusyAction,
    loadCampaigns,
    refreshDetail,
  };
}

