import {
  webAdminApi,
  type PlansCreateResponse,
  type PlansListResponse,
  type PaymentsGetEvidenceResponse,
} from "@/lib/api";

export interface PlanVersionRecord {
  id: string;
  code: string;
  version: number;
  name: string;
  description: string;
  price: number;
  currency: string;
  durationDays: number;
  aiRequestLimit: number;
  aiTokenLimit: number;
  aiQuotaPeriod: "day" | "subscription_cycle";
  consultationLimitPerCycle: number;
  activeCareProgramLimit: number;
  familyLinkLimit: number;
  benefits: Record<string, unknown>;
  refundPolicy: Record<string, unknown>;
  status: "draft" | "published" | "retired";
  publishedAt?: string;
  retiredAt?: string;
}

export interface CreatePlanDraftInput {
  code: string;
  name: string;
  description?: string;
  price: number;
  currency?: string;
  durationDays: number;
  aiRequestLimit: number;
  aiTokenLimit: number;
  aiQuotaPeriod: "day" | "subscription_cycle";
  consultationLimitPerCycle: number;
  activeCareProgramLimit: number;
  familyLinkLimit: number;
  benefits: Record<string, unknown>;
  refundPolicy: Record<string, unknown>;
}

function mapRawPlan(raw: Record<string, unknown>, idx: number): PlanVersionRecord {
  const id = String(raw._id || raw.id || `${String(raw.code || "PLAN")}-v${String(raw.version || idx)}`);
  const statusRaw = String(raw.status || "draft");
  const status: PlanVersionRecord["status"] =
    statusRaw === "published" || statusRaw === "retired" ? statusRaw : "draft";

  return {
    id,
    code: String(raw.code || "CUSTOM"),
    version: Number(raw.version ?? 1),
    name: String(raw.name || raw.code || "Subscription Plan"),
    description: typeof raw.description === "string" ? raw.description : "",
    price: Number(raw.price ?? 0),
    currency: typeof raw.currency === "string" ? raw.currency : "VND",
    durationDays: Number(raw.durationDays ?? 30),
    aiRequestLimit: Number(raw.aiRequestLimit ?? 0),
    aiTokenLimit: Number(raw.aiTokenLimit ?? 0),
    aiQuotaPeriod:
      raw.aiQuotaPeriod === "day" ? "day" : "subscription_cycle",
    consultationLimitPerCycle: Number(raw.consultationLimitPerCycle ?? 0),
    activeCareProgramLimit: Number(raw.activeCareProgramLimit ?? 0),
    familyLinkLimit: Number(raw.familyLinkLimit ?? 0),
    benefits:
      raw.benefits && typeof raw.benefits === "object"
        ? (raw.benefits as Record<string, unknown>)
        : {},
    refundPolicy:
      raw.refundPolicy && typeof raw.refundPolicy === "object"
        ? (raw.refundPolicy as Record<string, unknown>)
        : {},
    status,
    publishedAt: typeof raw.publishedAt === "string" ? raw.publishedAt : undefined,
    retiredAt: typeof raw.retiredAt === "string" ? raw.retiredAt : undefined,
  };
}

