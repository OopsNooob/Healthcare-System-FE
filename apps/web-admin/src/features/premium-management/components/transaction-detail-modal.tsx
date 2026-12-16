import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@repo/ui/components/ui/badge";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { showToast } from "@repo/ui/components/ui/toasts";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  User,
  X,
  XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { extractApiErrorContext } from "@/lib/api";
import {
  generateIdempotencyKey,
  getCachedBillingUser,
  isForbiddenBillingError,
  premiumManagementService,
  type AdminBillingOrderDetail,
  type AdminBillingOrderListItem,
  type AdminRefundDetail,
  type BillingReconciliationStatus,
  type BillingUserSummary,
  type PaymentOrderStatus,
  type RefundStatus,
} from "../services/premium-management.service";

const KNOWN_REVIEW_REASONS = new Set([
  "provider_date_missing",
  "provider_date_invalid",
  "window_expired",
  "policy_missing",
  "payment_unconfirmed",
  "payment_evidence_conflict",
  "usage_unattributed",
  "usage_exists",
]);

interface TransactionDetailModalProps {
  isOpen: boolean;
  orderId: string | null;
  initialOrder?: AdminBillingOrderListItem | null;
  initialPatient?: BillingUserSummary | null;
  onClose: () => void;
  onViewReceiptsByOrderCode?: (orderCode: string) => void;
  onOrderUpdated?: () => void;
}

