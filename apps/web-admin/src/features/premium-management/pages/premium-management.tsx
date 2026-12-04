import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@repo/ui/components/ui/badge";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import { showToast } from "@repo/ui/components/ui/toasts";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Copy,
  CreditCard,
  Eye,
  Plus,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { TablePagination } from "@/components/TablePagination";
import { EditPlanModal } from "../components/edit-plan-modal";
import { PlanDetailModal } from "../components/plan-detail-modal";
import {
  premiumManagementService,
  type CreatePlanDraftInput,
  type PlanVersionRecord,
} from "../services/premium-management.service";

const PLANS_PAGE_SIZE = 10;

export function PremiumManagement() {
  const { t } = useTranslation();
  const locale = t("common.dateLocale", "vi-VN");

  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [planVersions, setPlanVersions] = useState<PlanVersionRecord[]>([]);
  const [planPage, setPlanPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Pull-to-refresh touch tracking
  const touchStartYRef = useRef<number | null>(null);
  const [pullDistance, setPullDistance] = useState(0);

  // Plan Modals
  const [isEditPlanOpen, setIsEditPlanOpen] = useState(false);
  const [cloneSourcePlan, setCloneSourcePlan] = useState<PlanVersionRecord | null>(
    null
  );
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

  useEffect(() => {
    const planTimer = window.setTimeout(() => {
      void loadPlans();
    }, 0);
    return () => {
      window.clearTimeout(planTimer);
    };
  }, [loadPlans]);

  const handleRefreshAll = useCallback(async () => {
    if (isRefreshing || loading) return;
    setIsRefreshing(true);
    try {
      const ok = await loadPlans();
      if (ok) {
        showToast.success(t("premiumManagement.toasts.plansRefreshed"));
      }
    } finally {
      setIsRefreshing(false);
      setPullDistance(0);
    }
  }, [isRefreshing, loading, loadPlans, t]);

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
        err instanceof Error ? err.message : t("premiumManagement.errors.deployFailed")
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
        })
      );
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error ? err.message : t("premiumManagement.errors.publishFailed")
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
        })
      );
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error ? err.message : t("premiumManagement.errors.retireFailed")
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateDraft = async (input: CreatePlanDraftInput) => {
    try {
      await premiumManagementService.createDraft(input);
      showToast.success(
        t("premiumManagement.toasts.draftCreated", { code: input.code })
      );
      setIsEditPlanOpen(false);
      setCloneSourcePlan(null);
      await loadPlans();
    } catch (err) {
      showToast.error(
        err instanceof Error
          ? err.message
          : t("premiumManagement.errors.createDraftFailed")
      );
    }
  };

  const publishedPlans = planVersions.filter((p) => p.status === "published");
  const draftPlans = planVersions.filter((p) => p.status === "draft");
  const retiredPlans = planVersions.filter((p) => p.status === "retired");

  const planTotalPages = Math.max(1, Math.ceil(planVersions.length / PLANS_PAGE_SIZE));
  const safePlanPage = Math.min(planPage, planTotalPages);
  const paginatedPlans = planVersions.slice(
    (safePlanPage - 1) * PLANS_PAGE_SIZE,
    safePlanPage * PLANS_PAGE_SIZE
  );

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
            {t("premiumManagement.subtitle")}
          </p>
        </div>
        <button
          type="button"
          disabled={loading || isRefreshing || Boolean(busyId)}
          onClick={() => void handleRefreshAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          <RefreshCw
            size={14}
            className={loading || isRefreshing ? "animate-spin" : ""}
          />
          <span>{t("common.refresh")}</span>
        </button>
      </div>

      {/* KPI Summary Cards */}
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

      {/* Plan Catalog Container */}
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-sm border border-gray-100 dark:border-slate-800 overflow-hidden">
        <div className="p-6 space-y-6">
          {loading ? (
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
                        <td colSpan={9} className="px-6 py-12 text-center text-slate-400">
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
                              <Badge variant="secondary" className="text-[10px] whitespace-nowrap">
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
                                <span>{t("premiumManagement.actions.viewDetails")}</span>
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
                                  <span>{t("premiumManagement.actions.publish")}</span>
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
        key={cloneSourcePlan ? `${cloneSourcePlan.code}-${cloneSourcePlan.version}` : "new-draft"}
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
    </div>
  );
}