export const premiumManagementService = {
  async listPlans(): Promise<PlanVersionRecord[]> {
    const res: PlansListResponse = await webAdminApi.plansList();
    if (!Array.isArray(res)) return [];
    return res.map((item, idx) => mapRawPlan(item as unknown as Record<string, unknown>, idx));
  },

  async deployDefaults(): Promise<PlanVersionRecord[]> {
    const res = await webAdminApi.plansDeployDefaults();
    if (!Array.isArray(res)) return [];
    return res.map((item, idx) => mapRawPlan(item as unknown as Record<string, unknown>, idx));
  },

  async createDraft(input: CreatePlanDraftInput): Promise<PlanVersionRecord> {
    const created: PlansCreateResponse = await webAdminApi.plansCreate({
      body: {
        code: input.code.trim().toUpperCase(),
        name: input.name.trim(),
        description: input.description?.trim() || undefined,
        price: Math.max(0, Math.round(input.price)),
        currency: input.currency || "VND",
        durationDays: Math.max(1, Math.min(366, Math.round(input.durationDays))),
        aiRequestLimit: Math.max(0, Math.round(input.aiRequestLimit)),
        aiTokenLimit: Math.max(0, Math.round(input.aiTokenLimit)),
        aiQuotaPeriod: input.aiQuotaPeriod,
        consultationLimitPerCycle: Math.max(0, Math.round(input.consultationLimitPerCycle)),
        activeCareProgramLimit: Math.max(0, Math.min(100, Math.round(input.activeCareProgramLimit))),
        familyLinkLimit: Math.max(0, Math.min(10, Math.round(input.familyLinkLimit))),
        benefits: input.benefits,
        refundPolicy: input.refundPolicy,
      },
    });
    return mapRawPlan(created as unknown as Record<string, unknown>, 0);
  },

  async publishPlan(id: string): Promise<PlanVersionRecord> {
    const res = await webAdminApi.plansPublish({ params: { id } });
    return mapRawPlan(res as unknown as Record<string, unknown>, 0);
  },

  async retirePlan(id: string): Promise<PlanVersionRecord> {
    const res = await webAdminApi.plansRetire({ params: { id } });
    return mapRawPlan(res as unknown as Record<string, unknown>, 0);
  },

  async getPaymentEvidence(orderId: string): Promise<PaymentsGetEvidenceResponse> {
    return webAdminApi.paymentsGetEvidence({ params: { id: orderId.trim() } });
  },
};

export const USE_ADMIN_PAYMENTS_MOCK = true;

export type PaymentOrderStatus =
  | "created"
  | "pending"
  | "processing"
  | "paid"
  | "expired"
  | "cancelled"
  | "failed"
  | "refund_pending"
  | "refunded";

export type AdminPaymentFlowFilter =
  | "all"
  | "inflow"
  | "missing_grant"
  | "pending"
  | "failed";

export type CashFlowDirection = "inflow" | "outflow" | "pending" | "none";

export interface PaymentTransactionRecord {
  /** MongoDB PaymentOrder _id (24-char ObjectId) used for Admin API actions & evidence lookup. */
  id: string;
  /** Human-facing VNPAY order code (PAY...) shown in table and copied by admins. */
  orderCode: string;
  user: string;
  userEmail: string;
  planCode: string;
  planName: string;
  planVersion: string;
  amount: number;
  currency: string;
  paymentGateway: "vnpay";
  bankCode: string;
  providerTransactionNo: string;
  createdAt: string;
  paidAt?: string;
  expiresAt?: string;
  status: PaymentOrderStatus;
  subscriptionGranted: boolean;
  grantMode?: "immediate" | "queued" | null;
  grantPeriod?: string;
  outboxStatus: "delivered" | "pending" | "processing" | "failed" | "none";
}

export interface AdminPaymentOrdersQuery {
  page?: number;
  limit?: number;
  flow?: AdminPaymentFlowFilter;
  planCode?: string;
  search?: string;
}

export interface AdminPaymentOrdersSummary {
  totalCount: number;
  inflowAmount: number;
  inflowCount: number;
  pendingAmount: number;
  pendingCount: number;
  paidMissingGrantCount: number;
  failedOrCancelledCount: number;
}

export interface AdminPaymentOrdersPage {
  items: PaymentTransactionRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  summary: AdminPaymentOrdersSummary;
}

export interface AdminReconcilePaymentResponse {
  repaired: boolean;
  orderId: string;
  record: PaymentTransactionRecord;
}

