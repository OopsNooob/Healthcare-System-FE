import {
  useCallback,
  useDeferredValue,
  useEffect,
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
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  FileSpreadsheet,
  Loader2,
  Lock,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  User,
  Wallet,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { TablePagination } from "@/components/TablePagination";
import { EditPlanModal } from "../components/edit-plan-modal";
import { PlanDetailModal } from "../components/plan-detail-modal";
import { TransactionDetailModal } from "../components/transaction-detail-modal";
import {
  buildExclusiveIsoDateRange,
  getCachedBillingUser,
  getDaysAgoLocalDateInput,
  getTodayLocalDateInput,
  isForbiddenBillingError,
  premiumManagementService,
  type AdminBillingOrderListItem,
  type AdminPaymentHistoryItem,
  type AdminPlan,
  type BillingPlanDraft,
  type BillingReconciliationStatus,
  type BillingUserSummary,
  type PaymentOrderStatus,
  type PlanVersionRecord,
  type RefundStatus,
  type UpdateBillingPlanDraft,
} from "../services/premium-management.service";

const PLANS_PAGE_SIZE = 10;
const RECEIPTS_PAGE_SIZE = 10;
const ORDERS_PAGE_SIZE = 10;

const ORDER_CODE_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const PROVIDER_TX_REGEX = /^\d{1,15}$/;
const BANK_CODE_REGEX = /^[A-Za-z0-9]{1,20}$/;
const MONGO_ID_REGEX = /^[a-f0-9]{24}$/i;
const PLAN_CODE_FILTER_REGEX = /^[A-Z][A-Z0-9_]{1,31}$/;

type MainTab = "receipts" | "orders" | "plans";
type DatePreset = "all" | "today" | "7d" | "30d" | "custom";

export function PremiumManagement() {
  const { t } = useTranslation();
  const locale = t("common.dateLocale", "vi-VN");

  const [activeTab, setActiveTab] = useState<MainTab>("receipts");
  const [forbiddenError, setForbiddenError] = useState(false);

  // Pull-to-refresh touch tracking
  const touchStartYRef = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // ================= TAB 1: TRANSACTION HISTORY (payments + refunds) =================
  const [receiptsLoading, setReceiptsLoading] = useState(true);
  const [receiptsError, setReceiptsError] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<AdminPaymentHistoryItem[]>([]);
  const [receiptsIncomingAmount, setReceiptsIncomingAmount] = useState(0);
  const [receiptsOutgoingAmount, setReceiptsOutgoingAmount] = useState(0);
  const [receiptsNetAmount, setReceiptsNetAmount] = useState(0);
  const [receiptsPage, setReceiptsPage] = useState(1);
  const [receiptsPagination, setReceiptsPagination] = useState({
    page: 1,
    limit: RECEIPTS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [receiptTypeFilter, setReceiptTypeFilter] = useState<
    "all" | "payment" | "refund"
  >("all");
  const [receiptDatePreset, setReceiptDatePreset] = useState<DatePreset>("all");
  const [receiptPaidFrom, setReceiptPaidFrom] = useState("");
  const [receiptPaidTo, setReceiptPaidTo] = useState("");
  const [receiptOrderCodeInput, setReceiptOrderCodeInput] = useState("");
  const [receiptProviderTxInput, setReceiptProviderTxInput] = useState("");
  const [receiptBankCodeInput, setReceiptBankCodeInput] = useState("");
  const deferredReceiptOrderCode = useDeferredValue(receiptOrderCodeInput.trim());
  const deferredReceiptProviderTx = useDeferredValue(receiptProviderTxInput.trim());
  const deferredReceiptBankCode = useDeferredValue(receiptBankCodeInput.trim());

  // ================= TAB 2: ORDERS & RECONCILIATION =================
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orders, setOrders] = useState<AdminBillingOrderListItem[]>([]);
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersPagination, setOrdersPagination] = useState({
    page: 1,
    limit: ORDERS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [orderReconcileFilter, setOrderReconcileFilter] = useState<
    "all" | BillingReconciliationStatus
  >("all");
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    "all" | PaymentOrderStatus
  >("all");
  const [orderRefundStatusFilter, setOrderRefundStatusFilter] = useState<
    "all" | RefundStatus
  >("all");
  const [orderCodeFilterInput, setOrderCodeFilterInput] = useState("");
  const [patientSearchInput, setPatientSearchInput] = useState("");
  const [selectedOrderPatient, setSelectedOrderPatient] =
    useState<BillingUserSummary | null>(null);
  const [selectedRawPatientId, setSelectedRawPatientId] = useState("");
  const [patientSuggestions, setPatientSuggestions] = useState<
    BillingUserSummary[]
  >([]);
  const [patientSearchLoading, setPatientSearchLoading] = useState(false);
  const [patientDropdownOpen, setPatientDropdownOpen] = useState(false);
  const [orderUsersById, setOrderUsersById] = useState<
    Record<string, BillingUserSummary | null>
  >({});
  const [orderCreatedFrom, setOrderCreatedFrom] = useState("");
  const [orderCreatedTo, setOrderCreatedTo] = useState("");
  const deferredOrderCode = useDeferredValue(orderCodeFilterInput.trim());
  const orderUsersReqRef = useRef(0);
  const patientComboboxRef = useRef<HTMLDivElement | null>(null);
  const patientSearchReqRef = useRef(0);

  // ================= TAB 3: PLANS CATALOG =================
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);
  const [planVersions, setPlanVersions] = useState<PlanVersionRecord[]>([]);
  const [planPage, setPlanPage] = useState(1);
  const [planPagination, setPlanPagination] = useState({
    page: 1,
    limit: PLANS_PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [planCodeFilterInput, setPlanCodeFilterInput] = useState("");
  const [planStatusFilter, setPlanStatusFilter] = useState<
    "all" | AdminPlan["status"]
  >("all");
  const deferredPlanCode = useDeferredValue(
    planCodeFilterInput.trim().toUpperCase(),
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modals
  const [inspectedOrderId, setInspectedOrderId] = useState<string | null>(null);
  const [inspectedInitialOrder, setInspectedInitialOrder] =
    useState<AdminBillingOrderListItem | null>(null);
  const [isEditPlanOpen, setIsEditPlanOpen] = useState(false);
  const [editPlanMode, setEditPlanMode] = useState<"create" | "clone" | "editDraft">(
    "create",
  );
  const [modalSourcePlan, setModalSourcePlan] =
    useState<PlanVersionRecord | null>(null);
  const [selectedDetailPlan, setSelectedDetailPlan] =
    useState<PlanVersionRecord | null>(null);

  // Validation hints for inputs whose Backend DTO enforces strict regex/MongoId
  const invalidReceiptOrderCode =
    Boolean(deferredReceiptOrderCode) &&
    !ORDER_CODE_REGEX.test(deferredReceiptOrderCode);
  const invalidReceiptProviderTx =
    Boolean(deferredReceiptProviderTx) &&
    !PROVIDER_TX_REGEX.test(deferredReceiptProviderTx);
  const invalidReceiptBankCode =
    Boolean(deferredReceiptBankCode) &&
    !BANK_CODE_REGEX.test(deferredReceiptBankCode);

  const invalidOrderCode =
    Boolean(deferredOrderCode) && !ORDER_CODE_REGEX.test(deferredOrderCode);
  const activeOrderUserId = selectedOrderPatient?.id || selectedRawPatientId || "";

  const invalidReceiptDateRange = Boolean(
    receiptPaidFrom && receiptPaidTo && receiptPaidFrom > receiptPaidTo,
  );
  const invalidOrderDateRange = Boolean(
    orderCreatedFrom && orderCreatedTo && orderCreatedFrom > orderCreatedTo,
  );

  const invalidPlanCode =
    Boolean(deferredPlanCode) && !PLAN_CODE_FILTER_REGEX.test(deferredPlanCode);

  const loadReceipts = useCallback(async (): Promise<boolean> => {
    if (invalidReceiptDateRange) {
      setReceiptsLoading(false);
      setReceiptsError(null);
      return false;
    }
    setReceiptsLoading(true);
    setReceiptsError(null);
    try {
      const range = buildExclusiveIsoDateRange(receiptPaidFrom, receiptPaidTo);
      const res = await premiumManagementService.listTransactions({
        page: receiptsPage,
        limit: RECEIPTS_PAGE_SIZE,
        ...(receiptTypeFilter !== "all" ? { type: receiptTypeFilter } : {}),
        ...(range.from ? { transactionFrom: range.from } : {}),
        ...(range.to ? { transactionTo: range.to } : {}),
        ...(deferredReceiptOrderCode && ORDER_CODE_REGEX.test(deferredReceiptOrderCode)
          ? { orderCode: deferredReceiptOrderCode }
          : {}),
        ...(deferredReceiptProviderTx &&
        PROVIDER_TX_REGEX.test(deferredReceiptProviderTx)
          ? { providerTransactionNo: deferredReceiptProviderTx }
          : {}),
        ...(deferredReceiptBankCode && BANK_CODE_REGEX.test(deferredReceiptBankCode)
          ? { bankCode: deferredReceiptBankCode }
          : {}),
      });
      setReceipts(res.items);
      setReceiptsIncomingAmount(res.incomingAmount);
      setReceiptsOutgoingAmount(res.outgoingAmount);
      setReceiptsNetAmount(res.netAmount);
      setReceiptsPagination({
        page: res.page,
        limit: res.limit,
        total: res.total,
        totalPages: res.totalPages,
      });
      return true;
    } catch (err) {
      if (isForbiddenBillingError(err)) {
        setForbiddenError(true);
        return false;
      }
      const message =
        err instanceof Error
          ? err.message
          : t("premiumManagement.receipts.loadFailed");
      setReceiptsError(message);
      showToast.error(message);
      return false;
    } finally {
      setReceiptsLoading(false);
    }
  }, [
    invalidReceiptDateRange,
    receiptsPage,
    receiptTypeFilter,
    receiptPaidFrom,
    receiptPaidTo,
    deferredReceiptOrderCode,
    deferredReceiptProviderTx,
    deferredReceiptBankCode,
    t,
  ]);

  const loadOrders = useCallback(async (): Promise<boolean> => {
    if (invalidOrderDateRange) {
      setOrdersLoading(false);
      setOrdersError(null);
      return false;
    }
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const range = buildExclusiveIsoDateRange(orderCreatedFrom, orderCreatedTo);
      const res = await premiumManagementService.listOrders({
        page: ordersPage,
        limit: ORDERS_PAGE_SIZE,
        sortBy: "createdAt",
        sortOrder: -1,
        ...(range.from ? { from: range.from } : {}),
        ...(range.to ? { to: range.to } : {}),
        ...(orderReconcileFilter !== "all"
          ? { reconciliationStatus: orderReconcileFilter }
          : {}),
        ...(orderStatusFilter !== "all" ? { status: orderStatusFilter } : {}),
        ...(orderRefundStatusFilter !== "all"
          ? { refundStatus: orderRefundStatusFilter }
          : {}),
        ...(deferredOrderCode && ORDER_CODE_REGEX.test(deferredOrderCode)
          ? { orderCode: deferredOrderCode }
          : {}),
        ...(activeOrderUserId && MONGO_ID_REGEX.test(activeOrderUserId)
          ? { userId: activeOrderUserId }
          : {}),
      });
      setOrders(res.items);
      setOrdersPagination({
        page: res.page,
        limit: res.limit,
        total: res.total,
        totalPages: res.totalPages,
      });

      const userIds = Array.from(
        new Set(res.items.map((item) => item.userId.trim()).filter(Boolean)),
      );
      if (userIds.length > 0) {
        const reqId = ++orderUsersReqRef.current;
        const cachedPatch: Record<string, BillingUserSummary | null> = {};
        for (const uid of userIds) {
          const cached = getCachedBillingUser(uid);
          if (cached !== undefined) {
            cachedPatch[uid] = cached;
          }
        }
        if (Object.keys(cachedPatch).length > 0) {
          setOrderUsersById((prev) => ({ ...prev, ...cachedPatch }));
        }
        void premiumManagementService
          .resolveBillingUsersByIds(userIds)
          .then((resolvedMap) => {
            if (orderUsersReqRef.current === reqId) {
              setOrderUsersById((prev) => ({ ...prev, ...resolvedMap }));
            }
          });
      }

      return true;
    } catch (err) {
      if (isForbiddenBillingError(err)) {
        setForbiddenError(true);
        return false;
      }
      const message =
        err instanceof Error
          ? err.message
          : t("premiumManagement.payments.toasts.loadPaymentsFailed");
      setOrdersError(message);
      showToast.error(message);
      return false;
    } finally {
      setOrdersLoading(false);
    }
  }, [
    invalidOrderDateRange,
    ordersPage,
    orderCreatedFrom,
    orderCreatedTo,
    orderReconcileFilter,
    orderStatusFilter,
    orderRefundStatusFilter,
    deferredOrderCode,
    activeOrderUserId,
    t,
  ]);

  const loadPlans = useCallback(async (): Promise<boolean> => {
    setPlansLoading(true);
    setPlansError(null);
    try {
      const res = await premiumManagementService.listPlans({
        page: planPage,
        limit: PLANS_PAGE_SIZE,
        ...(deferredPlanCode && PLAN_CODE_FILTER_REGEX.test(deferredPlanCode)
          ? { code: deferredPlanCode }
          : {}),
        ...(planStatusFilter !== "all" ? { status: planStatusFilter } : {}),
      });
      setPlanVersions(res.items);
      setPlanPagination({
        page: res.page,
        limit: res.limit,
        total: res.total,
        totalPages: res.totalPages,
      });
      return true;
    } catch (err) {
      if (isForbiddenBillingError(err)) {
        setForbiddenError(true);
        return false;
      }
      const message =
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.loadPlansFailed");
      setPlansError(message);
      showToast.error(message);
      return false;
    } finally {
      setPlansLoading(false);
    }
  }, [planPage, deferredPlanCode, planStatusFilter, t]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReceipts();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReceipts]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOrders();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadOrders]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPlans();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadPlans]);

  useEffect(() => {
    if (!patientDropdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        patientComboboxRef.current &&
        !patientComboboxRef.current.contains(event.target as Node)
      ) {
        setPatientDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPatientDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [patientDropdownOpen]);

  useEffect(() => {
    if (!patientDropdownOpen || selectedOrderPatient || selectedRawPatientId) {
      return;
    }
    const q = patientSearchInput.trim();
    if (q.length < 2) {
      const resetTimer = window.setTimeout(() => {
        setPatientSuggestions([]);
        setPatientSearchLoading(false);
      }, 0);
      return () => window.clearTimeout(resetTimer);
    }

    const reqId = ++patientSearchReqRef.current;
    const timer = window.setTimeout(() => {
      setPatientSearchLoading(true);
      void premiumManagementService
        .searchBillingPatients(q, 10)
        .then((results) => {
          if (patientSearchReqRef.current === reqId) {
            setPatientSuggestions(results);
          }
        })
        .catch(() => {
          if (patientSearchReqRef.current === reqId) {
            setPatientSuggestions([]);
          }
        })
        .finally(() => {
          if (patientSearchReqRef.current === reqId) {
            setPatientSearchLoading(false);
          }
        });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [
    patientSearchInput,
    patientDropdownOpen,
    selectedOrderPatient,
    selectedRawPatientId,
  ]);

  const handleRefreshAll = useCallback(async () => {
    if (isRefreshing || receiptsLoading || ordersLoading || plansLoading) return;
    const activeTabHasInvalidDates =
      (activeTab === "receipts" && invalidReceiptDateRange) ||
      (activeTab === "orders" && invalidOrderDateRange);
    if (activeTabHasInvalidDates) {
      showToast.error(t("premiumManagement.filters.invalidDateRange"));
    }
    setIsRefreshing(true);
    setForbiddenError(false);
    try {
      const [receiptsOk, ordersOk, plansOk] = await Promise.all([
        loadReceipts(),
        loadOrders(),
        loadPlans(),
      ]);
      if (
        !activeTabHasInvalidDates &&
        (invalidReceiptDateRange || receiptsOk) &&
        (invalidOrderDateRange || ordersOk) &&
        plansOk
      ) {
        showToast.success(t("premiumManagement.payments.toasts.refreshed"));
      }
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  }, [
    activeTab,
    invalidReceiptDateRange,
    invalidOrderDateRange,
    isRefreshing,
    receiptsLoading,
    ordersLoading,
    plansLoading,
    loadReceipts,
    loadOrders,
    loadPlans,
    t,
  ]);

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

  // Plan actions
  const handleDeployDefaults = async () => {
    if (busyId) return;
    setBusyId("deploy-defaults");
    try {
      await premiumManagementService.deployDefaults();
      showToast.success(t("premiumManagement.toasts.deployedSuccess"));
      setPlanPage(1);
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

  const handleCreateDraft = async (input: BillingPlanDraft) => {
    try {
      await premiumManagementService.createDraft(input);
      showToast.success(
        t("premiumManagement.toasts.draftCreated", { code: input.code }),
      );
      setIsEditPlanOpen(false);
      setModalSourcePlan(null);
      setPlanPage(1);
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.createDraftFailed"),
      );
    }
  };

  const handleUpdateDraft = async (
    planId: string,
    input: UpdateBillingPlanDraft,
  ) => {
    try {
      await premiumManagementService.updateDraft(planId, input);
      showToast.success(t("premiumManagement.toasts.draftUpdated"));
      setIsEditPlanOpen(false);
      setModalSourcePlan(null);
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.updateDraftFailed"),
      );
    }
  };

  // Cross-tab navigation from Order Detail -> Confirmed Receipts filtered by orderCode
  const handleViewReceiptsByOrderCode = (orderCode: string) => {
    setInspectedOrderId(null);
    setInspectedInitialOrder(null);
    setReceiptTypeFilter("all");
    setReceiptDatePreset("all");
    setReceiptPaidFrom("");
    setReceiptPaidTo("");
    setReceiptProviderTxInput("");
    setReceiptBankCodeInput("");
    setReceiptOrderCodeInput(orderCode);
    setReceiptsPage(1);
    setActiveTab("receipts");
  };

  const applyReceiptDatePreset = (preset: Exclude<DatePreset, "custom">) => {
    setReceiptDatePreset(preset);
    if (preset === "all") {
      setReceiptPaidFrom("");
      setReceiptPaidTo("");
    } else if (preset === "today") {
      const today = getTodayLocalDateInput();
      setReceiptPaidFrom(today);
      setReceiptPaidTo(today);
    } else if (preset === "7d") {
      setReceiptPaidFrom(getDaysAgoLocalDateInput(6));
      setReceiptPaidTo(getTodayLocalDateInput());
    } else if (preset === "30d") {
      setReceiptPaidFrom(getDaysAgoLocalDateInput(29));
      setReceiptPaidTo(getTodayLocalDateInput());
    }
    setReceiptsPage(1);
  };

  const resetReceiptFilters = () => {
    setReceiptTypeFilter("all");
    setReceiptDatePreset("all");
    setReceiptPaidFrom("");
    setReceiptPaidTo("");
    setReceiptOrderCodeInput("");
    setReceiptProviderTxInput("");
    setReceiptBankCodeInput("");
    setReceiptsPage(1);
  };

  const handleReceiptPaidFromChange = (nextFrom: string) => {
    setReceiptDatePreset("custom");
    setReceiptPaidFrom(nextFrom);
    setReceiptsPage(1);
    if (nextFrom && receiptPaidTo && nextFrom > receiptPaidTo) {
      showToast.error(t("premiumManagement.filters.invalidDateRange"));
    }
  };

  const handleReceiptPaidToChange = (nextTo: string) => {
    setReceiptDatePreset("custom");
    setReceiptPaidTo(nextTo);
    setReceiptsPage(1);
    if (receiptPaidFrom && nextTo && receiptPaidFrom > nextTo) {
      showToast.error(t("premiumManagement.filters.invalidDateRange"));
    }
  };

  const handleOrderCreatedFromChange = (nextFrom: string) => {
    setOrderCreatedFrom(nextFrom);
    setOrdersPage(1);
    if (nextFrom && orderCreatedTo && nextFrom > orderCreatedTo) {
      showToast.error(t("premiumManagement.filters.invalidDateRange"));
    }
  };

  const handleOrderCreatedToChange = (nextTo: string) => {
    setOrderCreatedTo(nextTo);
    setOrdersPage(1);
    if (orderCreatedFrom && nextTo && orderCreatedFrom > nextTo) {
      showToast.error(t("premiumManagement.filters.invalidDateRange"));
    }
  };

  const handlePatientSearchInputChange = (value: string) => {
    setPatientSearchInput(value);
    if (selectedOrderPatient || selectedRawPatientId) {
      setSelectedOrderPatient(null);
      setSelectedRawPatientId("");
      setOrdersPage(1);
    }
    setPatientDropdownOpen(Boolean(value.trim()));
  };

  const handleSelectOrderPatient = (user: BillingUserSummary) => {
    setSelectedOrderPatient(user);
    setSelectedRawPatientId("");
    setPatientSearchInput(user.fullName);
    setPatientSuggestions([]);
    setPatientDropdownOpen(false);
    setOrdersPage(1);
    setOrderUsersById((prev) => ({ ...prev, [user.id]: user }));
  };

  const handleSelectRawPatientId = (rawId: string) => {
    const cleanId = rawId.trim();
    setSelectedOrderPatient(null);
    setSelectedRawPatientId(cleanId);
    setPatientSearchInput(cleanId);
    setPatientSuggestions([]);
    setPatientDropdownOpen(false);
    setOrdersPage(1);
  };

  const clearPatientFilter = () => {
    setPatientSearchInput("");
    setSelectedOrderPatient(null);
    setSelectedRawPatientId("");
    setPatientSuggestions([]);
    setPatientSearchLoading(false);
    setPatientDropdownOpen(false);
    setOrdersPage(1);
  };

  const resetOrderFilters = () => {
    setOrderReconcileFilter("all");
    setOrderStatusFilter("all");
    setOrderRefundStatusFilter("all");
    setOrderCodeFilterInput("");
    setPatientSearchInput("");
    setSelectedOrderPatient(null);
    setSelectedRawPatientId("");
    setPatientSuggestions([]);
    setPatientSearchLoading(false);
    setPatientDropdownOpen(false);
    setOrderCreatedFrom("");
    setOrderCreatedTo("");
    setOrdersPage(1);
  };

  const resetPlanFilters = () => {
    setPlanCodeFilterInput("");
    setPlanStatusFilter("all");
    setPlanPage(1);
  };

  const hasActiveReceiptFilters =
    receiptTypeFilter !== "all" ||
    Boolean(
      receiptPaidFrom ||
        receiptPaidTo ||
        receiptOrderCodeInput.trim() ||
        receiptProviderTxInput.trim() ||
        receiptBankCodeInput.trim(),
    );

  const hasActiveOrderFilters =
    orderReconcileFilter !== "all" ||
    orderStatusFilter !== "all" ||
    orderRefundStatusFilter !== "all" ||
    Boolean(
      orderCodeFilterInput.trim() ||
        patientSearchInput.trim() ||
        activeOrderUserId ||
        orderCreatedFrom ||
        orderCreatedTo,
    );

  const hasActivePlanFilters =
    Boolean(planCodeFilterInput.trim()) || planStatusFilter !== "all";

  const copyToClipboard = (value: string) => {
    void navigator.clipboard?.writeText(value);
    showToast.success(t("premiumManagement.payments.toasts.copied"));
  };

  const formatDateTime = (iso?: string | null) => {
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

  const renderRefundStatusBadge = (status: RefundStatus) => {
    switch (status) {
      case "requested":
        return (
          <Badge className="bg-amber-500 text-white text-[10px] whitespace-nowrap">
            {t("premiumManagement.refunds.status.requested")}
          </Badge>
        );
      case "approved":
      case "processing":
        return (
          <Badge className="bg-sky-600 text-white text-[10px] whitespace-nowrap">
            {t(`premiumManagement.refunds.status.${status}`)}
          </Badge>
        );
      case "succeeded":
        return (
          <Badge className="bg-emerald-600 text-white text-[10px] whitespace-nowrap">
            {t("premiumManagement.refunds.status.succeeded")}
          </Badge>
        );
      case "failed":
        return (
          <Badge variant="destructive" className="text-[10px] whitespace-nowrap">
            {t("premiumManagement.refunds.status.failed")}
          </Badge>
        );
      case "rejected":
        return (
          <Badge variant="secondary" className="text-[10px] whitespace-nowrap">
            {t("premiumManagement.refunds.status.rejected")}
          </Badge>
        );
      case "manual_review":
        return (
          <Badge className="bg-purple-600 text-white text-[10px] whitespace-nowrap">
            {t("premiumManagement.refunds.status.manual_review")}
          </Badge>
        );
    }
  };

  const renderReconciliationBadge = (status: BillingReconciliationStatus) => {
    switch (status) {
      case "verified":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
            <CheckCircle2 size={11} />
            {t("premiumManagement.reconciliation.verified")}
          </span>
        );
      case "unconfirmed":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 dark:bg-sky-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300 whitespace-nowrap">
            <Clock size={11} />
            {t("premiumManagement.reconciliation.unconfirmed")}
          </span>
        );
      case "grant_missing":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
            <AlertTriangle size={11} />
            {t("premiumManagement.reconciliation.grant_missing")}
          </span>
        );
      case "review_required":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 whitespace-nowrap">
            <ShieldCheck size={11} />
            {t("premiumManagement.reconciliation.review_required")}
          </span>
        );
    }
  };

  const publishedInPageCount = planVersions.filter(
    (p) => p.status === "published",
  ).length;
  const draftInPageCount = planVersions.filter(
    (p) => p.status === "draft",
  ).length;

  if (forbiddenError) {
    return (
      <div className="p-6 max-w-4xl mx-auto animate-fade-in">
        <div className="rounded-3xl border border-rose-200 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-10 text-center space-y-4 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
            <Lock size={26} />
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {t("premiumManagement.forbidden.title")}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
            {t("premiumManagement.forbidden.desc")}
          </p>
        </div>
      </div>
    );
  }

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
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
            {t("premiumManagement.title")}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            {t("premiumManagement.subtitleReal")}
          </p>
        </div>
        <button
          type="button"
          disabled={
            receiptsLoading ||
            ordersLoading ||
            plansLoading ||
            isRefreshing ||
            Boolean(busyId)
          }
          onClick={() => void handleRefreshAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={
              receiptsLoading || ordersLoading || plansLoading || isRefreshing
                ? "animate-spin"
                : ""
            }
          />
          <span>{t("common.refresh")}</span>
        </button>
      </div>

      {/* Tab-specific KPI Cards */}
      {activeTab === "receipts" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {receiptsLoading ? (
            [1, 2, 3, 4].map((idx) => (
              <div
                key={`rcpt-kpi-${idx}`}
                className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 space-y-3"
              >
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-7 w-40" />
                <Skeleton className="h-3 w-44" />
              </div>
            ))
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center shrink-0">
                  <ArrowDownLeft className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.receipts.kpi.incomingTitle")}
                  </p>
                  <h3 className="text-lg font-bold text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                    +{receiptsIncomingAmount.toLocaleString(locale)} VND
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1 leading-relaxed">
                    {t("premiumManagement.receipts.kpi.incomingNote")}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-full bg-rose-500/10 dark:bg-rose-500/20 flex items-center justify-center shrink-0">
                  <ArrowUpRight className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.receipts.kpi.outgoingTitle")}
                  </p>
                  <h3 className="text-lg font-bold text-rose-600 dark:text-rose-400 mt-1 truncate">
                    {receiptsOutgoingAmount > 0 ? "-" : ""}
                    {receiptsOutgoingAmount.toLocaleString(locale)} VND
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1 leading-relaxed">
                    {t("premiumManagement.receipts.kpi.outgoingNote")}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-full bg-indigo-500/10 dark:bg-indigo-500/20 flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.receipts.kpi.netTitle")}
                  </p>
                  <h3
                    className={`text-lg font-bold mt-1 truncate ${
                      receiptsNetAmount >= 0
                        ? "text-slate-900 dark:text-slate-100"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {receiptsNetAmount > 0
                      ? "+"
                      : receiptsNetAmount < 0
                        ? "-"
                        : ""}
                    {Math.abs(receiptsNetAmount).toLocaleString(locale)} VND
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1 leading-relaxed">
                    {t("premiumManagement.receipts.kpi.netNote")}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-full bg-sky-500/10 dark:bg-sky-500/20 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.receipts.kpi.countTitle")}
                  </p>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 truncate">
                    {receiptsPagination.total.toLocaleString(locale)}
                  </h3>
                  <p
                    className={`text-[11px] mt-1 leading-relaxed ${
                      invalidReceiptDateRange
                        ? "font-semibold text-rose-600 dark:text-rose-400"
                        : "text-gray-400 dark:text-gray-500"
                    }`}
                  >
                    {invalidReceiptDateRange
                      ? t("premiumManagement.receipts.kpi.invalidDateScope")
                      : receiptPaidFrom || receiptPaidTo
                        ? `${receiptPaidFrom || "..."} → ${receiptPaidTo || "..."}`
                        : t("premiumManagement.receipts.kpi.missingDateHint")}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      ) : activeTab === "orders" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {ordersLoading ? (
            [1, 2, 3, 4].map((idx) => (
              <div
                key={`ord-kpi-${idx}`}
                className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 space-y-3"
              >
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-7 w-28" />
                <Skeleton className="h-3 w-44" />
              </div>
            ))
          ) : (
            <>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-5 flex items-start gap-4">
                <div className="w-11 h-11 rounded-full bg-brand/15 flex items-center justify-center shrink-0">
                  <Receipt className="w-5 h-5 text-brand" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.orders.kpi.totalOrders")}
                  </p>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {ordersPagination.total.toLocaleString(locale)}
                  </h3>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.orders.kpi.totalOrdersSub")}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setOrderReconcileFilter("grant_missing");
                  setOrdersPage(1);
                }}
                className="text-left bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-amber-200/70 dark:border-amber-900/40 hover:border-amber-400 dark:hover:border-amber-700 p-5 flex items-start gap-4 transition-colors"
              >
                <div className="w-11 h-11 rounded-full bg-amber-500/10 dark:bg-amber-500/20 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.orders.kpi.filterGrantMissing")}
                  </p>
                  <p className="text-xs font-semibold text-amber-700 dark:text-amber-300 mt-1.5">
                    {t("premiumManagement.reconciliation.grant_missing")}
                  </p>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.orders.kpi.filterGrantMissingSub")}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOrderReconcileFilter("review_required");
                  setOrdersPage(1);
                }}
                className="text-left bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-rose-200/70 dark:border-rose-900/40 hover:border-rose-400 dark:hover:border-rose-700 p-5 flex items-start gap-4 transition-colors"
              >
                <div className="w-11 h-11 rounded-full bg-rose-500/10 dark:bg-rose-500/20 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-rose-600 dark:text-rose-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.orders.kpi.filterReview")}
                  </p>
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 mt-1.5">
                    {t("premiumManagement.reconciliation.review_required")}
                  </p>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.orders.kpi.filterReviewSub")}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOrderRefundStatusFilter("requested");
                  setOrdersPage(1);
                }}
                className={`text-left bg-white dark:bg-slate-900 rounded-xl shadow-sm border p-5 flex items-start gap-4 transition-colors ${
                  orderRefundStatusFilter === "requested"
                    ? "border-indigo-500 ring-1 ring-indigo-500/40"
                    : "border-indigo-200/70 dark:border-indigo-900/40 hover:border-indigo-400 dark:hover:border-indigo-700"
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-indigo-500/10 dark:bg-indigo-500/20 flex items-center justify-center shrink-0">
                  <RotateCcw className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.orders.kpi.filterRefundRequested")}
                  </p>
                  <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 mt-1.5">
                    {t("premiumManagement.refunds.status.requested")}
                  </p>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-1">
                    {t("premiumManagement.orders.kpi.filterRefundRequestedSub")}
                  </p>
                </div>
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {plansLoading ? (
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
                <div className="w-12 h-12 rounded-full bg-brand/15 flex items-center justify-center mr-4">
                  <CreditCard className="w-6 h-6 text-brand" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.stats.totalMatchingPlans")}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {planPagination.total}
                  </h3>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 flex items-center">
                <div className="w-12 h-12 rounded-full bg-emerald-500/10 dark:bg-emerald-500/20 flex items-center justify-center mr-4">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.stats.publishedPlansPage")}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {publishedInPageCount}
                  </h3>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 p-6 flex items-center">
                <div className="w-12 h-12 rounded-full bg-amber-500/10 dark:bg-amber-500/20 flex items-center justify-center mr-4">
                  <Sparkles className="w-6 h-6 text-amber-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
                    {t("premiumManagement.stats.draftPlansPage")}
                  </p>
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
                    {draftInPageCount}
                  </h3>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Main 3-Tab Container */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 overflow-visible">
        <div className="border-b border-gray-100 dark:border-slate-800 px-6 py-4 flex flex-wrap justify-between items-center gap-4">
          <div className="flex flex-wrap gap-6">
            <button
              type="button"
              className={`font-medium pb-4 border-b-2 -mb-4 transition-colors inline-flex items-center gap-2 text-sm ${
                activeTab === "receipts"
                  ? "border-brand text-brand"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("receipts")}
            >
              <FileSpreadsheet size={16} />
              <span>{t("premiumManagement.tabs.receipts")}</span>
            </button>
            <button
              type="button"
              className={`font-medium pb-4 border-b-2 -mb-4 transition-colors inline-flex items-center gap-2 text-sm ${
                activeTab === "orders"
                  ? "border-brand text-brand"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("orders")}
            >
              <Receipt size={16} />
              <span>{t("premiumManagement.tabs.orders")}</span>
            </button>
            <button
              type="button"
              className={`font-medium pb-4 border-b-2 -mb-4 transition-colors inline-flex items-center gap-2 text-sm ${
                activeTab === "plans"
                  ? "border-brand text-brand"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
              onClick={() => setActiveTab("plans")}
            >
              <Sparkles size={16} />
              <span>{t("premiumManagement.tabs.config")}</span>
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {/* ================= TAB 1: TRANSACTION HISTORY ================= */}
          {activeTab === "receipts" && (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["all", "today", "7d", "30d"] as const).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => applyReceiptDatePreset(preset)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                            receiptDatePreset === preset
                              ? "bg-brand text-slate-900 shadow-sm"
                              : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                          }`}
                        >
                          {t(`premiumManagement.receipts.presets.${preset}`)}
                        </button>
                      ))}
                    </div>

                    <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 hidden sm:block" />

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["all", "payment", "refund"] as const).map((txType) => (
                        <button
                          key={txType}
                          type="button"
                          onClick={() => {
                            setReceiptTypeFilter(txType);
                            setReceiptsPage(1);
                          }}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                            receiptTypeFilter === txType
                              ? txType === "refund"
                                ? "bg-rose-600 text-white shadow-sm"
                                : txType === "payment"
                                  ? "bg-emerald-600 text-white shadow-sm"
                                  : "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-sm"
                              : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                          }`}
                        >
                          {t(`premiumManagement.receipts.types.${txType}`)}
                        </button>
                      ))}
                    </div>
                  </div>
                  {hasActiveReceiptFilters && (
                    <button
                      type="button"
                      onClick={resetReceiptFilters}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <RotateCcw size={12} />
                      <span>{t("premiumManagement.payments.table.resetFilters")}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.receipts.filters.transactionFrom")}
                    </label>
                    <input
                      type="date"
                      aria-invalid={invalidReceiptDateRange}
                      value={receiptPaidFrom}
                      onChange={(e) => handleReceiptPaidFromChange(e.target.value)}
                      className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                        invalidReceiptDateRange
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500"
                          : "border-slate-200 dark:border-slate-700 focus:ring-brand"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.receipts.filters.transactionTo")}
                    </label>
                    <input
                      type="date"
                      aria-invalid={invalidReceiptDateRange}
                      value={receiptPaidTo}
                      onChange={(e) => handleReceiptPaidToChange(e.target.value)}
                      className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                        invalidReceiptDateRange
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500"
                          : "border-slate-200 dark:border-slate-700 focus:ring-brand"
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.receipts.filters.orderCode")}
                    </label>
                    <input
                      type="text"
                      value={receiptOrderCodeInput}
                      onChange={(e) => {
                        setReceiptOrderCodeInput(e.target.value);
                        setReceiptsPage(1);
                      }}
                      placeholder="PAY..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    {invalidReceiptOrderCode && (
                      <p className="text-[10px] text-rose-500 mt-1">
                        {t("premiumManagement.filters.invalidOrderCode")}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.receipts.filters.providerTxNo")}
                    </label>
                    <input
                      type="text"
                      value={receiptProviderTxInput}
                      onChange={(e) => {
                        setReceiptProviderTxInput(e.target.value);
                        setReceiptsPage(1);
                      }}
                      placeholder="14829104"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    {invalidReceiptProviderTx && (
                      <p className="text-[10px] text-rose-500 mt-1">
                        {t("premiumManagement.filters.digitsOnly")}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.receipts.filters.bankCode")}
                    </label>
                    <input
                      type="text"
                      value={receiptBankCodeInput}
                      onChange={(e) => {
                        setReceiptBankCodeInput(e.target.value.toUpperCase());
                        setReceiptsPage(1);
                      }}
                      placeholder="NCB, VCB..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono uppercase text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    {invalidReceiptBankCode && (
                      <p className="text-[10px] text-rose-500 mt-1">
                        {t("premiumManagement.filters.alphanumericOnly")}
                      </p>
                    )}
                  </div>
                </div>

                {invalidReceiptDateRange && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertTriangle size={13} className="shrink-0" />
                    <span>{t("premiumManagement.filters.invalidDateRange")}</span>
                  </p>
                )}
              </div>

              {receiptsError ? (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-8 text-center space-y-3">
                  <AlertTriangle size={28} className="mx-auto text-rose-500" />
                  <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    {receiptsError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadReceipts()}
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
                            {t("premiumManagement.receipts.table.orderCode")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.receipts.table.type")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.receipts.table.providerTxNo")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.receipts.table.plan")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.receipts.table.bankCode")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.receipts.table.amount")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.receipts.table.transactionAt")}
                          </th>
                          <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                            {t("premiumManagement.payments.table.actions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {receiptsLoading ? (
                          Array.from({ length: 5 }).map((_, idx) => (
                            <tr key={`rcpt-skel-${idx}`}>
                              {Array.from({ length: 8 }).map((__, colIdx) => (
                                <td key={colIdx} className="px-4 py-3.5">
                                  <Skeleton className="h-4 w-24" />
                                </td>
                              ))}
                            </tr>
                          ))
                        ) : receipts.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="px-6 py-12 text-center">
                              <div className="space-y-2">
                                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                  {t("premiumManagement.receipts.emptyTitle")}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {t("premiumManagement.receipts.emptyHint")}
                                </p>
                                {hasActiveReceiptFilters && (
                                  <button
                                    type="button"
                                    onClick={resetReceiptFilters}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                                  >
                                    <RotateCcw size={12} />
                                    <span>
                                      {t("premiumManagement.payments.table.resetFilters")}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          receipts.map((item) => {
                            const isRefundRow = item.type === "refund";
                            const txTimestamp = item.transactionAt ?? item.providerPaidAt;
                            return (
                              <tr
                                key={item.id}
                                className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                              >
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  {item.orderCode ? (
                                    <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                      <span>{item.orderCode}</span>
                                      <button
                                        type="button"
                                        onClick={() => copyToClipboard(item.orderCode!)}
                                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <span className="font-mono text-slate-500">
                                      {item.orderId}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                      isRefundRow
                                        ? "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300"
                                        : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300"
                                    }`}
                                  >
                                    {isRefundRow ? (
                                      <ArrowUpRight size={11} />
                                    ) : (
                                      <ArrowDownLeft size={11} />
                                    )}
                                    <span>
                                      {t(
                                        `premiumManagement.receipts.types.${
                                          isRefundRow ? "refund" : "payment"
                                        }`,
                                      )}
                                    </span>
                                  </span>
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap font-mono text-slate-700 dark:text-slate-300">
                                  {item.providerTransactionNo ? (
                                    <div className="flex items-center gap-1.5">
                                      <span>{item.providerTransactionNo}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          copyToClipboard(item.providerTransactionNo!)
                                        }
                                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  {item.plan ? (
                                    <div>
                                      <span className="inline-flex items-center rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                        {item.plan.code} (v{item.plan.version})
                                      </span>
                                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                        {item.plan.name}
                                      </div>
                                    </div>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap text-slate-700 dark:text-slate-300">
                                  {item.provider === "mock" ? (
                                    <span className="inline-flex items-center rounded-full bg-purple-100 dark:bg-purple-950/60 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
                                      {t("premiumManagement.refunds.mockProviderBadge")}
                                    </span>
                                  ) : (
                                    `${(item.provider || "vnpay").toUpperCase()} • ${
                                      item.bankCode || "—"
                                    }`
                                  )}
                                </td>
                                <td
                                  className={`px-4 py-3.5 whitespace-nowrap font-bold ${
                                    isRefundRow
                                      ? "text-rose-600 dark:text-rose-400"
                                      : "text-emerald-600 dark:text-emerald-400"
                                  }`}
                                >
                                  {isRefundRow ? "-" : "+"}
                                  {item.amount.toLocaleString(locale)} {item.currency}
                                </td>
                                <td className="px-4 py-3.5 whitespace-nowrap">
                                  {txTimestamp ? (
                                    <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                                      {formatDateTime(txTimestamp)}
                                    </span>
                                  ) : !isRefundRow ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 dark:bg-amber-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                                      <AlertTriangle size={11} />
                                      {t("premiumManagement.receipts.missingProviderDate")}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInspectedInitialOrder(null);
                                      setInspectedOrderId(item.orderId);
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium inline-flex items-center gap-1"
                                  >
                                    <Eye size={11} />
                                    <span>
                                      {t("premiumManagement.receipts.viewOrder")}
                                    </span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <TablePagination
                    page={receiptsPagination.page}
                    totalPages={receiptsPagination.totalPages}
                    totalItems={receiptsPagination.total}
                    pageSize={RECEIPTS_PAGE_SIZE}
                    shownCount={receipts.length}
                    disabled={receiptsLoading || isRefreshing}
                    onPageChange={setReceiptsPage}
                  />
                </div>
              )}
            </>
          )}

          {/* ================= TAB 2: PAYMENT ORDERS & RECONCILIATION ================= */}
          {activeTab === "orders" && (
            <>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        "all",
                        "verified",
                        "unconfirmed",
                        "grant_missing",
                        "review_required",
                      ] as const
                    ).map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setOrderReconcileFilter(key);
                          setOrdersPage(1);
                        }}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          orderReconcileFilter === key
                            ? "bg-brand text-slate-900 shadow-sm"
                            : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        }`}
                      >
                        {key === "all"
                          ? t("premiumManagement.orders.filters.allReconciliation")
                          : t(`premiumManagement.reconciliation.${key}`)}
                      </button>
                    ))}
                  </div>
                  {hasActiveOrderFilters && (
                    <button
                      type="button"
                      onClick={resetOrderFilters}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                    >
                      <RotateCcw size={12} />
                      <span>{t("premiumManagement.payments.table.resetFilters")}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.orders.filters.orderStatus")}
                    </label>
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => {
                        setOrderStatusFilter(
                          e.target.value as "all" | PaymentOrderStatus,
                        );
                        setOrdersPage(1);
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    >
                      <option value="all">
                        {t("premiumManagement.orders.filters.allStatuses")}
                      </option>
                      {(
                        [
                          "created",
                          "pending",
                          "processing",
                          "paid",
                          "expired",
                          "cancelled",
                          "failed",
                          "refund_pending",
                          "refunded",
                        ] as const
                      ).map((st) => (
                        <option key={st} value={st}>
                          {t(`premiumManagement.payments.status.${st}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.orders.filters.refundStatus")}
                    </label>
                    <select
                      value={orderRefundStatusFilter}
                      onChange={(e) => {
                        setOrderRefundStatusFilter(
                          e.target.value as "all" | RefundStatus,
                        );
                        setOrdersPage(1);
                      }}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    >
                      <option value="all">
                        {t("premiumManagement.orders.filters.allRefundStatuses")}
                      </option>
                      {(
                        [
                          "requested",
                          "approved",
                          "processing",
                          "succeeded",
                          "failed",
                          "rejected",
                          "manual_review",
                        ] as const
                      ).map((rf) => (
                        <option key={rf} value={rf}>
                          {t(`premiumManagement.refunds.status.${rf}`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.orders.filters.orderCode")}
                    </label>
                    <input
                      type="text"
                      value={orderCodeFilterInput}
                      onChange={(e) => {
                        setOrderCodeFilterInput(e.target.value);
                        setOrdersPage(1);
                      }}
                      placeholder="PAY..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                    />
                    {invalidOrderCode && (
                      <p className="text-[10px] text-rose-500 mt-1">
                        {t("premiumManagement.filters.invalidOrderCode")}
                      </p>
                    )}
                  </div>

                  <div ref={patientComboboxRef} className="relative">
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.orders.filters.patient")}
                    </label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        {selectedOrderPatient ? (
                          <User size={13} className="text-brand" />
                        ) : (
                          <Search size={13} />
                        )}
                      </span>
                      <input
                        type="text"
                        value={patientSearchInput}
                        onChange={(e) => handlePatientSearchInputChange(e.target.value)}
                        onFocus={() => {
                          if (
                            !selectedOrderPatient &&
                            !selectedRawPatientId &&
                            patientSearchInput.trim()
                          ) {
                            setPatientDropdownOpen(true);
                          }
                        }}
                        placeholder={t("premiumManagement.orders.filters.patientPlaceholder")}
                        className={`w-full rounded-xl border bg-white dark:bg-slate-950 pl-8 pr-8 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand ${
                          selectedOrderPatient || selectedRawPatientId
                            ? "border-brand/60 dark:border-brand/60 font-medium"
                            : "border-slate-200 dark:border-slate-700"
                        }`}
                      />
                      {(patientSearchInput ||
                        selectedOrderPatient ||
                        selectedRawPatientId) && (
                        <button
                          type="button"
                          onClick={clearPatientFilter}
                          aria-label={t("premiumManagement.orders.filters.patientClear")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>

                    {patientDropdownOpen &&
                      !selectedOrderPatient &&
                      !selectedRawPatientId &&
                      patientSearchInput.trim().length > 0 && (
                        <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg">
                          {patientSearchInput.trim().length < 2 ? (
                            <p className="px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {t("premiumManagement.orders.filters.patientMinChars")}
                            </p>
                          ) : patientSearchLoading ? (
                            <div className="flex items-center gap-2 px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                              <Loader2 size={13} className="animate-spin" />
                              <span>
                                {t("premiumManagement.orders.filters.patientSearching")}
                              </span>
                            </div>
                          ) : (
                            <div className="py-1">
                              {patientSuggestions.map((user) => (
                                <button
                                  key={user.id}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => handleSelectOrderPatient(user)}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors flex flex-col gap-0.5"
                                >
                                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {user.fullName}
                                  </span>
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                    {user.email || user.phoneNumber || user.id}
                                  </span>
                                </button>
                              ))}

                              {patientSuggestions.length === 0 &&
                                !MONGO_ID_REGEX.test(patientSearchInput.trim()) && (
                                  <p className="px-3 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                                    {t("premiumManagement.orders.filters.patientNoMatch")}
                                  </p>
                                )}

                              {MONGO_ID_REGEX.test(patientSearchInput.trim()) && (
                                <button
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() =>
                                    handleSelectRawPatientId(patientSearchInput)
                                  }
                                  className="w-full border-t border-slate-100 dark:border-slate-800 px-3 py-2 text-left text-[11px] font-mono font-medium text-brand hover:bg-slate-50 dark:hover:bg-slate-800/80 truncate"
                                >
                                  {t("premiumManagement.orders.filters.patientUseRawId", {
                                    id: patientSearchInput.trim(),
                                  })}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.orders.filters.createdFrom")}
                    </label>
                    <input
                      type="date"
                      aria-invalid={invalidOrderDateRange}
                      value={orderCreatedFrom}
                      onChange={(e) => handleOrderCreatedFromChange(e.target.value)}
                      className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                        invalidOrderDateRange
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500"
                          : "border-slate-200 dark:border-slate-700 focus:ring-brand"
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                      {t("premiumManagement.orders.filters.createdTo")}
                    </label>
                    <input
                      type="date"
                      aria-invalid={invalidOrderDateRange}
                      value={orderCreatedTo}
                      onChange={(e) => handleOrderCreatedToChange(e.target.value)}
                      className={`w-full rounded-xl border bg-white dark:bg-slate-950 px-3 py-2 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 ${
                        invalidOrderDateRange
                          ? "border-rose-400 dark:border-rose-500 focus:ring-rose-500"
                          : "border-slate-200 dark:border-slate-700 focus:ring-brand"
                      }`}
                    />
                  </div>
                </div>

                {invalidOrderDateRange && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertTriangle size={13} className="shrink-0" />
                    <span>{t("premiumManagement.filters.invalidDateRange")}</span>
                  </p>
                )}
              </div>

              {ordersError ? (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-8 text-center space-y-3">
                  <AlertTriangle size={28} className="mx-auto text-rose-500" />
                  <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    {ordersError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadOrders()}
                    className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                  >
                    {t("common.retry")}
                  </button>
                </div>
              ) : (
                <div className="border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[1040px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase border-b border-slate-200 dark:border-slate-800">
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.orders.table.orderCode")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.orders.table.patient")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.plan")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.amount")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.payments.table.status")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.orders.table.reconciliation")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.orders.table.latestCapture")}
                          </th>
                          <th className="px-4 py-3 font-semibold whitespace-nowrap">
                            {t("premiumManagement.orders.createdAt")}
                          </th>
                          <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                            {t("premiumManagement.payments.table.actions")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {ordersLoading ? (
                          Array.from({ length: 5 }).map((_, idx) => (
                            <tr key={`ord-skel-${idx}`}>
                              {Array.from({ length: 9 }).map((__, colIdx) => (
                                <td key={colIdx} className="px-4 py-3.5">
                                  <Skeleton className="h-4 w-24" />
                                </td>
                              ))}
                            </tr>
                          ))
                        ) : orders.length === 0 ? (
                          <tr>
                            <td colSpan={9} className="px-6 py-12 text-center">
                              <div className="space-y-2">
                                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                                  {t("premiumManagement.payments.table.noResults")}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {t("premiumManagement.payments.table.noResultsHint")}
                                </p>
                                {hasActiveOrderFilters && (
                                  <button
                                    type="button"
                                    onClick={resetOrderFilters}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                                  >
                                    <RotateCcw size={12} />
                                    <span>
                                      {t("premiumManagement.payments.table.resetFilters")}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          orders.map((ord) => (
                            <tr
                              key={ord.id}
                              className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30"
                            >
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                                  <span>{ord.orderCode}</span>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(ord.orderCode)}
                                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                  >
                                    <Copy size={12} />
                                  </button>
                                </div>
                                <div className="text-[10px] font-mono text-slate-400 truncate max-w-[160px]">
                                  {ord.id}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                {(() => {
                                  const patient =
                                    orderUsersById[ord.userId] !== undefined
                                      ? orderUsersById[ord.userId]
                                      : getCachedBillingUser(ord.userId);
                                  const shortId =
                                    ord.userId.length > 12
                                      ? `${ord.userId.slice(0, 6)}…${ord.userId.slice(-4)}`
                                      : ord.userId;

                                  return (
                                    <div className="space-y-0.5 max-w-[190px]">
                                      {patient === undefined ? (
                                        <Skeleton className="h-3.5 w-28" />
                                      ) : patient ? (
                                        <div
                                          className="font-semibold text-slate-900 dark:text-slate-100 truncate"
                                          title={patient.fullName}
                                        >
                                          {patient.fullName}
                                        </div>
                                      ) : (
                                        <div className="italic text-slate-500 dark:text-slate-400 truncate">
                                          {t("premiumManagement.orders.unknownPatient")}
                                        </div>
                                      )}
                                      <div className="flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
                                        {patient?.email ? (
                                          <span className="truncate" title={patient.email}>
                                            {patient.email}
                                          </span>
                                        ) : (
                                          <span className="font-mono">{shortId}</span>
                                        )}
                                        <button
                                          type="button"
                                          onClick={() => copyToClipboard(ord.userId)}
                                          title={ord.userId}
                                          className="shrink-0 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                                        >
                                          <Copy size={10} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <span className="inline-flex items-center rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                                  {ord.plan.code} (v{ord.plan.version})
                                </span>
                                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  {ord.plan.name}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 font-bold whitespace-nowrap text-slate-900 dark:text-slate-100">
                                {ord.amount.toLocaleString(locale)} {ord.currency}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <div className="flex flex-col items-start gap-1">
                                  {renderOrderStatusBadge(ord.status)}
                                  {ord.refund && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      {renderRefundStatusBadge(ord.refund.status)}
                                      {ord.refund.provider === "mock" && (
                                        <span className="inline-flex items-center rounded-full bg-purple-100 dark:bg-purple-950/60 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                                          {t(
                                            "premiumManagement.refunds.mockProviderBadge",
                                          )}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap">
                                <div className="flex flex-col items-start gap-1">
                                  {renderReconciliationBadge(ord.reconciliationStatus)}
                                  {ord.nextPlanStartsAt && (
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
                                      {t("premiumManagement.orders.scheduledShort")}:{" "}
                                      {formatDateTime(ord.nextPlanStartsAt)}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                                {ord.latestPayment ? (
                                  <div>
                                    <div className="font-mono font-semibold text-[11px]">
                                      #{ord.latestPayment.providerTransactionNo || "—"}
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-mono">
                                      {ord.latestPayment.providerPaidAt
                                        ? formatDateTime(ord.latestPayment.providerPaidAt)
                                        : t("premiumManagement.receipts.missingProviderDate")}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-4 py-3.5 whitespace-nowrap font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                {formatDateTime(ord.createdAt)}
                              </td>
                              <td className="px-4 py-3.5 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectedInitialOrder(ord);
                                    setInspectedOrderId(ord.id);
                                  }}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium inline-flex items-center gap-1"
                                >
                                  <Eye size={11} />
                                  <span>{t("premiumManagement.orders.viewDetail")}</span>
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <TablePagination
                    page={ordersPagination.page}
                    totalPages={ordersPagination.totalPages}
                    totalItems={ordersPagination.total}
                    pageSize={ORDERS_PAGE_SIZE}
                    shownCount={orders.length}
                    disabled={ordersLoading || isRefreshing}
                    onPageChange={setOrdersPage}
                  />
                </div>
              )}
            </>
          )}

          {/* ================= TAB 3: PLANS CATALOG ================= */}
          {activeTab === "plans" && (
            <div className="border border-gray-200 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-sm">
              <div className="bg-slate-50 dark:bg-slate-800/60 px-6 py-4 border-b border-gray-200 dark:border-slate-800 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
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
                      setEditPlanMode("create");
                      setModalSourcePlan(null);
                      setIsEditPlanOpen(true);
                    }}
                    className="px-3 py-2 bg-brand text-slate-900 rounded-lg hover:bg-brand/90 font-semibold transition-colors flex items-center gap-1.5 shadow-sm text-xs"
                  >
                    <Plus size={14} />
                    <span>{t("premiumManagement.config.newDraft")}</span>
                  </button>
                </div>
              </div>

              {/* Plan Filters */}
              <div className="px-6 py-3 border-b border-gray-100 dark:border-slate-800 flex flex-wrap items-center gap-3 text-xs">
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={planCodeFilterInput}
                    onChange={(e) => {
                      setPlanCodeFilterInput(e.target.value.toUpperCase());
                      setPlanPage(1);
                    }}
                    placeholder={t("premiumManagement.catalog.filterCodePlaceholder")}
                    className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono uppercase placeholder:normal-case placeholder:font-sans text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand w-full"
                  />
                </div>
                <select
                  value={planStatusFilter}
                  onChange={(e) => {
                    setPlanStatusFilter(
                      e.target.value as "all" | AdminPlan["status"],
                    );
                    setPlanPage(1);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-brand"
                >
                  <option value="all">
                    {t("premiumManagement.orders.filters.allStatuses")}
                  </option>
                  <option value="published">
                    {t("premiumManagement.catalog.published")}
                  </option>
                  <option value="draft">{t("premiumManagement.catalog.draft")}</option>
                  <option value="retired">
                    {t("premiumManagement.catalog.retired")}
                  </option>
                </select>
                {hasActivePlanFilters && (
                  <button
                    type="button"
                    onClick={resetPlanFilters}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  >
                    <RotateCcw size={12} />
                    <span>{t("premiumManagement.payments.table.resetFilters")}</span>
                  </button>
                )}
                {invalidPlanCode && (
                  <span className="text-[11px] text-amber-600 dark:text-amber-400">
                    {t("premiumManagement.catalog.filterCodeHint")}
                  </span>
                )}
              </div>

              {plansError ? (
                <div className="p-8 text-center space-y-3">
                  <AlertTriangle size={28} className="mx-auto text-rose-500" />
                  <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                    {plansError}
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
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[960px] text-left text-xs border-collapse">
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
                        {plansLoading ? (
                          Array.from({ length: 4 }).map((_, idx) => (
                            <tr key={`plan-skel-${idx}`}>
                              {Array.from({ length: 9 }).map((__, colIdx) => (
                                <td key={colIdx} className="px-4 py-3.5">
                                  <Skeleton className="h-4 w-20" />
                                </td>
                              ))}
                            </tr>
                          ))
                        ) : planVersions.length === 0 ? (
                          <tr>
                            <td
                              colSpan={9}
                              className="px-6 py-12 text-center text-slate-400"
                            >
                              {t("premiumManagement.empty.noPlans")}
                            </td>
                          </tr>
                        ) : (
                          planVersions.map((pv) => (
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
                                  {pv.status === "draft" && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditPlanMode("editDraft");
                                        setModalSourcePlan(pv);
                                        setIsEditPlanOpen(true);
                                      }}
                                      className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-amber-800 dark:text-amber-300 font-medium inline-flex items-center gap-1"
                                    >
                                      <Edit3 size={11} />
                                      <span>
                                        {t("premiumManagement.actions.editDraft")}
                                      </span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditPlanMode("clone");
                                      setModalSourcePlan(pv);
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
                    page={planPagination.page}
                    totalPages={planPagination.totalPages}
                    totalItems={planPagination.total}
                    pageSize={PLANS_PAGE_SIZE}
                    shownCount={planVersions.length}
                    disabled={plansLoading || isRefreshing}
                    onPageChange={setPlanPage}
                  />
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modals */}
      <EditPlanModal
        key={
          modalSourcePlan
            ? `${editPlanMode}-${modalSourcePlan.id}`
            : "create-new-draft"
        }
        isOpen={isEditPlanOpen}
        mode={editPlanMode}
        onClose={() => {
          setIsEditPlanOpen(false);
          setModalSourcePlan(null);
        }}
        initialPlan={modalSourcePlan}
        onSave={handleCreateDraft}
        onUpdateDraft={handleUpdateDraft}
      />

      <PlanDetailModal
        plan={selectedDetailPlan}
        onClose={() => setSelectedDetailPlan(null)}
        onClone={(plan) => {
          setEditPlanMode("clone");
          setModalSourcePlan(plan);
          setIsEditPlanOpen(true);
        }}
        onEditDraft={(plan) => {
          setEditPlanMode("editDraft");
          setModalSourcePlan(plan);
          setIsEditPlanOpen(true);
        }}
      />

      <TransactionDetailModal
        key={inspectedOrderId ?? "order-detail-modal"}
        isOpen={Boolean(inspectedOrderId)}
        orderId={inspectedOrderId}
        initialOrder={inspectedInitialOrder}
        initialPatient={
          inspectedInitialOrder
            ? orderUsersById[inspectedInitialOrder.userId] !== undefined
              ? orderUsersById[inspectedInitialOrder.userId]
              : getCachedBillingUser(inspectedInitialOrder.userId)
            : undefined
        }
        onClose={() => {
          setInspectedOrderId(null);
          setInspectedInitialOrder(null);
        }}
        onViewReceiptsByOrderCode={handleViewReceiptsByOrderCode}
        onOrderUpdated={() => {
          void loadOrders();
          void loadReceipts();
        }}
      />
    </div>
  );
}
