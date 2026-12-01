import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Search, X } from "lucide-react";
import { showToast } from "@repo/ui/components/ui/toasts";
import { generateIdempotencyKey, type FeTypes } from "@/lib/api";
import {
  notificationCampaignsService,
  parseCampaignError,
  type CampaignSelectableUser,
} from "../services/notification-campaigns.service";

type CampaignFormModalProps = {
  isOpen: boolean;
  editingCampaign: FeTypes.NotificationCampaign | null;
  onClose: () => void;
  onSaved: (campaign: FeTypes.NotificationCampaign) => void;
};

const OBJECT_ID_RE = /^[a-f\d]{24}$/i;
const MAX_INDIVIDUAL_USERS = 500;

export function CampaignFormModal(props: CampaignFormModalProps) {
  if (!props.isOpen) return null;
  return (
    <CampaignFormModalBody
      key={props.editingCampaign ? `${props.editingCampaign.id}-${props.editingCampaign.revision}` : "create"}
      {...props}
    />
  );
}

function CampaignFormModalBody({
  isOpen,
  editingCampaign,
  onClose,
  onSaved,
}: CampaignFormModalProps) {
  const { t } = useTranslation();

  const formatCandidateRole = (role: "patient" | "doctor") =>
    role === "patient"
      ? t("notificationCampaigns.rolePatientSingle", "Patient")
      : t("notificationCampaigns.roleDoctorSingle", "Doctor");

  const [title, setTitle] = useState(editingCampaign?.title ?? "");
  const [message, setMessage] = useState(editingCampaign?.message ?? "");
  const [severity, setSeverity] = useState<FeTypes.NotificationSeverity>(
    editingCampaign?.severity ?? "info",
  );
  const [targetType, setTargetType] =
    useState<FeTypes.CampaignTargetType>(editingCampaign?.targetType ?? "all");
  const [selectedRoles, setSelectedRoles] = useState<
    FeTypes.CampaignRecipientRole[]
  >(
    editingCampaign?.targetFilter?.roles?.length
      ? [...editingCampaign.targetFilter.roles]
      : ["patient"],
  );
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(
    editingCampaign?.targetFilter?.userIds?.length
      ? Array.from(new Set(editingCampaign.targetFilter.userIds))
      : [],
  );
  const [pushEnabled, setPushEnabled] = useState(
    Boolean(editingCampaign?.pushEnabled),
  );

  const [userSearch, setUserSearch] = useState("");
  const [manualUserId, setManualUserId] = useState("");
  const [candidateUsers, setCandidateUsers] = useState<
    CampaignSelectableUser[]
  >([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const idempotencyKeyRef = useRef<string>(
    generateIdempotencyKey("campaign-draft"),
  );

  useEffect(() => {
    if (!isOpen || targetType !== "individual" || candidateUsers.length > 0) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setLoadingUsers(true);
      void notificationCampaignsService
        .listCandidateUsers()
        .then((list) => {
          if (active) setCandidateUsers(list);
        })
        .catch(() => {
          // Keep manual ObjectId entry available even if user search fails
        })
        .finally(() => {
          if (active) setLoadingUsers(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, targetType, candidateUsers.length]);

  const userLookup = useMemo(() => {
    const map = new Map<string, CampaignSelectableUser>();
    for (const u of candidateUsers) {
      map.set(u.id, u);
    }
    return map;
  }, [candidateUsers]);

  const filteredCandidates = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return candidateUsers
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.id.toLowerCase().includes(q)
        );
      })
      .slice(0, 30);
  }, [candidateUsers, userSearch]);

  if (!isOpen) return null;

  const toggleRole = (role: FeTypes.CampaignRecipientRole) => {
    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role],
    );
  };

  const addUserId = (id: string) => {
    const trimmed = id.trim();
    if (!OBJECT_ID_RE.test(trimmed)) {
      showToast.error(
        t(
          "notificationCampaigns.invalidUserId",
          "Please enter a valid 24-character user ID.",
        ),
      );
      return;
    }
    if (selectedUserIds.includes(trimmed)) {
      showToast.error(
        t(
          "notificationCampaigns.duplicateUserId",
          "This user is already in the recipient list.",
        ),
      );
      return;
    }
    if (selectedUserIds.length >= MAX_INDIVIDUAL_USERS) {
      showToast.error(
        t("notificationCampaigns.maxRecipientsReached", {
          count: MAX_INDIVIDUAL_USERS,
          defaultValue: "Maximum of {{count}} individual recipients allowed.",
        }),
      );
      return;
    }
    setSelectedUserIds((prev) => [...prev, trimmed]);
    setManualUserId("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanTitle = title.trim();
    const cleanMessage = message.trim();
    if (!cleanTitle || cleanTitle.length > 160) {
      showToast.error(
        t(
          "notificationCampaigns.titleValidation",
          "Campaign title is required (max 160 characters).",
        ),
      );
      return;
    }
    if (!cleanMessage || cleanMessage.length > 1000) {
      showToast.error(
        t(
          "notificationCampaigns.messageValidation",
          "Campaign message is required (max 1000 characters).",
        ),
      );
      return;
    }
    if (targetType === "segment" && selectedRoles.length === 0) {
      showToast.error(
        t(
          "notificationCampaigns.segmentValidation",
          "Please choose at least one target role.",
        ),
      );
      return;
    }
    if (targetType === "individual" && selectedUserIds.length === 0) {
      showToast.error(
        t(
          "notificationCampaigns.individualValidation",
          "Please select at least one recipient user ID.",
        ),
      );
      return;
    }

    const targetFilter: FeTypes.NotificationCampaignTargetFilter =
      targetType === "segment"
        ? { roles: selectedRoles }
        : targetType === "individual"
          ? { userIds: selectedUserIds }
          : {};

    setIsSubmitting(true);
    try {
      const saved = editingCampaign
        ? await notificationCampaignsService.updateDraft(
            editingCampaign.id,
            {
              title: cleanTitle,
              message: cleanMessage,
              severity,
              targetType,
              targetFilter,
              pushEnabled,
              expectedRevision: editingCampaign.revision,
            },
            idempotencyKeyRef.current,
          )
        : await notificationCampaignsService.createDraft(
            {
              title: cleanTitle,
              message: cleanMessage,
              severity,
              targetType,
              targetFilter,
              pushEnabled,
            },
            idempotencyKeyRef.current,
          );
      showToast.success(
        editingCampaign
          ? t(
              "notificationCampaigns.draftUpdated",
              "Campaign draft updated.",
            )
          : t(
              "notificationCampaigns.draftCreated",
              "Campaign draft created.",
            ),
      );
      onSaved(saved);
    } catch (err) {
      const parsed = parseCampaignError(err);
      showToast.error(parsed.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 dark:bg-black/70 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {editingCampaign
                ? t("notificationCampaigns.editDraftTitle", "Edit Campaign Draft")
                : t(
                    "notificationCampaigns.createDraftTitle",
                    "Create Notification Campaign",
                  )}
            </h2>
            {editingCampaign && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t("notificationCampaigns.revisionLabel", "Revision")}: v
                {editingCampaign.revision}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={t("notificationCampaigns.closeBtn", "Close")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              {t("notificationCampaigns.fieldTitle", "Campaign Title")} *
            </label>
            <input
              type="text"
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t(
                "notificationCampaigns.titlePlaceholder",
                "Enter announcement headline (max 160 chars)",
              )}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#84cc16]"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
              {t("notificationCampaigns.fieldMessage", "Message Content")} *
            </label>
            <textarea
              rows={4}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t(
                "notificationCampaigns.messagePlaceholder",
                "Enter campaign notification body (max 1000 chars)",
              )}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#84cc16]"
            />
            <p className="mt-1 text-right text-xs text-slate-400 dark:text-slate-500">
              {message.length}/1000
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t("notificationCampaigns.fieldSeverity", "Severity")}
              </label>
              <select
                value={severity}
                onChange={(e) =>
                  setSeverity(e.target.value as FeTypes.NotificationSeverity)
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#84cc16]"
              >
                <option value="info">
                  {t("notificationCampaigns.severity_info", "Information")}
                </option>
                <option value="success">
                  {t("notificationCampaigns.severity_success", "Success")}
                </option>
                <option value="warning">
                  {t("notificationCampaigns.severity_warning", "Warning")}
                </option>
                <option value="critical">
                  {t("notificationCampaigns.severity_critical", "Critical")}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 mb-1.5">
                {t("notificationCampaigns.fieldTargetType", "Target Audience")}
              </label>
              <select
                value={targetType}
                onChange={(e) =>
                  setTargetType(e.target.value as FeTypes.CampaignTargetType)
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#84cc16]"
              >
                <option value="all">
                  {t(
                    "notificationCampaigns.targetAll",
                    "All active patients & approved doctors",
                  )}
                </option>
                <option value="segment">
                  {t("notificationCampaigns.targetSegment", "By user role")}
                </option>
                <option value="individual">
                  {t(
                    "notificationCampaigns.targetIndividual",
                    "Specific users (up to 500)",
                  )}
                </option>
              </select>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t(
              "notificationCampaigns.audienceEligibilityHint",
              "Admin accounts, banned accounts, and unapproved doctors are automatically excluded.",
            )}
          </p>

          {targetType === "segment" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200 mb-2">
                {t("notificationCampaigns.selectRoles", "Recipient roles")}
              </p>
              <div className="flex flex-wrap gap-3">
                {(["patient", "doctor"] as const).map((role) => (
                  <label
                    key={role}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={selectedRoles.includes(role)}
                      onChange={() => toggleRole(role)}
                      className="rounded border-slate-300 text-[#84cc16] focus:ring-[#84cc16]"
                    />
                    <span>
                      {role === "patient"
                        ? t("notificationCampaigns.rolePatient", "Patients")
                        : t(
                            "notificationCampaigns.roleDoctor",
                            "Approved Doctors",
                          )}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {targetType === "individual" && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {t(
                    "notificationCampaigns.selectedUsers",
                    "Selected recipients",
                  )}{" "}
                  ({selectedUserIds.length}/{MAX_INDIVIDUAL_USERS})
                </p>
                {selectedUserIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedUserIds([])}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    {t("notificationCampaigns.clearSelection", "Clear all")}
                  </button>
                )}
              </div>

              {selectedUserIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {selectedUserIds.map((uid) => {
                    const matched = userLookup.get(uid);
                    return (
                      <span
                        key={uid}
                        className="inline-flex items-center gap-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200"
                      >
                        <span className="max-w-44 truncate">
                          {matched
                            ? `${matched.fullName} (${formatCandidateRole(matched.role)})`
                            : uid}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedUserIds((prev) =>
                              prev.filter((id) => id !== uid),
                            )
                          }
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={manualUserId}
                  onChange={(e) => setManualUserId(e.target.value)}
                  placeholder={t(
                    "notificationCampaigns.manualUserIdPlaceholder",
                    "Paste 24-hex User ID",
                  )}
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => addUserId(manualUserId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t("notificationCampaigns.addId", "Add ID")}
                </button>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={t(
                    "notificationCampaigns.searchUsersPlaceholder",
                    "Search patient or doctor by name, email...",
                  )}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="max-h-36 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-700 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                {loadingUsers ? (
                  <p className="p-3 text-xs text-slate-500 dark:text-slate-400">
                    {t(
                      "notificationCampaigns.loadingUsers",
                      "Loading users...",
                    )}
                  </p>
                ) : filteredCandidates.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500 dark:text-slate-400">
                    {t(
                      "notificationCampaigns.noUsersFound",
                      "No matching users.",
                    )}
                  </p>
                ) : (
                  filteredCandidates.map((u) => {
                    const checked = selectedUserIds.includes(u.id);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          if (checked) {
                            setSelectedUserIds((prev) =>
                              prev.filter((id) => id !== u.id),
                            );
                          } else {
                            addUserId(u.id);
                          }
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {u.fullName}
                          </p>
                          <p className="text-slate-500 dark:text-slate-400 truncate">
                            {u.email}
                          </p>
                        </div>
                        <span
                          className={`ml-2 shrink-0 rounded-full px-2 py-0.5 font-medium ${
                            checked
                              ? "bg-lime-100 text-lime-800 dark:bg-lime-900/40 dark:text-lime-300"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          }`}
                        >
                          {checked
                            ? t("notificationCampaigns.selectedTag", "Added")
                            : formatCandidateRole(u.role)}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <label className="flex items-start gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pushEnabled}
              onChange={(e) => setPushEnabled(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-[#84cc16] focus:ring-[#84cc16]"
            />
            <div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                {t(
                  "notificationCampaigns.fieldPushEnabled",
                  "Also deliver FCM mobile push notification",
                )}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t(
                  "notificationCampaigns.pushHint",
                  "Push is sent only to users with registered active push devices; in-app inbox is always created.",
                )}
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {t("notificationCampaigns.cancelAction", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-[#a3e635] hover:bg-[#84cc16] px-5 py-2 text-sm font-semibold text-slate-900 disabled:opacity-50"
            >
              {isSubmitting
                ? t("notificationCampaigns.saving", "Saving...")
                : editingCampaign
                  ? t("notificationCampaigns.saveDraftBtn", "Update Draft")
                  : t("notificationCampaigns.createDraftBtn", "Save Draft")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
