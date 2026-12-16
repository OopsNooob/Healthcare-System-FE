import {
  extractApiErrorContext,
  generateIdempotencyKey,
  normalizePaginatedList,
  webAdminApi,
  type AdminBillingOrderDetail,
  type AdminBillingOrderFilters,
  type AdminBillingOrderHeader,
  type AdminBillingOrderListItem,
  type AdminBillingOrderPage,
  type AdminPaymentCapture,
  type AdminPaymentHistoryFilters,
  type AdminPaymentHistoryItem,
  type AdminPaymentHistoryPage,
  type AdminPlan,
  type AdminPlanFilters,
  type AdminPlanPage,
  type AdminRefundDetail,
  type BillingPlanDraft,
  type BillingReconciliationStatus,
  type RefundStatus,
  type RefundSummary,
  type UpdateBillingPlanDraft,
} from "@/lib/api";

export { generateIdempotencyKey };
export type {
  AdminBillingOrderDetail,
  AdminBillingOrderFilters,
  AdminBillingOrderHeader,
  AdminBillingOrderListItem,
  AdminBillingOrderPage,
  AdminPaymentCapture,
  AdminPaymentHistoryFilters,
  AdminPaymentHistoryItem,
  AdminPaymentHistoryPage,
  AdminPlan,
  AdminPlanFilters,
  AdminPlanPage,
  AdminRefundDetail,
  BillingPlanDraft,
  BillingReconciliationStatus,
  RefundStatus,
  RefundSummary,
  UpdateBillingPlanDraft,
};

export type PlanVersionRecord = AdminPlan;
export type CreatePlanDraftInput = BillingPlanDraft;
export type PaymentOrderStatus = AdminBillingOrderHeader["status"];

export interface BillingUserSummary {
  id: string;
  fullName: string;
  email?: string;
  phoneNumber?: string;
}

const billingUserCache = new Map<string, BillingUserSummary | null>();
const billingUserInFlight = new Map<string, Promise<BillingUserSummary | null>>();

function parseBillingUserRecord(
  raw: unknown,
  fallbackId?: string,
): BillingUserSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const unwrapped =
    "data" in raw &&
    (raw as { data?: unknown }).data &&
    typeof (raw as { data?: unknown }).data === "object"
      ? ((raw as { data?: unknown }).data as Record<string, unknown>)
      : (raw as Record<string, unknown>);

  const id = String(unwrapped._id ?? unwrapped.id ?? fallbackId ?? "").trim();
  const fullName =
    typeof unwrapped.fullName === "string" ? unwrapped.fullName.trim() : "";
  const email =
    typeof unwrapped.email === "string" ? unwrapped.email.trim() : "";
  const phoneNumber =
    typeof unwrapped.phoneNumber === "string" ? unwrapped.phoneNumber.trim() : "";

  if (!id || (!fullName && !email)) return null;

  return {
    id,
    fullName: fullName || email || id,
    ...(email ? { email } : {}),
    ...(phoneNumber ? { phoneNumber } : {}),
  };
}

/** Reads the in-memory billing user lookup cache (`null` = verified 404, `undefined` = not fetched yet). */
export function getCachedBillingUser(
  userId: string,
): BillingUserSummary | null | undefined {
  const key = userId.trim();
  if (!key) return undefined;
  return billingUserCache.get(key);
}

function formatLocalTzOffset(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absMinutes = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absMinutes / 60)).padStart(2, "0");
  const minutes = String(absMinutes % 60).padStart(2, "0");
  return `${sign}${hours}:${minutes}`;
}

