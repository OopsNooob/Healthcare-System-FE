import { extractApiErrorContext } from "@healthcare/api-client";
import {
  extractApiErrorMessage,
  generateIdempotencyKey,
  normalizePaginatedList,
  webAdminApi,
  type FeTypes,
} from "@/lib/api";

export type CampaignSelectableUser = {
  id: string;
  fullName: string;
  email: string;
  role: "patient" | "doctor";
  accountStatus: string;
};

export type ParsedCampaignError =
  | { kind: "feature_disabled"; message: string }
  | { kind: "forbidden"; message: string }
  | { kind: "revision_conflict"; message: string }
  | { kind: "status_conflict"; message: string }
  | { kind: "generic"; message: string; code?: string };

export function parseCampaignError(err: unknown): ParsedCampaignError {
  const ctx = extractApiErrorContext(err);
  const message = extractApiErrorMessage(err);
  const code = ctx.code;

  if (code === "NOTIFICATION_CAMPAIGNS_DISABLED" || ctx.status === 503) {
    return { kind: "feature_disabled", message };
  }
  if (ctx.status === 403) {
    return { kind: "forbidden", message };
  }
  if (code === "CAMPAIGN_REVISION_CONFLICT") {
    return { kind: "revision_conflict", message };
  }
  if (code === "CAMPAIGN_STATUS_CONFLICT") {
    return { kind: "status_conflict", message };
  }
  return { kind: "generic", message, code };
}

function unwrapCampaign(
  response: FeTypes.NotificationCampaignResponse | FeTypes.NotificationCampaign,
): FeTypes.NotificationCampaign {
  if (
    response &&
    typeof response === "object" &&
    "data" in response &&
    response.data
  ) {
    return response.data;
  }
  return response as FeTypes.NotificationCampaign;
}

export const notificationCampaignsService = {
  async listCampaigns(params?: {
    status?: FeTypes.CampaignStatus;
    page?: number;
    limit?: number;
  }): Promise<{
    items: FeTypes.NotificationCampaign[];
    page: number;
    limit: number;
    hasNextPage: boolean;
  }> {
    const page = params?.page ?? 1;
    const limit = params?.limit ?? 10;
    const res = await webAdminApi.adminNotificationCampaignsList({
      query: {
        page,
        limit,
        ...(params?.status ? { status: params.status } : {}),
      },
    });
    const items = Array.isArray(res?.data) ? res.data : [];
    const hasNextPage =
      typeof res?.pagination?.hasNextPage === "boolean"
        ? res.pagination.hasNextPage
        : items.length >= limit;
    return {
      items,
      page: res?.pagination?.page ?? page,
      limit: res?.pagination?.limit ?? limit,
      hasNextPage,
    };
  },

  async getCampaign(id: string): Promise<FeTypes.NotificationCampaign> {
    const res = await webAdminApi.adminNotificationCampaignsGet({
      params: { id },
    });
    return unwrapCampaign(res);
  },

  async createDraft(
    body: FeTypes.CreateNotificationCampaignRequest["body"],
    idempotencyKey = generateIdempotencyKey("campaign-create"),
  ): Promise<FeTypes.NotificationCampaign> {
    const res = await webAdminApi.adminNotificationCampaignsCreate({
      headers: { "Idempotency-Key": idempotencyKey },
      body,
    });
    return unwrapCampaign(res);
  },

  async updateDraft(
    id: string,
    body: FeTypes.UpdateNotificationCampaignRequest["body"],
    idempotencyKey = generateIdempotencyKey("campaign-update"),
  ): Promise<FeTypes.NotificationCampaign> {
    const res = await webAdminApi.adminNotificationCampaignsUpdate({
      params: { id },
      headers: { "Idempotency-Key": idempotencyKey },
      body,
    });
    return unwrapCampaign(res);
  },

  async scheduleCampaign(
    id: string,
    body: FeTypes.ScheduleNotificationCampaignRequest["body"],
    idempotencyKey = generateIdempotencyKey("campaign-schedule"),
  ): Promise<FeTypes.NotificationCampaign> {
    const res = await webAdminApi.adminNotificationCampaignsSchedule({
      params: { id },
      headers: { "Idempotency-Key": idempotencyKey },
      body,
    });
    return unwrapCampaign(res);
  },

  async cancelCampaign(
    id: string,
    expectedRevision: number,
    idempotencyKey = generateIdempotencyKey("campaign-cancel"),
  ): Promise<FeTypes.NotificationCampaign> {
    const res = await webAdminApi.adminNotificationCampaignsCancel({
      params: { id },
      headers: { "Idempotency-Key": idempotencyKey },
      body: { expectedRevision },
    });
    return unwrapCampaign(res);
  },

  async listCandidateUsers(): Promise<CampaignSelectableUser[]> {
    const collected = new Map<string, CampaignSelectableUser>();
    let page = 1;
    let totalPages = 1;

    do {
      const response = await webAdminApi.usersFindAllPaged({
        query: { page, limit: 100 },
      });
      const normalized = normalizePaginatedList<Record<string, unknown>>(
        response,
        page,
        100,
      );
      for (const raw of normalized.items) {
        const id = String(raw._id ?? raw.id ?? "").trim();
        const role = String(raw.role ?? "").toLowerCase();
        const accountStatus = String(raw.accountStatus ?? "active").toLowerCase();
        if (!id || accountStatus !== "active") continue;
        if (role !== "patient" && role !== "doctor") continue;
        if (role === "doctor") {
          const doctorProfile = raw.doctorProfile as
            | { verificationStatus?: unknown }
            | undefined;
          const verificationStatus = String(
            doctorProfile?.verificationStatus ?? raw.verificationStatus ?? "",
          ).toLowerCase();
          if (verificationStatus !== "approved") continue;
        }
        collected.set(id, {
          id,
          fullName: String(raw.fullName ?? raw.email ?? id),
          email: String(raw.email ?? ""),
          role,
          accountStatus,
        });
      }
      totalPages = Math.max(1, normalized.totalPages);
      page += 1;
    } while (page <= totalPages && page <= 5);

    return Array.from(collected.values());
  },
};