export function TransactionDetailModal({
  isOpen,
  orderId,
  initialOrder,
  initialPatient,
  onClose,
  onViewReceiptsByOrderCode,
  onOrderUpdated,
}: TransactionDetailModalProps) {
  const { t } = useTranslation();
  const locale = t("common.dateLocale", "vi-VN");

  const [detailOrder, setDetailOrder] = useState<
    AdminBillingOrderDetail["order"] | null
  >(null);
  const [patientInfo, setPatientInfo] = useState<
    BillingUserSummary | null | undefined
  >(() =>
    initialPatient !== undefined
      ? initialPatient
      : initialOrder?.userId
        ? getCachedBillingUser(initialOrder.userId)
        : undefined,
  );
  const [patientLoading, setPatientLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isForbidden, setIsForbidden] = useState(false);
  const [refundSubmitting, setRefundSubmitting] = useState<
    "approve" | "reject" | null
  >(null);
  const [isRejectFormOpen, setIsRejectFormOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const approveKeyRef = useRef<{ targetKey: string; key: string } | null>(null);
  const rejectKeyRef = useRef<{ targetKey: string; key: string } | null>(null);

  const fetchOrderDetail = useCallback(
    async (targetId: string) => {
      setIsLoading(true);
      setErrorMessage(null);
      setIsForbidden(false);
      try {
        const res = await premiumManagementService.getOrderDetail(targetId);
        if (res?.order) {
          setDetailOrder(res.order);
        }
      } catch (err) {
        if (isForbiddenBillingError(err)) {
          setIsForbidden(true);
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : t("premiumManagement.orders.loadDetailFailed"),
        );
      } finally {
        setIsLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (!isOpen || !orderId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        setDetailOrder(null);
        setErrorMessage(null);
        setIsForbidden(false);
        setIsRejectFormOpen(false);
        setRejectReason("");
        approveKeyRef.current = null;
        rejectKeyRef.current = null;
        void fetchOrderDetail(orderId);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, orderId, fetchOrderDetail]);

  const order = detailOrder ?? initialOrder ?? null;
  const activeOrderUserId = order?.userId;
  const refundDetail: AdminRefundDetail | undefined = detailOrder?.refund;
  const refundSummary =
    refundDetail ??
    (initialOrder && order && initialOrder.id === order.id
      ? initialOrder.refund
      : undefined);

  useEffect(() => {
    if (!isOpen || !activeOrderUserId) return;

    if (
      initialPatient !== undefined &&
      (!initialPatient || initialPatient.id === activeOrderUserId)
    ) {
      let cancelled = false;
      const timer = window.setTimeout(() => {
        if (!cancelled) {
          setPatientInfo(initialPatient);
          setPatientLoading(false);
        }
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    const cached = getCachedBillingUser(activeOrderUserId);
    if (cached !== undefined) {
      let cancelled = false;
      const timer = window.setTimeout(() => {
        if (!cancelled) {
          setPatientInfo(cached);
          setPatientLoading(false);
        }
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setPatientLoading(true);
      void premiumManagementService
        .resolveBillingUserById(activeOrderUserId)
        .then((resolved) => {
          if (!cancelled) {
            setPatientInfo(resolved);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setPatientLoading(false);
          }
        });
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, activeOrderUserId, initialPatient]);

  if (!isOpen || !orderId) return null;

  const resolvedPatient =
    patientInfo !== undefined
      ? patientInfo
      : activeOrderUserId
        ? getCachedBillingUser(activeOrderUserId)
        : undefined;
  const latestPayment =
    initialOrder && order && initialOrder.id === order.id
      ? initialOrder.latestPayment
      : initialOrder?.latestPayment;

  const formatDateTime = (iso?: string | null) => {
    if (!iso) return "—";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString(locale);
  };

  const handleCopy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast.success(t("premiumManagement.payments.toasts.copied"));
    } catch {
      showToast.info(value);
    }
  };

  const handleApproveRefund = async (
    targetOrderId: string,
    refund: AdminRefundDetail,
  ) => {
    if (refundSubmitting) return;
    const targetKey = `${refund.id}:${refund.attempt ?? 0}:${refund.status}`;
    if (!approveKeyRef.current || approveKeyRef.current.targetKey !== targetKey) {
      approveKeyRef.current = {
        targetKey,
        key: generateIdempotencyKey(),
      };
    }
    const idempotencyKey = approveKeyRef.current.key;
    setRefundSubmitting("approve");
    try {
      await premiumManagementService.approveOrderRefund(
        targetOrderId,
        idempotencyKey,
      );
      approveKeyRef.current = null;
      showToast.success(t("premiumManagement.refunds.approveSuccess"));
      await fetchOrderDetail(targetOrderId);
      onOrderUpdated?.();
    } catch (err) {
      const ctx = extractApiErrorContext(err);
      if (ctx.status === 409 || ctx.status === 403 || ctx.status === 404) {
        approveKeyRef.current = null;
      }
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.refunds.actionFailed"),
      );
      if (ctx.status === 409) {
        await fetchOrderDetail(targetOrderId);
        onOrderUpdated?.();
      }
    } finally {
      setRefundSubmitting(null);
    }
  };

  const handleRejectRefund = async (
    targetOrderId: string,
    refund: AdminRefundDetail,
  ) => {
    if (refundSubmitting) return;
    const trimmed = rejectReason.trim();
    if (!trimmed || trimmed.length > 500) {
      showToast.error(t("premiumManagement.refunds.rejectReasonRequired"));
      return;
    }
    const targetKey = `${refund.id}:${trimmed}`;
    if (!rejectKeyRef.current || rejectKeyRef.current.targetKey !== targetKey) {
      rejectKeyRef.current = {
        targetKey,
        key: generateIdempotencyKey(),
      };
    }
    const idempotencyKey = rejectKeyRef.current.key;
    setRefundSubmitting("reject");
    try {
      await premiumManagementService.rejectOrderRefund(
        targetOrderId,
        trimmed,
        idempotencyKey,
      );
      rejectKeyRef.current = null;
      setIsRejectFormOpen(false);
      setRejectReason("");
      showToast.success(t("premiumManagement.refunds.rejectSuccess"));
      await fetchOrderDetail(targetOrderId);
      onOrderUpdated?.();
    } catch (err) {
      const ctx = extractApiErrorContext(err);
      if (ctx.status === 409 || ctx.status === 403 || ctx.status === 404) {
        rejectKeyRef.current = null;
      }
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.refunds.actionFailed"),
      );
      if (ctx.status === 409) {
        setIsRejectFormOpen(false);
        await fetchOrderDetail(targetOrderId);
        onOrderUpdated?.();
      }
    } finally {
      setRefundSubmitting(null);
    }
  };

  const renderRefundStatusBadge = (status: RefundStatus) => {
    switch (status) {
      case "requested":
        return (
          <Badge className="bg-amber-500 text-white gap-1 whitespace-nowrap">
            <Clock size={12} />
            {t("premiumManagement.refunds.status.requested")}
          </Badge>
        );
      case "approved":
      case "processing":
        return (
          <Badge className="bg-sky-600 text-white gap-1 whitespace-nowrap">
            <Clock size={12} />
            {t(`premiumManagement.refunds.status.${status}`)}
          </Badge>
        );
      case "succeeded":
        return (
          <Badge className="bg-emerald-600 text-white gap-1 whitespace-nowrap">
            <CheckCircle2 size={12} />
            {t("premiumManagement.refunds.status.succeeded")}
          </Badge>
        );
      case "failed":
        return (
          <Badge variant="destructive" className="gap-1 whitespace-nowrap">
            <XCircle size={12} />
            {t("premiumManagement.refunds.status.failed")}
          </Badge>
        );
      case "rejected":
        return (
          <Badge variant="secondary" className="gap-1 whitespace-nowrap">
            <XCircle size={12} />
            {t("premiumManagement.refunds.status.rejected")}
          </Badge>
        );
      case "manual_review":
        return (
          <Badge className="bg-purple-600 text-white gap-1 whitespace-nowrap">
            <AlertTriangle size={12} />
            {t("premiumManagement.refunds.status.manual_review")}
          </Badge>
        );
    }
  };

  const renderOrderStatusBadge = (status: PaymentOrderStatus) => {
    switch (status) {
      case "paid":
        return (
          <Badge className="bg-emerald-600 text-white gap-1 whitespace-nowrap">
            <CheckCircle2 size={12} />
            {t("premiumManagement.payments.status.paid")}
          </Badge>
        );
      case "created":
        return (
          <Badge
            variant="outline"
            className="gap-1 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Clock size={12} />
            {t("premiumManagement.payments.status.created")}
          </Badge>
        );
      case "pending":
      case "processing":
        return (
          <Badge className="bg-sky-600 text-white gap-1 whitespace-nowrap">
            <Clock size={12} />
            {t(`premiumManagement.payments.status.${status}`)}
          </Badge>
        );
      case "refund_pending":
        return (
          <Badge className="bg-amber-500 text-white gap-1 whitespace-nowrap">
            <Clock size={12} />
            {t("premiumManagement.payments.status.refund_pending")}
          </Badge>
        );
      case "refunded":
        return (
          <Badge className="bg-purple-600 text-white gap-1 whitespace-nowrap">
            <RotateCcw size={12} />
            {t("premiumManagement.payments.status.refunded")}
          </Badge>
        );
      case "expired":
      case "cancelled":
        return (
          <Badge variant="secondary" className="gap-1 whitespace-nowrap">
            <XCircle size={12} />
            {t(`premiumManagement.payments.status.${status}`)}
          </Badge>
        );
      default:
        return (
          <Badge variant="destructive" className="gap-1 whitespace-nowrap">
            <XCircle size={12} />
            {t("premiumManagement.payments.status.failed")}
          </Badge>
        );
    }
  };

  const renderReconciliationPanel = (status: BillingReconciliationStatus) => {
    const config: Record<
      BillingReconciliationStatus,
      {
        wrapper: string;
        badgeClass: string;
        icon: typeof CheckCircle2;
        title: string;
        guidance: string;
      }
    > = {
      verified: {
        wrapper:
          "border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-900 dark:text-emerald-200",
        badgeClass: "bg-emerald-600 text-white",
        icon: CheckCircle2,
        title: t("premiumManagement.reconciliation.verified"),
        guidance: t("premiumManagement.reconciliation.guidanceVerified"),
      },
      unconfirmed: {
        wrapper:
          "border-sky-200 dark:border-sky-900/50 bg-sky-50/70 dark:bg-sky-950/25 text-sky-900 dark:text-sky-200",
        badgeClass: "bg-sky-600 text-white",
        icon: Clock,
        title: t("premiumManagement.reconciliation.unconfirmed"),
        guidance: t("premiumManagement.reconciliation.guidanceUnconfirmed"),
      },
      grant_missing: {
        wrapper:
          "border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/25 text-amber-900 dark:text-amber-200",
        badgeClass: "bg-amber-500 text-white",
        icon: AlertTriangle,
        title: t("premiumManagement.reconciliation.grant_missing"),
        guidance: t("premiumManagement.reconciliation.guidanceGrantMissing"),
      },
      review_required: {
        wrapper:
          "border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/25 text-rose-900 dark:text-rose-200",
        badgeClass: "bg-rose-600 text-white",
        icon: ShieldCheck,
        title: t("premiumManagement.reconciliation.review_required"),
        guidance: t("premiumManagement.reconciliation.guidanceReviewRequired"),
      },
    };

    const current = config[status];
    const Icon = current.icon;

    return (
      <div className={`rounded-2xl border p-4 space-y-2 text-xs ${current.wrapper}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold">
            <Icon size={15} />
            <span>{t("premiumManagement.orders.reconciliationLabel")}</span>
          </div>
          <Badge className={`${current.badgeClass} text-[11px]`}>{current.title}</Badge>
        </div>
        <p className="leading-relaxed opacity-90">{current.guidance}</p>
        {status === "verified" && order?.nextPlanStartsAt && (
          <div className="pt-1 flex items-center gap-1.5 font-semibold">
            <Calendar size={13} />
            <span>
              {t("premiumManagement.orders.nextPlanStartsAt")}:{" "}
              <span className="font-mono">{formatDateTime(order.nextPlanStartsAt)}</span>
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-2xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl overflow-y-auto max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Receipt className="text-brand" size={20} />
              <span>{t("premiumManagement.orders.modalTitle")}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {t("premiumManagement.orders.modalSubtitle")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => void fetchOrderDetail(orderId)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
              <span>{t("common.refresh")}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="space-y-5 py-5 text-sm">
          {isLoading && !order ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-2xl" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Skeleton className="h-20 w-full rounded-xl" />
                <Skeleton className="h-20 w-full rounded-xl" />
              </div>
              <Skeleton className="h-20 w-full rounded-2xl" />
            </div>
          ) : errorMessage && !order ? (
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-6 text-center space-y-3">
              <AlertTriangle size={26} className="mx-auto text-rose-500" />
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                {isForbidden
                  ? t("premiumManagement.forbidden.desc")
                  : errorMessage}
              </p>
              {!isForbidden && (
                <button
                  type="button"
                  onClick={() => void fetchOrderDetail(orderId)}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
                >
                  {t("common.retry")}
                </button>
              )}
            </div>
          ) : order ? (
            <>
              {errorMessage && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                  {errorMessage}
                </div>
              )}

              {/* Amount & Status Hero */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {t("premiumManagement.payments.table.amount")}
                  </p>
                  <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
                    {order.amount.toLocaleString(locale)} {order.currency}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {order.plan.code} • {order.plan.name} (v{order.plan.version})
                  </p>
                </div>
                <div className="flex flex-col sm:items-end gap-2">
                  {renderOrderStatusBadge(order.status)}
                  <button
                    type="button"
                    onClick={() => void handleCopy(order.orderCode)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-mono font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                  >
                    <span>{order.orderCode}</span>
                    <Copy size={12} className="text-slate-400" />
                  </button>
                </div>
              </div>

              {/* Reconciliation Guidance */}
              {renderReconciliationPanel(order.reconciliationStatus)}

              {/* Historical refund status note */}
              {(order.status === "refund_pending" || order.status === "refunded") &&
                !refundSummary && (
                <div className="rounded-xl border border-purple-200 dark:border-purple-900/40 bg-purple-50/60 dark:bg-purple-950/20 px-3.5 py-2.5 text-xs text-purple-800 dark:text-purple-200">
                  {t("premiumManagement.orders.historicalRefundReadOnly")}
                </div>
              )}

              {/* PAY-01 Mock Refund Inspection & Decision Panel */}
              {refundSummary && (
                <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <RotateCcw
                        size={15}
                        className="text-indigo-600 dark:text-indigo-400"
                      />
                      <span className="font-bold text-slate-900 dark:text-slate-100">
                        {t("premiumManagement.refunds.sectionTitle")}
                      </span>
                      {refundSummary.provider === "mock" && (
                        <span className="inline-flex items-center rounded-full bg-purple-100 dark:bg-purple-950/60 px-2.5 py-0.5 text-[10px] font-bold text-purple-700 dark:text-purple-300">
                          {t("premiumManagement.refunds.mockProviderBadge")}
                        </span>
                      )}
                    </div>
                    {renderRefundStatusBadge(refundSummary.status)}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-slate-700 dark:text-slate-300">
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">
                        {t("premiumManagement.refunds.amountLabel")}:{" "}
                      </span>
                      <span className="font-bold text-rose-600 dark:text-rose-400">
                        -{refundSummary.amount.toLocaleString(locale)}{" "}
                        {refundSummary.currency}
                      </span>
                    </div>
                    {refundDetail?.grantState && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t("premiumManagement.refunds.grantStateLabel")}:{" "}
                        </span>
                        <span className="font-semibold">
                          {t(
                            `premiumManagement.refunds.grantState.${refundDetail.grantState}`,
                          )}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500 dark:text-slate-400">
                        {t("premiumManagement.refunds.requestedAt")}:{" "}
                      </span>
                      <span className="font-mono">
                        {formatDateTime(refundSummary.requestedAt)}
                      </span>
                    </div>
                    {refundDetail?.decidedAt && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t("premiumManagement.refunds.decidedAt")}:{" "}
                        </span>
                        <span className="font-mono">
                          {formatDateTime(refundDetail.decidedAt)}
                        </span>
                      </div>
                    )}
                    {refundSummary.completedAt && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t("premiumManagement.refunds.completedAt")}:{" "}
                        </span>
                        <span className="font-mono">
                          {formatDateTime(refundSummary.completedAt)}
                        </span>
                      </div>
                    )}
                    {typeof refundDetail?.attempt === "number" && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t("premiumManagement.refunds.attempt")}:{" "}
                        </span>
                        <span className="font-mono font-semibold">
                          #{refundDetail.attempt}
                        </span>
                      </div>
                    )}
                    {refundDetail?.policyVersion && (
                      <div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {t("premiumManagement.refunds.policyVersion")}:{" "}
                        </span>
                        <span className="font-mono">
                          {refundDetail.policyVersion}
                        </span>
                      </div>
                    )}
                  </div>

                  {refundDetail?.reason && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 space-y-1">
                      <p className="font-semibold text-slate-500 dark:text-slate-400">
                        {t("premiumManagement.refunds.patientReason")}
                      </p>
                      <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                        {refundDetail.reason}
                      </p>
                    </div>
                  )}

                  {refundSummary.rejectionReason && (
                    <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-900 p-3 space-y-1">
                      <p className="font-semibold text-slate-600 dark:text-slate-300">
                        {t("premiumManagement.refunds.rejectionReason")}
                      </p>
                      <p className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                        {refundSummary.rejectionReason}
                      </p>
                    </div>
                  )}

                  {refundSummary.failureReason && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-1">
                      <p className="font-semibold text-rose-700 dark:text-rose-300">
                        {t("premiumManagement.refunds.failureReason")}
                      </p>
                      <p className="text-rose-800 dark:text-rose-200 font-mono">
                        {refundSummary.failureReason}
                      </p>
                    </div>
                  )}

                  {(refundSummary.status === "approved" ||
                    refundSummary.status === "processing") && (
                    <div className="rounded-xl border border-sky-200 dark:border-sky-900/50 bg-sky-50/70 dark:bg-sky-950/30 px-3 py-2 text-sky-800 dark:text-sky-200">
                      {t("premiumManagement.refunds.processingHint")}
                    </div>
                  )}

                  {refundDetail?.originalPayment && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 space-y-1.5">
                      <p className="font-semibold text-slate-700 dark:text-slate-200">
                        {t("premiumManagement.refunds.originalPaymentTitle")}
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-600 dark:text-slate-300">
                        <div>
                          <span className="text-slate-400">
                            {t("premiumManagement.receipts.providerTxNo")}:{" "}
                          </span>
                          <span className="font-mono font-semibold">
                            {refundDetail.originalPayment.providerTransactionNo ||
                              "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">
                            {t("premiumManagement.receipts.amount")}:{" "}
                          </span>
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {refundDetail.originalPayment.amount.toLocaleString(
                              locale,
                            )}{" "}
                            VND
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">
                            {t("premiumManagement.receipts.providerPaidAt")}:{" "}
                          </span>
                          <span className="font-mono">
                            {refundDetail.originalPayment.providerPaidAt
                              ? formatDateTime(
                                  refundDetail.originalPayment.providerPaidAt,
                                )
                              : t(
                                  "premiumManagement.receipts.missingProviderDate",
                                )}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}

                  {refundDetail && refundDetail.reviewReasons.length > 0 && (
                    <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-1.5">
                      <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <AlertTriangle size={13} />
                        <span>
                          {t("premiumManagement.refunds.reviewReasonsTitle")}
                        </span>
                      </p>
                      <ul className="list-disc pl-4 space-y-1 text-amber-900 dark:text-amber-200">
                        {refundDetail.reviewReasons.map((code) => (
                          <li key={code}>
                            {KNOWN_REVIEW_REASONS.has(code)
                              ? t(
                                  `premiumManagement.refunds.reviewReasons.${code}`,
                                )
                              : code}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {refundDetail && refundDetail.allowedActions.length > 0 && (
                    <div className="pt-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {refundDetail.allowedActions.includes("approve") && (
                          <button
                            type="button"
                            disabled={Boolean(refundSubmitting) || isLoading}
                            onClick={() =>
                              void handleApproveRefund(order.id, refundDetail)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
                          >
                            {refundSubmitting === "approve" ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                            <span>
                              {refundDetail.status === "failed"
                                ? t("premiumManagement.refunds.reapproveBtn")
                                : t("premiumManagement.refunds.approveBtn")}
                            </span>
                          </button>
                        )}
                        {refundDetail.allowedActions.includes("reject") &&
                          !isRejectFormOpen && (
                            <button
                              type="button"
                              disabled={Boolean(refundSubmitting) || isLoading}
                              onClick={() => setIsRejectFormOpen(true)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300 transition-colors"
                            >
                              <XCircle size={13} />
                              <span>
                                {t("premiumManagement.refunds.rejectBtn")}
                              </span>
                            </button>
                          )}
                      </div>

                      {refundDetail.allowedActions.includes("reject") &&
                        isRejectFormOpen && (
                          <div className="rounded-xl border border-rose-200 dark:border-rose-900/50 bg-white dark:bg-slate-900 p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <label className="font-semibold text-slate-700 dark:text-slate-200">
                                {t(
                                  "premiumManagement.refunds.rejectReasonLabel",
                                )}
                              </label>
                              <span className="font-mono text-[10px] text-slate-400">
                                {rejectReason.trim().length}/500
                              </span>
                            </div>
                            <textarea
                              rows={3}
                              maxLength={500}
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder={t(
                                "premiumManagement.refunds.rejectReasonPlaceholder",
                              )}
                              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500"
                            />
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={Boolean(refundSubmitting)}
                                onClick={() => {
                                  setIsRejectFormOpen(false);
                                  setRejectReason("");
                                }}
                                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                {t(
                                  "premiumManagement.refunds.cancelRejectBtn",
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={
                                  Boolean(refundSubmitting) ||
                                  !rejectReason.trim()
                                }
                                onClick={() =>
                                  void handleRejectRefund(
                                    order.id,
                                    refundDetail,
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors"
                              >
                                {refundSubmitting === "reject" ? (
                                  <Loader2 size={13} className="animate-spin" />
                                ) : (
                                  <XCircle size={13} />
                                )}
                                <span>
                                  {t(
                                    "premiumManagement.refunds.confirmRejectBtn",
                                  )}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 space-y-1.5">
                  <p className="text-slate-400 dark:text-slate-500 font-medium flex items-center gap-1.5">
                    <User size={12} />
                    <span>{t("premiumManagement.orders.patientLabel")}</span>
                  </p>
                  {patientLoading && resolvedPatient === undefined ? (
                    <Skeleton className="h-5 w-40" />
                  ) : resolvedPatient ? (
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {resolvedPatient.fullName}
                      </p>
                      {resolvedPatient.email && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {resolvedPatient.email}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs italic font-medium text-slate-500 dark:text-slate-400">
                      {t("premiumManagement.orders.unknownPatient")}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopy(order.userId)}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 hover:text-brand max-w-full"
                  >
                    <span className="truncate">ID: {order.userId}</span>
                    <Copy size={11} className="shrink-0 text-slate-400" />
                  </button>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono flex items-center gap-1 truncate">
                    <span>Order ID: {order.id}</span>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-3 space-y-1">
                  <p className="text-slate-400 dark:text-slate-500 font-medium">
                    {t("premiumManagement.orders.timelineSection")}
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    {t("premiumManagement.orders.createdAt")}:{" "}
                    <span className="font-mono">{formatDateTime(order.createdAt)}</span>
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    {t("premiumManagement.orders.expiresAt")}:{" "}
                    <span className="font-mono">{formatDateTime(order.expiresAt)}</span>
                  </p>
                  {order.paidAt && (
                    <p className="text-emerald-600 dark:text-emerald-400 font-medium">
                      {t("premiumManagement.payments.modal.paidAt")}:{" "}
                      <span className="font-mono">{formatDateTime(order.paidAt)}</span>
                    </p>
                  )}
                  {order.cancelledAt && (
                    <p className="text-rose-600 dark:text-rose-400 font-medium">
                      {t("premiumManagement.orders.cancelledAt")}:{" "}
                      <span className="font-mono">{formatDateTime(order.cancelledAt)}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Latest Successful Capture Summary (when opened from Orders list with capture) */}
              {latestPayment && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 text-xs space-y-1.5">
                  <p className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <CreditCard size={13} className="text-brand" />
                    <span>{t("premiumManagement.orders.latestCaptureSection")}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-slate-600 dark:text-slate-300">
                    <div>
                      <span className="text-slate-400">
                        {t("premiumManagement.receipts.providerTxNo")}:{" "}
                      </span>
                      <span className="font-mono font-semibold">
                        {latestPayment.providerTransactionNo || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">
                        {t("premiumManagement.receipts.amount")}:{" "}
                      </span>
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {latestPayment.amount.toLocaleString(locale)} VND
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">
                        {t("premiumManagement.receipts.providerPaidAt")}:{" "}
                      </span>
                      <span className="font-mono">
                        {latestPayment.providerPaidAt
                          ? formatDateTime(latestPayment.providerPaidAt)
                          : t("premiumManagement.receipts.missingProviderDate")}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
          {order?.orderCode && onViewReceiptsByOrderCode && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onViewReceiptsByOrderCode(order.orderCode);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-4 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
            >
              <ExternalLink size={13} />
              <span>{t("premiumManagement.orders.viewReceiptsBtn")}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs transition-colors"
          >
            {t("premiumManagement.payments.modal.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