const INITIAL_MOCK_PAYMENT_ORDERS: PaymentTransactionRecord[] = [
  {
    id: "6753f8a1b2c3d4e5f6071801",
    orderCode: "PAY1765100101A1B2C3",
    user: "Nguyễn Minh Khang",
    userEmail: "dodinhkhang12@gmail.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "NCB",
    providerTransactionNo: "14829104",
    createdAt: "2026-12-07T08:12:00.000Z",
    paidAt: "2026-12-07T08:13:18.000Z",
    expiresAt: "2026-12-07T08:27:00.000Z",
    status: "paid",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "failed",
  },
  {
    id: "6753f8a1b2c3d4e5f6071802",
    orderCode: "PAY1765096402D4E5F6",
    user: "Trần Thị Thu Hà",
    userEmail: "thuha.tran@example.com",
    planCode: "PLUS",
    planName: "Plus Health",
    planVersion: "v1",
    amount: 99000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "VCB",
    providerTransactionNo: "14828955",
    createdAt: "2026-12-07T07:05:00.000Z",
    paidAt: "2026-12-07T07:06:42.000Z",
    expiresAt: "2026-12-07T07:20:00.000Z",
    status: "paid",
    subscriptionGranted: true,
    grantMode: "immediate",
    grantPeriod: "2026-12-07 → 2027-01-06",
    outboxStatus: "delivered",
  },
  {
    id: "6753f8a1b2c3d4e5f6071803",
    orderCode: "PAY1765091103G7H8I9",
    user: "Lê Quốc Bảo",
    userEmail: "quocbao.le@example.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "BIDV",
    providerTransactionNo: "14828612",
    createdAt: "2026-12-07T05:40:00.000Z",
    paidAt: "2026-12-07T05:41:09.000Z",
    expiresAt: "2026-12-07T05:55:00.000Z",
    status: "paid",
    subscriptionGranted: true,
    grantMode: "queued",
    grantPeriod: "2026-12-20 → 2027-01-19",
    outboxStatus: "delivered",
  },
  {
    id: "6753f8a1b2c3d4e5f6071804",
    orderCode: "PAY1765085204J1K2L3",
    user: "Phạm Anh Tuấn",
    userEmail: "anhtuan.pham@example.com",
    planCode: "PLUS",
    planName: "Plus Health",
    planVersion: "v1",
    amount: 99000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "NCB",
    providerTransactionNo: "",
    createdAt: "2026-12-07T04:55:00.000Z",
    expiresAt: "2026-12-07T05:10:00.000Z",
    status: "pending",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "none",
  },
  {
    id: "6753f8a1b2c3d4e5f6071805",
    orderCode: "PAY1765082105M4N5O6",
    user: "Hoàng Ngọc Mai",
    userEmail: "ngocmai.hoang@example.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "",
    providerTransactionNo: "",
    createdAt: "2026-12-07T04:15:00.000Z",
    expiresAt: "2026-12-07T04:30:00.000Z",
    status: "created",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "none",
  },
  {
    id: "6753f8a1b2c3d4e5f6071806",
    orderCode: "PAY1765079006P7Q8R9",
    user: "Vũ Đức Thịnh",
    userEmail: "ducthinh.vu@example.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "ACB",
    providerTransactionNo: "14828330",
    createdAt: "2026-12-06T22:10:00.000Z",
    expiresAt: "2026-12-06T22:25:00.000Z",
    status: "processing",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "processing",
  },
  {
    id: "6753f8a1b2c3d4e5f6071807",
    orderCode: "PAY1765064007S1T2U3",
    user: "Đặng Phương Linh",
    userEmail: "phuonglinh.dang@example.com",
    planCode: "PLUS",
    planName: "Plus Health",
    planVersion: "v1",
    amount: 99000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "MB",
    providerTransactionNo: "14827911",
    createdAt: "2026-12-06T18:20:00.000Z",
    paidAt: "2026-12-06T18:21:05.000Z",
    expiresAt: "2026-12-06T18:35:00.000Z",
    status: "paid",
    subscriptionGranted: true,
    grantMode: "immediate",
    grantPeriod: "2026-12-06 → 2027-01-05",
    outboxStatus: "delivered",
  },
  {
    id: "6753f8a1b2c3d4e5f6071808",
    orderCode: "PAY1765052008V4W5X6",
    user: "Bùi Quang Huy",
    userEmail: "quanghuy.bui@example.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "TCB",
    providerTransactionNo: "14827540",
    createdAt: "2026-12-06T15:02:00.000Z",
    expiresAt: "2026-12-06T15:17:00.000Z",
    status: "failed",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "none",
  },
  {
    id: "6753f8a1b2c3d4e5f6071809",
    orderCode: "PAY1765041009Y7Z8A1",
    user: "Ngô Thanh Tâm",
    userEmail: "thanhtam.ngo@example.com",
    planCode: "PLUS",
    planName: "Plus Health",
    planVersion: "v1",
    amount: 99000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "",
    providerTransactionNo: "",
    createdAt: "2026-12-06T11:30:00.000Z",
    expiresAt: "2026-12-06T11:45:00.000Z",
    status: "expired",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "none",
  },
  {
    id: "6753f8a1b2c3d4e5f6071810",
    orderCode: "PAY1765031010B2C3D4",
    user: "Đỗ Gia Hân",
    userEmail: "giahan.do@example.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "VPB",
    providerTransactionNo: "",
    createdAt: "2026-12-06T09:10:00.000Z",
    expiresAt: "2026-12-06T09:25:00.000Z",
    status: "cancelled",
    subscriptionGranted: false,
    grantMode: null,
    outboxStatus: "none",
  },
  {
    id: "6753f8a1b2c3d4e5f6071811",
    orderCode: "PAY1765018011E5F6G7",
    user: "Trương Hoàng Việt",
    userEmail: "hoangviet.truong@example.com",
    planCode: "CARE",
    planName: "Care Pro",
    planVersion: "v2",
    amount: 199000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "ACB",
    providerTransactionNo: "14826992",
    createdAt: "2026-12-05T19:45:00.000Z",
    paidAt: "2026-12-05T19:46:11.000Z",
    expiresAt: "2026-12-05T20:00:00.000Z",
    status: "paid",
    subscriptionGranted: true,
    grantMode: "immediate",
    grantPeriod: "2026-12-05 → 2027-01-04",
    outboxStatus: "delivered",
  },
  {
    id: "6753f8a1b2c3d4e5f6071812",
    orderCode: "PAY1764998012H8I9J1",
    user: "Lý Thảo Vy",
    userEmail: "thaovy.ly@example.com",
    planCode: "PLUS",
    planName: "Plus Health",
    planVersion: "v1",
    amount: 99000,
    currency: "VND",
    paymentGateway: "vnpay",
    bankCode: "VCB",
    providerTransactionNo: "14826401",
    createdAt: "2026-12-05T14:20:00.000Z",
    paidAt: "2026-12-05T14:21:33.000Z",
    expiresAt: "2026-12-05T14:35:00.000Z",
    status: "paid",
    subscriptionGranted: true,
    grantMode: "immediate",
    grantPeriod: "2026-12-05 → 2027-01-04",
    outboxStatus: "delivered",
  },
];