function toLocalStartOfDayIso(year: number, month: number, day: number): string {
  const local = new Date(year, month - 1, day, 0, 0, 0, 0);
  const yyyy = String(local.getFullYear()).padStart(4, "0");
  const mm = String(local.getMonth() + 1).padStart(2, "0");
  const dd = String(local.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T00:00:00${formatLocalTzOffset(local)}`;
}

/**
 * Converts YYYY-MM-DD local date inputs into half-open [from, to) ISO 8601 strings
 * with local timezone offset (adding 1 calendar day to `toDate`).
 */
export function buildExclusiveIsoDateRange(
  fromDate: string,
  toDate: string,
): { from?: string; to?: string } {
  const result: { from?: string; to?: string } = {};
  const fromMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromDate.trim());
  if (fromMatch) {
    result.from = toLocalStartOfDayIso(
      Number(fromMatch[1]),
      Number(fromMatch[2]),
      Number(fromMatch[3]),
    );
  }
  const toMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate.trim());
  if (toMatch) {
    result.to = toLocalStartOfDayIso(
      Number(toMatch[1]),
      Number(toMatch[2]),
      Number(toMatch[3]) + 1,
    );
  }
  return result;
}

export function getTodayLocalDateInput(): string {
  const now = new Date();
  const yyyy = String(now.getFullYear()).padStart(4, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function getDaysAgoLocalDateInput(daysAgo: number): string {
  const target = new Date();
  target.setDate(target.getDate() - daysAgo);
  const yyyy = String(target.getFullYear()).padStart(4, "0");
  const mm = String(target.getMonth() + 1).padStart(2, "0");
  const dd = String(target.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function isForbiddenBillingError(err: unknown): boolean {
  const ctx = extractApiErrorContext(err);
  return ctx.status === 403 || ctx.code === "SUPER_ADMIN_REQUIRED";
}

function normalizePlan(raw: AdminPlan, idx: number): AdminPlan {
  const rawRecord = raw as unknown as Record<string, unknown>;
  const id = String(
    raw.id || rawRecord._id || `${String(raw.code || "PLAN")}-v${String(raw.version ?? idx)}`,
  );
  const statusRaw = String(raw.status || "draft");
  const status: AdminPlan["status"] =
    statusRaw === "published" || statusRaw === "retired" ? statusRaw : "draft";

  return {
    id,
    code: String(raw.code || "CUSTOM"),
    version: Number(raw.version ?? 1),
    name: String(raw.name || raw.code || "Subscription Plan"),
    description: typeof raw.description === "string" ? raw.description : undefined,
    price: Number(raw.price ?? 0),
    currency: typeof raw.currency === "string" ? raw.currency : "VND",
    durationDays: Number(raw.durationDays ?? 30),
    aiRequestLimit: Number(raw.aiRequestLimit ?? 0),
    aiTokenLimit: Number(raw.aiTokenLimit ?? 0),
    aiQuotaPeriod: raw.aiQuotaPeriod === "day" ? "day" : "subscription_cycle",
    consultationLimitPerCycle: Number(raw.consultationLimitPerCycle ?? 0),
    activeCareProgramLimit: Number(raw.activeCareProgramLimit ?? 0),
    familyLinkLimit: Number(raw.familyLinkLimit ?? 0),
    benefits:
      raw.benefits && typeof raw.benefits === "object"
        ? (raw.benefits as Record<string, unknown>)
        : {},
    status,
    effectiveFrom:
      typeof raw.effectiveFrom === "string" ? raw.effectiveFrom : undefined,
    effectiveUntil:
      typeof raw.effectiveUntil === "string" ? raw.effectiveUntil : undefined,
  };
}

export const premiumManagementService = {
  async listPlans(query: AdminPlanFilters = {}): Promise<AdminPlanPage> {
    const res = await webAdminApi.plansList({ query });
    const rawItems = Array.isArray(res?.items) ? res.items : [];
    return {
      items: rawItems.map((item, idx) => normalizePlan(item, idx)),
      page: Number(res?.page ?? query.page ?? 1),
      limit: Number(res?.limit ?? query.limit ?? 10),
      total: Number(res?.total ?? rawItems.length),
      totalPages: Math.max(1, Number(res?.totalPages ?? 1)),
    };
  },

  async getPlan(id: string): Promise<AdminPlan> {
    const res = await webAdminApi.plansGet({ params: { id } });
    return normalizePlan(res, 0);
  },

  async deployDefaults(): Promise<AdminPlan[]> {
    const res = await webAdminApi.plansDeployDefaults();
    if (!Array.isArray(res)) return [];
    return res.map((item, idx) => normalizePlan(item, idx));
  },

  async createDraft(input: BillingPlanDraft): Promise<AdminPlan> {
    const created = await webAdminApi.plansCreate({
      body: {
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        description: input.description?.trim() || undefined,
        price: Math.max(0, Math.round(input.price)),
        currency: "VND",
        durationDays: Math.max(1, Math.min(366, Math.round(input.durationDays))),
        aiRequestLimit: Math.max(0, Math.round(input.aiRequestLimit)),
        aiTokenLimit: Math.max(0, Math.round(input.aiTokenLimit)),
        aiQuotaPeriod: input.aiQuotaPeriod,
        consultationLimitPerCycle: Math.max(0, Math.round(input.consultationLimitPerCycle)),
        activeCareProgramLimit: Math.max(0, Math.min(100, Math.round(input.activeCareProgramLimit))),
        familyLinkLimit: Math.max(0, Math.min(10, Math.round(input.familyLinkLimit))),
        benefits: input.benefits,
      },
    });
    return normalizePlan(created, 0);
  },

  async updateDraft(id: string, input: UpdateBillingPlanDraft): Promise<AdminPlan> {
    const updated = await webAdminApi.plansUpdateDraft({
      params: { id },
      body: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.description !== undefined
          ? { description: input.description.trim() || undefined }
          : {}),
        ...(input.price !== undefined
          ? { price: Math.max(0, Math.round(input.price)) }
          : {}),
        currency: "VND",
        ...(input.durationDays !== undefined
          ? { durationDays: Math.max(1, Math.min(366, Math.round(input.durationDays))) }
          : {}),
        ...(input.aiRequestLimit !== undefined
          ? { aiRequestLimit: Math.max(0, Math.round(input.aiRequestLimit)) }
          : {}),
        ...(input.aiTokenLimit !== undefined
          ? { aiTokenLimit: Math.max(0, Math.round(input.aiTokenLimit)) }
          : {}),
        ...(input.aiQuotaPeriod !== undefined ? { aiQuotaPeriod: input.aiQuotaPeriod } : {}),
        ...(input.consultationLimitPerCycle !== undefined
          ? {
              consultationLimitPerCycle: Math.max(
                0,
                Math.round(input.consultationLimitPerCycle),
              ),
            }
          : {}),
        ...(input.activeCareProgramLimit !== undefined
          ? {
              activeCareProgramLimit: Math.max(
                0,
                Math.min(100, Math.round(input.activeCareProgramLimit)),
              ),
            }
          : {}),
        ...(input.familyLinkLimit !== undefined
          ? {
              familyLinkLimit: Math.max(
                0,
                Math.min(10, Math.round(input.familyLinkLimit)),
              ),
            }
          : {}),
        ...(input.benefits !== undefined ? { benefits: input.benefits } : {}),
      },
    });
    return normalizePlan(updated, 0);
  },

  async publishPlan(id: string): Promise<AdminPlan> {
    const res = await webAdminApi.plansPublish({ params: { id } });
    return normalizePlan(res, 0);
  },

  async retirePlan(id: string): Promise<AdminPlan> {
    const res = await webAdminApi.plansRetire({ params: { id } });
    return normalizePlan(res, 0);
  },

  async listTransactions(
    query: AdminPaymentHistoryFilters = {},
  ): Promise<AdminPaymentHistoryPage> {
    const res = await webAdminApi.adminBillingTransactionsList({ query });
    const items = Array.isArray(res?.items) ? res.items : [];
    const totalAmount = Number(res?.totalAmount ?? 0);
    const incomingAmount = Number(res?.incomingAmount ?? totalAmount);
    const outgoingAmount = Number(res?.outgoingAmount ?? 0);
    const netAmount = Number(res?.netAmount ?? incomingAmount - outgoingAmount);
    return {
      items,
      page: Number(res?.page ?? query.page ?? 1),
      limit: Number(res?.limit ?? query.limit ?? 10),
      total: Number(res?.total ?? items.length),
      totalPages: Math.max(1, Number(res?.totalPages ?? 1)),
      totalAmount,
      incomingAmount,
      outgoingAmount,
      netAmount,
      currency: "VND",
    };
  },

  async listOrders(
    query: AdminBillingOrderFilters = {},
  ): Promise<AdminBillingOrderPage> {
    const res = await webAdminApi.adminBillingOrdersList({ query });
    const items = Array.isArray(res?.items) ? res.items : [];
    return {
      items,
      page: Number(res?.page ?? query.page ?? 1),
      limit: Number(res?.limit ?? query.limit ?? 10),
      total: Number(res?.total ?? items.length),
      totalPages: Math.max(1, Number(res?.totalPages ?? 1)),
    };
  },

  async getOrderDetail(id: string): Promise<AdminBillingOrderDetail> {
    return webAdminApi.adminBillingOrdersGet({ params: { id: id.trim() } });
  },

  async approveOrderRefund(
    orderId: string,
    idempotencyKey?: string,
  ): Promise<RefundSummary> {
    return webAdminApi.adminBillingOrdersApproveRefund({
      params: { id: orderId.trim() },
      headers: {
        "Idempotency-Key": idempotencyKey || generateIdempotencyKey(),
      },
    });
  },

  async rejectOrderRefund(
    orderId: string,
    reason: string,
    idempotencyKey?: string,
  ): Promise<RefundSummary> {
    return webAdminApi.adminBillingOrdersRejectRefund({
      params: { id: orderId.trim() },
      headers: {
        "Idempotency-Key": idempotencyKey || generateIdempotencyKey(),
      },
      body: { reason: reason.trim() },
    });
  },

  async resolveBillingUserById(
    userId: string,
  ): Promise<BillingUserSummary | null> {
    const id = userId.trim();
    if (!id) return null;
    if (billingUserCache.has(id)) {
      return billingUserCache.get(id) ?? null;
    }
    const existingFlight = billingUserInFlight.get(id);
    if (existingFlight) {
      return existingFlight;
    }

    const request = (async () => {
      try {
        const res = await webAdminApi.usersFindOne({ params: { id } });
        const parsed = parseBillingUserRecord(res, id);
        if (parsed) {
          billingUserCache.set(id, parsed);
          return parsed;
        }
        return null;
      } catch (err) {
        const ctx = extractApiErrorContext(err);
        if (ctx.status === 404) {
          billingUserCache.set(id, null);
        }
        return null;
      } finally {
        billingUserInFlight.delete(id);
      }
    })();

    billingUserInFlight.set(id, request);
    return request;
  },

  async resolveBillingUsersByIds(
    userIds: string[],
  ): Promise<Record<string, BillingUserSummary | null>> {
    const uniqueIds = Array.from(
      new Set(userIds.map((id) => id.trim()).filter(Boolean)),
    );
    const result: Record<string, BillingUserSummary | null> = {};
    const pendingIds: string[] = [];

    for (const id of uniqueIds) {
      if (billingUserCache.has(id)) {
        result[id] = billingUserCache.get(id) ?? null;
      } else {
        pendingIds.push(id);
      }
    }

    if (pendingIds.length > 0) {
      const targetIds = pendingIds.slice(0, 20);
      const settled = await Promise.allSettled(
        targetIds.map((id) => premiumManagementService.resolveBillingUserById(id)),
      );
      targetIds.forEach((id, idx) => {
        const outcome = settled[idx];
        result[id] = outcome?.status === "fulfilled" ? outcome.value : null;
      });
    }

    return result;
  },

  async searchBillingPatients(
    search: string,
    limit = 10,
  ): Promise<BillingUserSummary[]> {
    const safeSearch = search.trim().slice(0, 80);
    if (safeSearch.length < 2) return [];

    const res = await webAdminApi.usersFindAllPaged({
      query: {
        role: "patient",
        search: safeSearch,
        page: 1,
        limit,
      },
    });
    const normalized = normalizePaginatedList<Record<string, unknown>>(
      res,
      1,
      limit,
    );
    const users: BillingUserSummary[] = [];
    for (const raw of normalized.items) {
      const parsed = parseBillingUserRecord(raw);
      if (!parsed) continue;
      billingUserCache.set(parsed.id, parsed);
      users.push(parsed);
    }
    return users;
  },
};
