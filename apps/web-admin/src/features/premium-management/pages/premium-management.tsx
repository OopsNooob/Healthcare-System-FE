import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Badge } from "@repo/ui/components/ui/badge";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { showToast } from "@repo/ui/components/ui/toasts";
import {
  AlertTriangle,
  Archive,
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Eye,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
  XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { TablePagination } from "@/components/TablePagination";
import type { PaymentsGetEvidenceResponse } from "@/lib/api";
import { EditPlanModal } from "../components/edit-plan-modal";
import { PlanDetailModal } from "../components/plan-detail-modal";
import { TransactionDetailModal } from "../components/transaction-detail-modal";
import {
  USE_ADMIN_PAYMENTS_MOCK,
  getCashFlowDirection,
  listPaymentOrders,
  premiumManagementService,
  reconcilePaymentOrder,
  type AdminPaymentFlowFilter,
  type AdminPaymentOrdersSummary,
  type CreatePlanDraftInput,
  type PaymentOrderStatus,
  type PaymentTransactionRecord,
  type PlanVersionRecord,
} from "../services/premium-management.service";

const PLANS_PAGE_SIZE = 10;
const PAYMENTS_PAGE_SIZE = 6;

const EMPTY_SUMMARY: AdminPaymentOrdersSummary = {
  totalCount: 0,
  inflowAmount: 0,
  inflowCount: 0,
  pendingAmount: 0,
  pendingCount: 0,
  paidMissingGrantCount: 0,
  failedOrCancelledCount: 0,
};

interface InspectedOrderEntry {
  orderId: string;
  evidence: PaymentsGetEvidenceResponse;
}

export function PremiumManagement() {
  const { t } = useTranslation();
  const locale = t("common.dateLocale", "vi-VN");

  const [activeTab, setActiveTab] = useState<"payments" | "config">("payments");

  // Plan state
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [planVersions, setPlanVersions] = useState<PlanVersionRecord[]>([]);
  const [planPage, setPlanPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Payments state
  const [paymentsLoading, setPaymentsLoading] = useState(true);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentTransactionRecord[]>([]);
  const [paymentSummary, setPaymentSummary] =
    useState<AdminPaymentOrdersSummary>(EMPTY_SUMMARY);
  const [paymentPagination, setPaymentPagination] = useState({
    page: 1,
    limit: PAYMENTS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [flowFilter, setFlowFilter] = useState<AdminPaymentFlowFilter>("all");
  const [planFilter, setPlanFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearch = useDeferredValue(searchQuery.trim());
  const [currentPage, setCurrentPage] = useState(1);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] =
    useState<PaymentTransactionRecord | null>(null);

  // Live Backend Evidence Lookup Drawer
  const [showLiveEvidenceBar, setShowLiveEvidenceBar] = useState(false);
  const [orderIdInput, setOrderIdInput] = useState("");
  const [isSearchingEvidence, setIsSearchingEvidence] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [activeEvidence, setActiveEvidence] =
    useState<InspectedOrderEntry | null>(null);

  // Pull-to-refresh touch tracking
  const touchStartYRef = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);

  // Plan Modals
  const [isEditPlanOpen, setIsEditPlanOpen] = useState(false);
  const [cloneSourcePlan, setCloneSourcePlan] =
    useState<PlanVersionRecord | null>(null);
  const [selectedDetailPlan, setSelectedDetailPlan] =
    useState<PlanVersionRecord | null>(null);

  const loadPlans = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setLoadError(null);
    try {
      const plans = await premiumManagementService.listPlans();
      setPlanVersions(plans);
      return true;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.loadPlansFailed");
      setLoadError(message);
      showToast.error(message);
      return false;
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadPayments = useCallback(async (): Promise<boolean> => {
    setPaymentsLoading(true);
    setPaymentsError(null);
    try {
      const res = await listPaymentOrders({
        page: currentPage,
        limit: PAYMENTS_PAGE_SIZE,
        flow: flowFilter,
        planCode: planFilter === "ALL" ? undefined : planFilter,
        search: deferredSearch || undefined,
      });
      setPayments(res.items);
      setPaymentSummary(res.summary);
      setPaymentPagination(res.pagination);
      return true;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : t("premiumManagement.payments.toasts.loadPaymentsFailed");
      setPaymentsError(message);
      showToast.error(message);
      return false;
    } finally {
      setPaymentsLoading(false);
    }
  }, [currentPage, flowFilter, planFilter, deferredSearch, t]);

  useEffect(() => {
    const planTimer = window.setTimeout(() => {
      void loadPlans();
    }, 0);
    return () => {
      window.clearTimeout(planTimer);
    };
  }, [loadPlans]);

  useEffect(() => {
    const paymentTimer = window.setTimeout(() => {
      void loadPayments();
    }, 0);
    return () => {
      window.clearTimeout(paymentTimer);
    };
  }, [loadPayments]);

  const handleRefreshAll = useCallback(async () => {
    if (isRefreshing || loading || paymentsLoading) return;
    setIsRefreshing(true);
    try {
      const [plansOk, paymentsOk] = await Promise.all([
        loadPlans(),
        loadPayments(),
      ]);
      if (plansOk && paymentsOk) {
        showToast.success(t("premiumManagement.payments.toasts.refreshed"));
      }
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  }, [isRefreshing, loading, paymentsLoading, loadPlans, loadPayments, t]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 0 && !isRefreshing) {
      touchStartYRef.current = e.touches[0]?.clientY ?? null;
    } else {
      touchStartYRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null || isRefreshing) return;
    const currentY = e.touches[0]?.clientY ?? touchStartYRef.current;
    const delta = currentY - touchStartYRef.current;
    if (delta > 0 && window.scrollY <= 0) {
      setPullDistance(Math.min(delta, 92));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEnd = () => {
    if (pullDistance >= 60 && !isRefreshing) {
      void handleRefreshAll();
    } else {
      setPullDistance(0);
    }
    touchStartYRef.current = null;
  };

  const handleDeployDefaults = async () => {
    if (busyId) return;
    setBusyId("deploy-defaults");
    try {
      await premiumManagementService.deployDefaults();
      showToast.success(t("premiumManagement.toasts.deployedSuccess"));
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.deployFailed"),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePublishPlanVersion = async (plan: PlanVersionRecord) => {
    if (busyId) return;
    setBusyId(`pub-${plan.id}`);
    try {
      await premiumManagementService.publishPlan(plan.id);
      showToast.success(
        t("premiumManagement.toasts.versionPublished", {
          code: plan.code,
          version: plan.version,
        }),
      );
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.publishFailed"),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleRetirePlanVersion = async (plan: PlanVersionRecord) => {
    if (busyId) return;
    setBusyId(`retire-${plan.id}`);
    try {
      await premiumManagementService.retirePlan(plan.id);
      showToast.info(
        t("premiumManagement.toasts.versionRetired", {
          code: plan.code,
          version: plan.version,
        }),
      );
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.retireFailed"),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateDraft = async (input: CreatePlanDraftInput) => {
    try {
      await premiumManagementService.createDraft(input);
      showToast.success(
        t("premiumManagement.toasts.draftCreated", { code: input.code }),
      );
      setIsEditPlanOpen(false);
      setCloneSourcePlan(null);
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.createDraftFailed"),
      );
    }
  };

  const handleReconcilePayment = async (orderId: string) => {
    if (busyPaymentId) return;
    setBusyPaymentId(orderId);
    try {
      const res = await reconcilePaymentOrder(orderId);
      setSelectedPayment((prev) =>
        prev && prev.id === orderId ? res.record : prev,
      );
      showToast.success(
        t("premiumManagement.payments.toasts.reconciled", {
          orderId: res.record.orderCode,
        }),
      );
      await loadPayments();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.payments.toasts.reconcileFailed"),
      );
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleInspectEvidence = async () => {
    const queryId = orderIdInput.trim();
    if (!queryId || isSearchingEvidence) return;
    setIsSearchingEvidence(true);
    setEvidenceError(null);
    try {
      const evidence = await premiumManagementService.getPaymentEvidence(queryId);
      setActiveEvidence({ orderId: queryId, evidence });
      showToast.success(
        t("premiumManagement.payments.toasts.evidenceLoaded", {
          orderId: queryId,
        }),
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.evidenceNotFound");
      setEvidenceError(msg);
      showToast.error(msg);
    } finally {
      setIsSearchingEvidence(false);
    }
  };

  const availablePlanCodes = useMemo(() => {
    const codes = new Set<string>();
    for (const plan of planVersions) {
      if (plan.code && plan.code.toUpperCase() !== "FREE") {
        codes.add(plan.code.toUpperCase());
      }
    }
    for (const item of payments) {
      if (item.planCode) {
        codes.add(item.planCode.toUpperCase());
      }
    }
    if (planFilter !== "ALL") {
      codes.add(planFilter.toUpperCase());
    }
    return Array.from(codes).sort();
  }, [planVersions, payments, planFilter]);

  const activeSelectedPayment = useMemo(() => {
    if (!selectedPayment) return null;
    return (
      payments.find((item) => item.id === selectedPayment.id) ?? selectedPayment
    );
  }, [selectedPayment, payments]);

  const publishedPlans = planVersions.filter((p) => p.status === "published");
  const draftPlans = planVersions.filter((p) => p.status === "draft");
  const retiredPlans = planVersions.filter((p) => p.status === "retired");

  const planTotalPages = Math.max(
    1,
    Math.ceil(planVersions.length / PLANS_PAGE_SIZE),
  );
  const safePlanPage = Math.min(planPage, planTotalPages);
  const paginatedPlans = planVersions.slice(
    (safePlanPage - 1) * PLANS_PAGE_SIZE,
    safePlanPage * PLANS_PAGE_SIZE,
  );

  const formatDateTime = (iso?: string) => {
    if (!iso) return "—";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString(locale);
  };

  const renderOrderStatusBadge = (status: PaymentOrderStatus) => {
    switch (status) {
      case "paid":
        return (
          <Badge className="bg-emerald-600 text-white text-[11px] whitespace-nowrap">
            {t("premiumManagement.payments.status.paid")}
          </Badge>
        );
      case "created":
        return (
          <Badge
            variant="outline"
            className="text-[11px] whitespace-nowrap border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200"
          >
            {t("premiumManagement.payments.status.created")}
          </Badge>
        );
      case "pending":
      case "processing":
        return (
          <Badge className="bg-sky-600 text-white text-[11px] whitespace-nowrap">
            {t(`premiumManagement.payments.status.${status}`)}
          </Badge>
        );
      case "refund_pending":
        return (
          <Badge className="bg-amber-500 text-white text-[11px] whitespace-nowrap">
            {t("premiumManagement.payments.status.refund_pending")}
          </Badge>
        );
      case "refunded":
        return (
          <Badge className="bg-purple-600 text-white text-[11px] whitespace-nowrap">
            {t("premiumManagement.payments.status.refunded")}
          </Badge>
        );
      case "expired":
      case "cancelled":
        return (
          <Badge variant="secondary" className="text-[11px] whitespace-nowrap">
            {t(`premiumManagement.payments.status.${status}`)}
          </Badge>
        );
      default:
        return (
          <Badge variant="destructive" className="text-[11px] whitespace-nowrap">
            {t("premiumManagement.payments.status.failed")}
          </Badge>
        );
    }
  };

  const renderCashFlowPill = (status: PaymentOrderStatus) => {
    const flow = getCashFlowDirection(status);
    if (flow === "inflow") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
          <ArrowDownLeft size={11} />
          {t("premiumManagement.payments.flow.inflow")}
        </span>
      );
    }
    if (flow === "outflow") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 dark:bg-purple-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300 whitespace-nowrap">
          <ArrowUpRight size={11} />
          {t("premiumManagement.payments.flow.outflow")}
        </span>
      );
    }
    if (flow === "pending") {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
          <Clock size={11} />
          {t("premiumManagement.payments.flow.pending")}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap">
        <XCircle size={11} />
        {t("premiumManagement.payments.flow.none")}
      </span>
    );
  };

  const hasActivePaymentFilters =
    flowFilter !== "all" || planFilter !== "ALL" || Boolean(searchQuery.trim());

  const resetPaymentFilters = () => {
    setFlowFilter("all");
    setPlanFilter("ALL");
    setSearchQuery("");
    setCurrentPage(1);
  };

  return (
    <div
      className="p-6 max-w-7xl mx-auto space-y-6 animate-fade-in"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Pull-to-refresh Indicator */}
      {(pullDistance > 12 || isRefreshing) && (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-brand/30 bg-brand/10 dark:bg-brand/15 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-all">
          <RefreshCw size={14} className={isRefreshing ? "animate-spin" : ""} />
          <span>
            {isRefreshing
              ? t("premiumManagement.payments.pullToRefresh.refreshing")
              : pullDistance >= 60
                ? t("premiumManagement.payments.pullToRefresh.release")
                : t("premiumManagement.payments.pullToRefresh.pull")}
          </span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {t("premiumManagement.title")}
            </h1>
            {USE_ADMIN_PAYMENTS_MOCK && activeTab === "payments" && (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 text-[11px]"
              >
                {t("premiumManagement.payments.mockBanner")}
              </Badge>
            )}
          </div>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            {t("premiumManagement.subtitle")}
          </p>
        </div>
        <button
          type="button"
          disabled={loading || paymentsLoading || isRefreshing || Boolean(busyId)}
          onClick={() => void handleRefreshAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={
              loading || paymentsLoading || isRefreshing ? "animate-spin" : ""
            }
          />
          <span>{t("common.refresh")}</span>
        </button>
      </div>

      {/* KPI Summary Cards */}
      {activeTab === "payments" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {paymentsLoading ? (
            [1, 2, 3, 4].map((idx) => (
              <div
                key={`kpi-skel-${idx}`}
                className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 space-y-3"
              >
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-7 w-40" />
                <Skeleton className="h-3 w-44" />
              </div>
            ))
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-4">
                <div className="w-11 h-11 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <ArrowDownLeft className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.payments.kpi.inflowTitle")}
                  </p>
                  <h3 className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                    +{paymentSummary.inflowAmount.toLocaleString(locale)} VND
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.payments.kpi.inflowSub", {
                      count: paymentSummary.inflowCount,
                    })}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-4">
                <div className="w-11 h-11 rounded-full bg-sky-500/10 dark:bg-sky-500/20 flex items-center justify-center shrink-0">
                  <Clock className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.payments.kpi.pendingTitle")}
                  </p>
                  <h3 className="text-xl font-bold text-sky-600 dark:text-sky-400 mt-1 truncate">
                    {paymentSummary.pendingAmount.toLocaleString(locale)} VND
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.payments.kpi.pendingSub", {
                      pending: paymentSummary.pendingCount,
                      failed: paymentSummary.failedOrCancelledCount,
                    })}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setFlowFilter("missing_grant");
                  setCurrentPage(1);
                }}
                className="text-left bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-amber-200/80 dark:border-amber-900/40 hover:border-amber-400 dark:hover:border-amber-700 p-5 flex items-start gap-4 transition-colors"
              >
                <div className="w-11 h-11 rounded-full bg-amber-500/10 dark:bg-amber-500/20 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.payments.kpi.missingGrantTitle")}
                  </p>
                  <h3 className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1 truncate">
                    {paymentSummary.paidMissingGrantCount}
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.payments.kpi.missingGrantSub")}
                  </p>
                </div>
              </button>

              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-4">
                <div className="w-11 h-11 rounded-full bg-slate-500/10 dark:bg-slate-700/40 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5 text-slate-600 dark:text-slate-300" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.payments.kpi.failedTitle")}
                  </p>
                  <h3 className="text-xl font-bold text-gray-900 dark:text-gray-100 mt-1 truncate">
                    {paymentSummary.failedOrCancelledCount}
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.payments.kpi.failedSub", {
                      total: paymentSummary.totalCount,
                    })}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {loading ? (
            [1, 2, 3].map((idx) => (
              <div
                key={`plan-kpi-skel-${idx}`}
                className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 flex items-center gap-4"
              >
                <Skeleton className="w-12 h-12 rounded-full shrink-0" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-7 w-16" />
                </div>
              </div>
            ))
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 flex items-center">
                <div className="w-12 h-12 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center mr-4">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.stats.publishedPlans")}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {publishedPlans.length}
                  </h3>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 flex items-center">
                <div className="w-12 h-12 rounded-full bg-amber-500/10 dark:bg-amber-500/20 flex items-center justify-center mr-4">
                  <CreditCard className="w-6 h-6 text-amber-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.stats.draftPlans")}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {draftPlans.length}
                  </h3>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 flex items-center">
                <div className="w-12 h-12 rounded-full bg-slate-500/10 dark:bg-slate-700/40 flex items-center justify-center mr-4">
                  <Archive className="w-6 h-6 text-slate-600 dark:text-slate-300" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.stats.retiredPlans")}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {retiredPlans.length}
                  </h3>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Main Tabs Container */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 overflow-hidden">
        <div className="border-b border-gray-100 dark:border-slate-800 px-6 py-4 flex flex-wrap justify-between items-center gap-4">
          <div className="flex flex-wrap gap-6">
            <button
              type="button"
              className={`font-medium pb-4 border-b-2 -mb-4 transition-colors inline-flex items-center gap-2 text-sm ${
                activeTab === "payments"
                  ? "border-brand text-brand"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("payments")}
            >
              <ArrowUpDown size={16} />
              <span>{t("premiumManagement.tabs.payments")}</span>
              {paymentSummary.paidMissingGrantCount > 0 && (
                <Badge className="bg-amber-500 text-white text-[10px] px-1.5 py-0">
                  {paymentSummary.paidMissingGrantCount}
                </Badge>
              )}
            </button>
            <button
              type="button"
              className={`font-medium pb-4 border-b-2 -mb-4 transition-colors inline-flex items-center gap-2 text-sm ${
                activeTab === "config"
                  ? "border-brand text-brand"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("config")}
            >
              <Sparkles size={16} />
              <span>{t("premiumManagement.tabs.config")}</span>
            </button>
          </div>

          {activeTab === "payments" && (
            <button
              type="button"
              onClick={() => setShowLiveEvidenceBar((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors"
            >
              <ShieldCheck size={14} />
              <span>
                {showLiveEvidenceBar
                  ? t("premiumManagement.payments.liveEvidenceHide")
                  : t("premiumManagement.payments.liveEvidenceToggle")}
              </span>
            </button>
          )}
        </div>

        <div className="p-6 space-y-6">
          {activeTab === "payments" ? (
            <>
              {/* Live Backend Evidence Lookup Drawer */}
              {showLiveEvidenceBar && (
                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-3 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <ShieldCheck size={14} className="text-indigo-500" />
                        <span>
                          {t("premiumManagement.payments.modal.liveEvidenceSection")}
                        </span>
                      </p>
                      <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                        {t("premiumManagement.payments.modal.liveEvidenceHint")}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={orderIdInput}
                      onChange={(e) => setOrderIdInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void handleInspectEvidence();
                        }
                      }}
                      placeholder={t(
                        "premiumManagement.payments.modal.orderIdInputPlaceholder",
                      )}
                      className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    <button
                      type="button"
                      disabled={!orderIdInput.trim() || isSearchingEvidence}
                      onClick={() => void handleInspectEvidence()}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand px-4 py-2 font-bold text-slate-900 hover:bg-brand/90 transition-colors disabled:opacity-50"
                    >
                      <Search size={14} />
                      <span>
                        {isSearchingEvidence
                          ? t("premiumManagement.payments.modal.checkingEvidence")
                          : t("premiumManagement.payments.modal.fetchLiveEvidence")}
                      </span>
                    </button>
                  </div>

                  {evidenceError && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-rose-700 dark:text-rose-300">
                      {evidenceError}
                    </div>
                  )}

                  {activeEvidence && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t("premiumManagement.payments.modal.liveOrderLabel")}
                        </p>
                        <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-1">
                          {activeEvidence.evidence.order.status} •{" "}
                          {activeEvidence.evidence.order.amount.toLocaleString(
                            locale,
                          )}{" "}
                          {activeEvidence.evidence.order.currency}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t("premiumManagement.payments.modal.liveTxLabel")}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 mt-1">
                          {activeEvidence.evidence.transaction
                            ? `${activeEvidence.evidence.transaction.status} • ${activeEvidence.evidence.transaction.bankCode || "—"}`
                            : t("premiumManagement.payments.modal.noLiveTx")}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t("premiumManagement.payments.modal.liveOutboxLabel")}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 mt-1">
                          {activeEvidence.evidence.outbox
                            ? `${activeEvidence.evidence.outbox.status} (${activeEvidence.evidence.outbox.attemptCount}/${activeEvidence.evidence.outbox.maxAttempts})`
                            : t("premiumManagement.payments.modal.noLiveOutbox")}
                        </p>
                      </div>
                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          {t("premiumManagement.payments.modal.liveGrantLabel")}
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 mt-1">
                          {activeEvidence.evidence.subscriptionGrant
                            ? `${activeEvidence.evidence.subscriptionGrant.status} • ${activeEvidence.evidence.subscriptionGrant.grantMode}`
                            : t("premiumManagement.payments.modal.noLiveGrant")}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Filter Pills + Search */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      {
                        key: "all",
                        label: t("premiumManagement.payments.filters.all", {
                          count: paymentSummary.totalCount,
                        }),
                      },
                      {
                        key: "inflow",
                        label: t("premiumManagement.payments.filters.inflow", {
                          count: paymentSummary.inflowCount,
                        }),
                      },
                      {
                        key: "missing_grant",
                        label: t(
                          "premiumManagement.payments.filters.missingGrant",
                          {
                            count: paymentSummary.paidMissingGrantCount,
                          },
                        ),
                      },
                      {
                        key: "pending",
                        label: t("premiumManagement.payments.filters.pending", {
                          count: paymentSummary.pendingCount,
                        }),
                      },
                      {
                        key: "failed",
                        label: t("premiumManagement.payments.filters.failed", {
                          count: paymentSummary.failedOrCancelledCount,
                        }),
                      },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => {
                        setFlowFilter(pill.key);
                        setCurrentPage(1);
                      }}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                        flowFilter === pill.key
                          ? "bg-brand text-slate-900 shadow-sm"
                          : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <select
                    value={planFilter}
                    onChange={(e) => {
                      setPlanFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-medium text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-brand"
                  >
                    <option value="ALL">
                      {t("premiumManagement.payments.filters.allPlans")}
                    </option>
                    {availablePlanCodes.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder={t(
                        "premiumManagement.payments.searchPlaceholder",
                      )}
                      className="w-full sm:w-72 pl-9 pr-4 py-2 border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-950 rounded-xl text-xs text-gray-800 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                  </div>
                </div>
              </div>

              {/* Error or Payments Table */}
              {paymentsError ? (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-8 text-center space-y-3">
                  <AlertTriangle size={28} className="mx-auto text-rose-500" />
                  <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    {paymentsError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadPayments()}
                    className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    {t("common.retry")}
                  </button>
                </div>
              ) : (
                <div className="border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[980px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase border-b border-slate-200 dark:border-slate-800">
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.orderCode")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.patient")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.plan")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.cashFlow")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.amount")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.gateway")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.time")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.status")}
                          </th>
                          <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                            {t("premiumManagement.payments.table.actions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paymentsLoading ? (
                          Array.from({ length: 5 }).map((_, idx) => (
                            <tr key={`pay-skel-${idx}`}>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-4 w-32" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-4 w-36" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-5 w-16 rounded-full" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-5 w-24 rounded-full" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-4 w-24" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-4 w-24" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-4 w-28" />
                              </td>
                              <td className="px-4 py-3.5">
                                <Skeleton className="h-5 w-20 rounded-full" />
                              </td>
                              <td className="px-4 py-3.5 text-right">
                                <Skeleton className="h-7 w-24 ml-auto rounded-lg" />
                              </td>
                            </tr>
                          ))
                        ) : payments.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-6 py-12 text-center">
                              <div className="space-y-2">
                                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                  {t("premiumManagement.payments.table.noResults")}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {t(
                                    "premiumManagement.payments.table.noResultsHint",
                                  )}
                                </p>
                                {hasActivePaymentFilters && (
                                  <button
                                    type="button"
                                    onClick={resetPaymentFilters}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                                  >
                                    <RotateCcw size={12} />
                                    <span>
                                      {t(
                                        "premiumManagement.payments.table.resetFilters",
                                      )}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          payments.map((tx) => {
                            const flow = getCashFlowDirection(tx.status);
                            const canReconcile =
                              tx.status === "paid" && !tx.subscriptionGranted;
                            const isBusyRow = busyPaymentId === tx.id;

                            return (
                              <tr
                                key={tx.id}
                                className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                              >
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                    <span>{tx.orderCode}</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard?.writeText(
                                          tx.orderCode,
                                        );
                                        showToast.success(
                                          t(
                                            "premiumManagement.payments.toasts.copied",
                                          ),
                                        );
                                      }}
                                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                      title={t(
                                        "premiumManagement.payments.modal.copyOrderCode",
                                      )}
                                    >
                                      <Copy size={12} />
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    {tx.user}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {tx.userEmail}
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <span className="inline-flex items-center rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                    {tx.planCode} ({tx.planVersion})
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  {renderCashFlowPill(tx.status)}
                                </td>
                                <td
                                  className={`px-4 py-3.5 font-bold whitespace-nowrap ${
                                    flow === "inflow"
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : flow === "outflow"
                                        ? "text-purple-600 dark:text-purple-400"
                                        : "text-slate-800 dark:text-slate-200"
                                  }`}
                                >
                                  {flow === "inflow"
                                    ? "+"
                                    : flow === "outflow"
                                      ? "-"
                                      : ""}
                                  {tx.amount.toLocaleString(locale)} {tx.currency}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                                  <div>VNPAY • {tx.bankCode || "—"}</div>
                                  <div className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                                    {tx.providerTransactionNo || "—"}
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                  {formatDateTime(tx.paidAt ?? tx.createdAt)}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <div className="flex flex-col items-start gap-1">
                                    {renderOrderStatusBadge(tx.status)}
                                    {canReconcile && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
                                        <AlertTriangle size={10} />
                                        {t(
                                          "premiumManagement.payments.grantMissingBadge",
                                        )}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1.5">
                                    {canReconcile && (
                                      <button
                                        type="button"
                                        disabled={Boolean(busyPaymentId)}
                                        onClick={() =>
                                          void handleReconcilePayment(tx.id)
                                        }
                                        className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                                      >
                                        <RefreshCw
                                          size={11}
                                          className={
                                            isBusyRow ? "animate-spin" : ""
                                          }
                                        />
                                        <span>
                                          {t(
                                            "premiumManagement.payments.actions.reconcileNow",
                                          )}
                                        </span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setSelectedPayment(tx)}
                                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium inline-flex items-center gap-1"
                                    >
                                      <Eye size={11} />
                                      <span>
                                        {t(
                                          "premiumManagement.payments.actions.viewDetail",
                                        )}
                                      </span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <TablePagination
                    page={paymentPagination.page}
                    totalPages={paymentPagination.totalPages}
                    totalItems={paymentPagination.total}
                    pageSize={PAYMENTS_PAGE_SIZE}
                    shownCount={payments.length}
                    disabled={paymentsLoading || isRefreshing}
                    onPageChange={setCurrentPage}
                  />
                </div>
              )}
            </>
          ) : loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-xl" />
              ))}
            </div>
          ) : loadError ? (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-8 text-center space-y-3">
              <AlertTriangle size={28} className="mx-auto text-rose-500" />
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                {loadError}
              </p>
              <button
                type="button"
                onClick={() => void loadPlans()}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
              >
                {t("common.retry")}
              </button>
            </div>
          ) : (
            <div className="border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
              <div className="bg-slate-50 dark:bg-slate-800/60 px-6 py-4 border-b border-gray-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {t("premiumManagement.catalog.title")}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t("premiumManagement.catalog.subtitle")}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busyId)}
                    onClick={() => void handleDeployDefaults()}
                    className="px-3 py-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 font-medium transition-colors flex items-center gap-1.5 shadow-sm text-xs disabled:opacity-50"
                  >
                    <Sparkles size={14} />
                    <span>{t("premiumManagement.config.deployDefaults")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCloneSourcePlan(null);
                      setIsEditPlanOpen(true);
                    }}
                    className="px-3 py-2 bg-brand text-slate-900 rounded-lg hover:bg-brand/90 font-semibold transition-colors flex items-center gap-1.5 shadow-sm text-xs"
                  >
                    <Plus size={14} />
                    <span>{t("premiumManagement.config.newDraft")}</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 uppercase border-b border-slate-200 dark:border-slate-800">
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.code")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.version")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.priceVnd")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.aiQuota")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.consults")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.carePrograms")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.familyLinks")}
                      </th>
                      <th className="px-4 py-3 font-semibold whitespace-nowrap">
                        {t("premiumManagement.catalog.status")}
                      </th>
                      <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                        {t("premiumManagement.catalog.actions")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {planVersions.length === 0 ? (
                      <tr>
                        <td
                          colSpan={9}
                          className="px-6 py-12 text-center text-slate-400"
                        >
                          {t("premiumManagement.empty.noPlans")}
                        </td>
                      </tr>
                    ) : (
                      paginatedPlans.map((pv) => (
                        <tr
                          key={pv.id}
                          className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                        >
                          <td className="px-4 py-3 font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {pv.code}
                            <div className="text-[11px] font-normal text-slate-500">
                              {pv.name}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                            v{pv.version}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            {pv.price.toLocaleString(locale)} {pv.currency}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {pv.aiRequestLimit.toLocaleString(locale)} /{" "}
                            {pv.aiQuotaPeriod === "day"
                              ? t("premiumManagement.editPlanModal.periodDay")
                              : t("premiumManagement.editPlanModal.periodCycle")}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {pv.consultationLimitPerCycle}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {pv.activeCareProgramLimit}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {pv.familyLinkLimit}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {pv.status === "published" ? (
                              <Badge className="bg-emerald-600 text-white text-[10px] whitespace-nowrap">
                                {t("premiumManagement.catalog.published")}
                              </Badge>
                            ) : pv.status === "draft" ? (
                              <Badge className="bg-amber-500 text-white text-[10px] whitespace-nowrap">
                                {t("premiumManagement.catalog.draft")}
                              </Badge>
                            ) : (
                              <Badge
                                variant="secondary"
                                className="text-[10px] whitespace-nowrap"
                              >
                                {t("premiumManagement.catalog.retired")}
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedDetailPlan(pv)}
                                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium inline-flex items-center gap-1"
                              >
                                <Eye size={11} />
                                <span>
                                  {t("premiumManagement.actions.viewDetails")}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCloneSourcePlan(pv);
                                  setIsEditPlanOpen(true);
                                }}
                                className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium inline-flex items-center gap-1"
                              >
                                <Copy size={11} />
                                <span>{t("premiumManagement.actions.clone")}</span>
                              </button>
                              {pv.status === "draft" && (
                                <button
                                  type="button"
                                  disabled={busyId === `pub-${pv.id}`}
                                  onClick={() => void handlePublishPlanVersion(pv)}
                                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-medium inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <CheckCircle2 size={11} />
                                  <span>
                                    {t("premiumManagement.actions.publish")}
                                  </span>
                                </button>
                              )}
                              {pv.status === "published" && pv.code !== "FREE" && (
                                <button
                                  type="button"
                                  disabled={busyId === `retire-${pv.id}`}
                                  onClick={() => void handleRetirePlanVersion(pv)}
                                  className="px-2.5 py-1 rounded bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <Archive size={11} />
                                  <span>{t("premiumManagement.actions.retire")}</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <TablePagination
                page={safePlanPage}
                totalPages={planTotalPages}
                totalItems={planVersions.length}
                pageSize={PLANS_PAGE_SIZE}
                shownCount={paginatedPlans.length}
                disabled={loading || isRefreshing}
                onPageChange={setPlanPage}
              />
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <EditPlanModal
        key={
          cloneSourcePlan
            ? `${cloneSourcePlan.code}-${cloneSourcePlan.version}`
            : "new-draft"
        }
        isOpen={isEditPlanOpen}
        onClose={() => {
          setIsEditPlanOpen(false);
          setCloneSourcePlan(null);
        }}
        initialPlan={cloneSourcePlan}
        onSave={handleCreateDraft}
      />

      <PlanDetailModal
        plan={selectedDetailPlan}
        onClose={() => setSelectedDetailPlan(null)}
        onClone={(plan) => {
          setCloneSourcePlan(plan);
          setIsEditPlanOpen(true);
        }}
      />

      <TransactionDetailModal
        key={activeSelectedPayment?.id ?? "tx-modal"}
        isOpen={Boolean(activeSelectedPayment)}
        onClose={() => setSelectedPayment(null)}
        transaction={activeSelectedPayment}
        busyActionId={busyPaymentId}
        onReconcile={handleReconcilePayment}
      />
    </div>
  );
}