let mockPaymentOrdersStore: PaymentTransactionRecord[] = INITIAL_MOCK_PAYMENT_ORDERS.map(
  (item) => ({ ...item }),
);

function computeMockSummary(records: PaymentTransactionRecord[]): AdminPaymentOrdersSummary {
  let inflowAmount = 0;
  let inflowCount = 0;
  let pendingAmount = 0;
  let pendingCount = 0;
  let paidMissingGrantCount = 0;
  let failedOrCancelledCount = 0;

  for (const item of records) {
    if (item.status === "paid") {
      inflowAmount += item.amount;
      inflowCount += 1;
      if (!item.subscriptionGranted) {
        paidMissingGrantCount += 1;
      }
    } else if (
      item.status === "created" ||
      item.status === "pending" ||
      item.status === "processing"
    ) {
      pendingAmount += item.amount;
      pendingCount += 1;
    } else {
      failedOrCancelledCount += 1;
    }
  }

  return {
    totalCount: records.length,
    inflowAmount,
    inflowCount,
    pendingAmount,
    pendingCount,
    paidMissingGrantCount,
    failedOrCancelledCount,
  };
}

function matchesFlowFilter(
  item: PaymentTransactionRecord,
  flow: AdminPaymentFlowFilter,
): boolean {
  if (flow === "all") return true;
  if (flow === "inflow") return item.status === "paid";
  if (flow === "missing_grant") {
    return item.status === "paid" && !item.subscriptionGranted;
  }
  if (flow === "pending") {
    return (
      item.status === "created" ||
      item.status === "pending" ||
      item.status === "processing"
    );
  }
  return (
    item.status === "failed" ||
    item.status === "expired" ||
    item.status === "cancelled" ||
    item.status === "refund_pending" ||
    item.status === "refunded"
  );
}

/**
 * Classifies a payment order into an admin cash-flow direction.
 */
export function getCashFlowDirection(status: PaymentOrderStatus): CashFlowDirection {
  if (status === "paid") return "inflow";
  if (status === "refunded" || status === "refund_pending") return "outflow";
  if (status === "created" || status === "pending" || status === "processing") {
    return "pending";
  }
  return "none";
}

export async function listPaymentOrders(
  query: AdminPaymentOrdersQuery = {},
): Promise<AdminPaymentOrdersPage> {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.max(1, Math.min(100, query.limit ?? 10));
  const flow = query.flow ?? "all";
  const planCode = query.planCode?.trim().toUpperCase() || "ALL";
  const needle = query.search?.trim().toLowerCase() || "";

  // Mock implementation mirrors GET /api/v1/billing/payments/admin/orders contract.
  const summary = computeMockSummary(mockPaymentOrdersStore);

  const filtered = mockPaymentOrdersStore.filter((item) => {
    if (!matchesFlowFilter(item, flow)) return false;
    if (planCode !== "ALL" && item.planCode.toUpperCase() !== planCode) {
      return false;
    }
    if (!needle) return true;
    return (
      item.orderCode.toLowerCase().includes(needle) ||
      item.id.toLowerCase().includes(needle) ||
      item.user.toLowerCase().includes(needle) ||
      item.userEmail.toLowerCase().includes(needle) ||
      item.bankCode.toLowerCase().includes(needle) ||
      item.providerTransactionNo.toLowerCase().includes(needle)
    );
  });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;

  return {
    items: filtered.slice(start, start + limit).map((item) => ({ ...item })),
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages,
    },
    summary,
  };
}

export async function reconcilePaymentOrder(
  orderId: string,
): Promise<AdminReconcilePaymentResponse> {
  const index = mockPaymentOrdersStore.findIndex((item) => item.id === orderId);
  if (index < 0) {
    throw new Error("Paid order not found");
  }
  const current = mockPaymentOrdersStore[index];
  if (current.status !== "paid" || current.subscriptionGranted) {
    throw new Error("Order is not eligible for subscription grant reconciliation");
  }

  const startDate = new Date();
  const endDate = new Date(startDate.getTime() + 30 * 86_400_000);
  const formatDay = (date: Date) => date.toISOString().slice(0, 10);

  const updated: PaymentTransactionRecord = {
    ...current,
    subscriptionGranted: true,
    grantMode: "immediate",
    grantPeriod: `${formatDay(startDate)} → ${formatDay(endDate)}`,
    outboxStatus: "delivered",
  };
  mockPaymentOrdersStore = [
    ...mockPaymentOrdersStore.slice(0, index),
    updated,
    ...mockPaymentOrdersStore.slice(index + 1),
  ];

  return {
    repaired: true,
    orderId: updated.id,
    record: { ...updated },
  };
}
