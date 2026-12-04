import { useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { Badge } from "@repo/ui/components/ui/badge";
import { Button } from "@repo/ui/components/ui/button";
import { Skeleton } from "@repo/ui/components/ui/skeleton";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@repo/ui/components/ui/combobox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@repo/ui/components/ui/table";
import {
  ActionCard,
  type ActionCardItem,
} from "@repo/ui/components/ui/action-card";
import {
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Ellipsis,
  ExternalLink,
  Eye,
  FileText,
  GitBranch,
  MessageSquareHeart,
  Microscope,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  ThumbsUp,
  Trash2,
  TriangleAlert,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import {
  useAiFeedbackList,
  useDeleteDocument,
  useDocumentMutations,
  useGetDocumentList,
  useKnowledgeCandidates,
} from "../hooks/useAiManagement";
import {
  createAiDocument,
  markAiFeedbackHelpful,
  type CandidateStatus,
  type DocumentItem,
  type DocumentStatus,
  type DocumentType,
  type KnowledgeCandidateItem,
} from "../services/ai-management.service";
import {
  useAddKeyword,
  useCheckBlacklistContent,
  useDeleteKeyword,
  useGetKeywords,
  useUpdateKeyword,
} from "../hooks/useBlacklistKeywords";
import { useAuthStore } from "@repo/ui/store/useAuthStore";
import { normalizeAdminRole } from "@repo/ui/types/auth";
import { showToast } from "@repo/ui/components/ui/toasts";
import { Spinner } from "@repo/ui/components/ui/spinner";
import { useTranslation } from "react-i18next";
import { DocumentPreviewModal } from "../components/document-preview-modal";
import { TablePagination } from "@/components/TablePagination";

type TabSwitch = "doc" | "candidates" | "words" | "feedbacks";
const PAGE_LIMIT = 15;

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function getStatusClassName(status: DocumentStatus) {
  if (status === "active") {
    return "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300";
  }
  if (status === "ready_for_activation") {
    return "border-cyan-200 dark:border-cyan-800 bg-cyan-50 dark:bg-cyan-950/40 text-cyan-700 dark:text-cyan-300";
  }
  if (status === "inactive") {
    return "border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
  }
  if (status === "processing" || status === "pending_ingestion") {
    return "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300";
  }
  return "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300";
}

function getCandidateStatusClassName(status: CandidateStatus) {
  if (status === "promoted") {
    return "border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300";
  }
  if (status === "rejected") {
    return "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-300";
  }
  return "border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300";
}

export function AIManagement() {
  const { t } = useTranslation();
  const locale = t("common.dateLocale", "vi-VN");
  const currentUser = useAuthStore((s) => s.user);
  const adminRole = normalizeAdminRole(currentUser?.adminRole);
  const isSuperAdmin = adminRole === "super_admin";
  const canManageKnowledge =
    adminRole === "super_admin" || adminRole === "ai_admin";

  const [tab, setTab] = useState<TabSwitch>("doc");
  const [searchDoc, setSearchDoc] = useState("");
  const [selectedType, setSelectedType] = useState<"all" | DocumentType>("all");
  const [selectedStatus, setSelectedStatus] = useState<"all" | DocumentStatus>(
    "all",
  );
  const [currentPage, setCurrentPage] = useState(1);

  const [openActionFor, setOpenActionFor] = useState<string | null>(null);
  const [openActionRect, setOpenActionRect] = useState<DOMRect | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // Edit metadata modal (title & validUntil only)
  const [editModalDoc, setEditModalDoc] = useState<DocumentItem | null>(null);
  const [editTitleInput, setEditTitleInput] = useState("");
  const [editValidUntilInput, setEditValidUntilInput] = useState("");

  // Reject document modal
  const [rejectModalDoc, setRejectModalDoc] = useState<DocumentItem | null>(
    null,
  );
  const [rejectReasonInput, setRejectReasonInput] = useState("");

  // Replace document version modal
  const [replaceModalDoc, setReplaceModalDoc] = useState<DocumentItem | null>(
    null,
  );
  const [replaceTitleInput, setReplaceTitleInput] = useState("");
  const [replaceValidUntilInput, setReplaceValidUntilInput] = useState("");
  const [replaceFile, setReplaceFile] = useState<File | null>(null);

  // PubMed Knowledge Candidates state
  const [searchCandidate, setSearchCandidate] = useState("");
  const [candidateStatusFilter, setCandidateStatusFilter] = useState<
    "all" | CandidateStatus
  >("all");
  const [candidatePage, setCandidatePage] = useState(1);
  const [isProposeModalOpen, setIsProposeModalOpen] = useState(false);
  const [proposePmid, setProposePmid] = useState("");
  const [proposeTitle, setProposeTitle] = useState("");
  const [proposeUrl, setProposeUrl] = useState("");
  const [rejectCandidateTarget, setRejectCandidateTarget] =
    useState<KnowledgeCandidateItem | null>(null);
  const [rejectCandidateReason, setRejectCandidateReason] = useState("");

  // Blacklist keywords state
  const [searchWord, setSearchWord] = useState("");
  const [newWord, setNewWord] = useState("");
  const [editingKeywordId, setEditingKeywordId] = useState<string | null>(null);
  const [editingKeywordText, setEditingKeywordText] = useState("");
  const [checkSampleText, setCheckSampleText] = useState("");

  // AI Feedbacks tab state
  const [feedbackPage, setFeedbackPage] = useState(1);
  const [feedbackConvFilter, setFeedbackConvFilter] = useState("");
  const [verifyingFeedbackId, setVerifyingFeedbackId] = useState<string | null>(null);
  const [markingHelpfulFeedbackId, setMarkingHelpfulFeedbackId] = useState<string | null>(null);

  const inputFileRef = useRef<HTMLInputElement | null>(null);

  const handleToggleActionMenu = (
    event: MouseEvent<HTMLButtonElement>,
    docId: string,
  ) => {
    const nextIsOpen = openActionFor !== docId;
    setOpenActionFor(nextIsOpen ? docId : null);
    setOpenActionRect(
      nextIsOpen ? event.currentTarget.getBoundingClientRect() : null,
    );
  };

  const {
    data: documentData,
    isLoading: isDocsLoading,
    error: loadError,
    refresh,
  } = useGetDocumentList({
    page: currentPage,
    limit: PAGE_LIMIT,
    status: selectedStatus === "all" ? undefined : selectedStatus,
    search: searchDoc,
    locale,
  });

  const { deleteDoc, isLoading: isDeleting } = useDeleteDocument();
  const {
    approveDoc,
    rejectDoc,
    activateDoc,
    retryIngestionDoc,
    replaceDocVersion,
    archiveDoc,
    updateDoc,
    isLoading: isMutatingDoc,
  } = useDocumentMutations();

  const {
    data: candidateList,
    isLoading: isCandidatesLoading,
    isMutating: isMutatingCandidate,
    error: candidateLoadError,
    refresh: refreshCandidates,
    propose: proposeCandidate,
    promote: promoteCandidate,
    reject: rejectCandidate,
  } = useKnowledgeCandidates({
    locale,
    enabled: tab === "candidates",
  });

  const {
    data: keywordData,
    isLoading: isKeywordsLoading,
    error: keywordLoadError,
    refresh: refreshKeyword,
  } = useGetKeywords();
  const { submitAddKeyword, isLoading: isAdding } = useAddKeyword();
  const { submitUpdateKeyword, isLoading: isUpdatingKeyword } = useUpdateKeyword();
  const { submitDeleteKeyword, isLoading: isDeletingKeyword } =
    useDeleteKeyword();
  const {
    checkContent,
    result: checkResult,
    isLoading: isCheckingContent,
  } = useCheckBlacklistContent();

  const trimmedFeedbackFilter = feedbackConvFilter.trim();
  const validFeedbackConvId = /^[0-9a-fA-F]{24}$/.test(trimmedFeedbackFilter)
    ? trimmedFeedbackFilter
    : "";

  const {
    data: feedbackData,
    isLoading: isFeedbacksLoading,
    error: feedbackLoadError,
    refresh: refreshFeedbacks,
    submitVerify,
  } = useAiFeedbackList({
    page: feedbackPage,
    limit: PAGE_LIMIT,
    aiConversationId: validFeedbackConvId,
    locale,
    enabled: tab === "feedbacks",
  });

  const displayedFeedbacks = useMemo(() => {
    const items = feedbackData?.items ?? [];
    if (!trimmedFeedbackFilter || validFeedbackConvId) return items;
    const q = trimmedFeedbackFilter.toLowerCase();
    return items.filter(
      (fb) =>
        fb.aiConversationId.toLowerCase().includes(q) ||
        fb.patientName.toLowerCase().includes(q) ||
        (fb.patientEmail ? fb.patientEmail.toLowerCase().includes(q) : false) ||
        fb.content.toLowerCase().includes(q),
    );
  }, [feedbackData?.items, trimmedFeedbackFilter, validFeedbackConvId]);

  const isProcessing =
    isDeleting ||
    isUploading ||
    isMutatingDoc ||
    isMutatingCandidate ||
    isAdding ||
    isUpdatingKeyword ||
    isDeletingKeyword;

  const docList = useMemo(() => documentData?.items ?? [], [documentData]);
  const totalDocs = documentData?.total ?? docList.length;
  const totalPages = documentData?.totalPages ?? 1;

  const keywordList = useMemo(
    () => keywordData?.keywordList ?? [],
    [keywordData],
  );
  const blacklistWords = useMemo(
    () => keywordList.map((item) => item.keyword),
    [keywordList],
  );

  useEffect(() => {
    if (loadError) showToast.error(loadError);
  }, [loadError]);

  useEffect(() => {
    if (candidateLoadError) showToast.error(candidateLoadError);
  }, [candidateLoadError]);

  useEffect(() => {
    if (openActionFor) return;
    const timer = window.setTimeout(() => {
      setOpenActionRect(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [openActionFor]);

  useEffect(() => {
    if (keywordLoadError) showToast.error(keywordLoadError);
  }, [keywordLoadError]);

  useEffect(() => {
    if (feedbackLoadError) showToast.error(feedbackLoadError);
  }, [feedbackLoadError]);

  const filteredDocs = useMemo(() => {
    return docList.filter((doc) => {
      if (selectedType !== "all" && doc.fileType !== selectedType) return false;
      return true;
    });
  }, [docList, selectedType]);

  const filteredCandidates = useMemo(() => {
    const q = searchCandidate.trim().toLowerCase();
    return candidateList.filter((cand) => {
      if (
        candidateStatusFilter !== "all" &&
        cand.status !== candidateStatusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        cand.pmid.toLowerCase().includes(q) ||
        cand.title.toLowerCase().includes(q)
      );
    });
  }, [candidateList, searchCandidate, candidateStatusFilter]);

  const candidateTotalPages = Math.max(
    1,
    Math.ceil(filteredCandidates.length / PAGE_LIMIT),
  );
  const safeCandidatePage = Math.min(candidatePage, candidateTotalPages);
  const paginatedCandidates = useMemo(() => {
    const start = (safeCandidatePage - 1) * PAGE_LIMIT;
    return filteredCandidates.slice(start, start + PAGE_LIMIT);
  }, [filteredCandidates, safeCandidatePage]);

  const filteredWords = useMemo(() => {
    const q = searchWord.trim().toLowerCase();
    if (!q) return keywordList;
    return keywordList.filter((item) => item.keyword.toLowerCase().includes(q));
  }, [keywordList, searchWord]);

  const activeDocuments = docList.filter((x) => x.status === "active").length;
  const pendingDocuments = docList.filter(
    (x) =>
      x.status === "pending_ingestion" ||
      x.status === "processing" ||
      x.status === "ready_for_activation" ||
      x.reviewStatus === "pending_review",
  ).length;
  const errorDocuments = docList.filter((x) => x.status === "error").length;

  const hasInFlightRagDocs = useMemo(
    () =>
      docList.some(
        (x) =>
          x.reviewStatus === "approved" &&
          (x.status === "pending_ingestion" || x.status === "processing"),
      ),
    [docList],
  );

  useEffect(() => {
    if (tab !== "doc" || !hasInFlightRagDocs) return;
    const intervalId = window.setInterval(() => {
      void refresh({ silent: true });
    }, 5000);
    return () => window.clearInterval(intervalId);
  }, [tab, hasInFlightRagDocs, refresh]);

  const activePreviewDoc = useMemo(
    () =>
      previewDoc
        ? docList.find((d) => d.id === previewDoc.id) ?? previewDoc
        : null,
    [previewDoc, docList],
  );

  const openPreview = (doc: DocumentItem) => {
    setPreviewDoc(doc);
    setIsPreviewOpen(true);
    setOpenActionFor(null);
  };

  const handleDelete = async (id: string) => {
    if (isProcessing) return;
    try {
      const res = await deleteDoc(id);
      if (!res) return;
      setOpenActionFor(null);
      showToast.success(
        t("aiManagement.toasts.deleteSuccess", "Đã xoá tài liệu thành công"),
      );
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const handleApproveDoc = async (doc: DocumentItem) => {
    if (isProcessing) return;
    setOpenActionFor(null);
    try {
      await approveDoc(doc.id);
      showToast.success(
        t(
          "aiManagement.toasts.approved",
          "Đã phê duyệt tài liệu và bắt đầu xử lý RAG",
        ),
      );
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const openRejectDocModal = (doc: DocumentItem) => {
    setRejectModalDoc(doc);
    setRejectReasonInput("");
    setOpenActionFor(null);
  };

  const handleConfirmRejectDoc = async () => {
    if (!rejectModalDoc || isProcessing) return;
    try {
      await rejectDoc(rejectModalDoc.id, rejectReasonInput);
      showToast.success(
        t("aiManagement.toasts.rejected", "Đã từ chối tài liệu"),
      );
      setRejectModalDoc(null);
      setRejectReasonInput("");
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const handleActivateDoc = async (doc: DocumentItem) => {
    if (isProcessing) return;
    setOpenActionFor(null);
    try {
      await activateDoc(doc.id);
      showToast.success(
        t("aiManagement.toasts.activated", "Đã kích hoạt tài liệu"),
      );
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t("aiManagement.toasts.statusUpdateFailed", "Không thể đổi trạng thái"),
      );
    }
  };

  const handleRetryIngestionDoc = async (doc: DocumentItem) => {
    if (isProcessing) return;
    setOpenActionFor(null);
    try {
      await retryIngestionDoc(doc.id);
      showToast.success(
        t(
          "aiManagement.toasts.ingestionRetried",
          "Đã đưa tài liệu vào lại hàng đợi xử lý RAG",
        ),
      );
      void refresh({ silent: true });
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t(
              "aiManagement.toasts.ingestionRetryFailed",
              "Không thể gửi lại yêu cầu xử lý RAG",
            ),
      );
    }
  };

  const openReplaceModal = (doc: DocumentItem) => {
    setReplaceModalDoc(doc);
    setReplaceTitleInput(doc.title);
    setReplaceValidUntilInput(doc.validUntil ? doc.validUntil.slice(0, 10) : "");
    setReplaceFile(null);
    setOpenActionFor(null);
  };

  const handleConfirmReplaceVersion = async () => {
    if (!replaceModalDoc || isProcessing) return;
    if (!replaceFile) {
      showToast.error(
        t(
          "aiManagement.replaceModal.fileRequired",
          "Vui lòng chọn tệp phiên bản mới",
        ),
      );
      return;
    }
    try {
      await replaceDocVersion(
        replaceModalDoc.id,
        replaceFile,
        replaceTitleInput.trim() || undefined,
        replaceValidUntilInput
          ? new Date(replaceValidUntilInput).toISOString()
          : null,
      );
      showToast.success(
        t(
          "aiManagement.toasts.replaced",
          "Đã nộp phiên bản tài liệu mới chờ duyệt",
        ),
      );
      setReplaceModalDoc(null);
      setReplaceFile(null);
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const handleArchiveDoc = async (doc: DocumentItem) => {
    if (isProcessing) return;
    setOpenActionFor(null);
    try {
      await archiveDoc(doc.id);
      showToast.success(
        t("aiManagement.toasts.archivedSuccess", "Đã lưu trữ tài liệu"),
      );
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const openEditModal = (doc: DocumentItem) => {
    setEditModalDoc(doc);
    setEditTitleInput(doc.title);
    setEditValidUntilInput(doc.validUntil ? doc.validUntil.slice(0, 10) : "");
    setOpenActionFor(null);
  };

  const handleSaveDocMetadata = async () => {
    if (!editModalDoc || isProcessing) return;
    if (!editTitleInput.trim()) {
      showToast.error(
        t("aiManagement.reviewModal.titleRequired", "Tên tài liệu không được để trống"),
      );
      return;
    }
    try {
      await updateDoc(editModalDoc.id, {
        title: editTitleInput.trim(),
        validUntil: editValidUntilInput
          ? new Date(editValidUntilInput).toISOString()
          : null,
      });
      showToast.success(t("aiManagement.reviewModal.statusUpdated"));
      setEditModalDoc(null);
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const handleProposeCandidate = async () => {
    if (isProcessing) return;
    const pmid = proposePmid.trim();
    const title = proposeTitle.trim();
    const sourceUrl = proposeUrl.trim();
    if (!pmid) {
      showToast.error(
        t("aiManagement.candidates.pmidRequired", "Vui lòng nhập PubMed ID (PMID)"),
      );
      return;
    }
    if (!title) {
      showToast.error(
        t("aiManagement.candidates.titleRequired", "Vui lòng nhập tiêu đề bài báo"),
      );
      return;
    }
    if (!isSafeHttpUrl(sourceUrl)) {
      showToast.error(
        t("aiManagement.candidates.invalidUrl", "URL nguồn phải hợp lệ (http/https)"),
      );
      return;
    }
    try {
      await proposeCandidate({ pmid, title, sourceUrl });
      showToast.success(
        t("aiManagement.toasts.candidateProposed", "Đã đề xuất ứng viên PubMed mới"),
      );
      setCandidatePage(1);
      setIsProposeModalOpen(false);
      setProposePmid("");
      setProposeTitle("");
      setProposeUrl("");
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const handlePromoteCandidate = async (cand: KnowledgeCandidateItem) => {
    if (isProcessing) return;
    try {
      await promoteCandidate(cand.id);
      showToast.success(
        t(
          "aiManagement.toasts.candidatePromoted",
          "Đã thăng cấp ứng viên thành tài liệu tri thức",
        ),
      );
      void refresh();
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const handleConfirmRejectCandidate = async () => {
    if (!rejectCandidateTarget || isProcessing) return;
    try {
      await rejectCandidate(rejectCandidateTarget.id, rejectCandidateReason);
      showToast.success(
        t("aiManagement.toasts.candidateRejected", "Đã từ chối ứng viên PubMed"),
      );
      setRejectCandidateTarget(null);
      setRejectCandidateReason("");
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const getActionItems = (doc: DocumentItem): ActionCardItem[] => {
    const items: ActionCardItem[] = [
      {
        id: `view-${doc.id}`,
        title: t("aiManagement.actions.view"),
        icon: <Eye className="h-4 w-4" />,
        onHandle: () => openPreview(doc),
      },
    ];

    if (canManageKnowledge) {
      items.push(
        {
          id: `edit-${doc.id}`,
          title: t("aiManagement.actions.editMeta", "Chỉnh sửa thông tin"),
          icon: <Edit3 className="h-4 w-4" />,
          disabled: isProcessing,
          onHandle: () => openEditModal(doc),
        },
        {
          id: `replace-${doc.id}`,
          title: t("aiManagement.actions.replaceVersion", "Nộp phiên bản mới"),
          icon: <GitBranch className="h-4 w-4" />,
          disabled: isProcessing,
          onHandle: () => openReplaceModal(doc),
        },
      );
    }

    if (isSuperAdmin) {
      if (doc.reviewStatus === "pending_review") {
        items.push(
          {
            id: `approve-${doc.id}`,
            title: t("aiManagement.actions.approve", "Phê duyệt & Nạp RAG"),
            icon: <CheckCircle2 className="h-4 w-4" />,
            iconColor: "text-emerald-600",
            disabled: isProcessing,
            onHandle: () => void handleApproveDoc(doc),
          },
          {
            id: `reject-${doc.id}`,
            title: t("aiManagement.actions.reject", "Từ chối"),
            icon: <XCircle className="h-4 w-4" />,
            iconColor: "text-amber-600",
            disabled: isProcessing,
            onHandle: () => openRejectDocModal(doc),
          },
        );
      }

      if (
        doc.reviewStatus === "approved" &&
        (doc.status === "pending_ingestion" || doc.status === "error")
      ) {
        items.push({
          id: `retry-ingestion-${doc.id}`,
          title: t("aiManagement.actions.retryIngestion", "Thử lại RAG"),
          icon: <RefreshCw className="h-4 w-4" />,
          iconColor: "text-amber-600",
          disabled: isProcessing,
          onHandle: () => void handleRetryIngestionDoc(doc),
        });
      }

      if (
        doc.reviewStatus === "approved" &&
        doc.status === "ready_for_activation"
      ) {
        items.push({
          id: `activate-${doc.id}`,
          title: t("aiManagement.actions.activate", "Kích hoạt sử dụng"),
          icon: <Power className="h-4 w-4" />,
          iconColor: "text-emerald-600",
          disabled: isProcessing,
          onHandle: () => void handleActivateDoc(doc),
        });
      }

      items.push(
        {
          id: `archive-${doc.id}`,
          title: t("aiManagement.actions.archive"),
          icon: <Ban className="h-4 w-4" />,
          disabled:
            isProcessing ||
            doc.status === "inactive" ||
            doc.reviewStatus === "archived",
          onHandle: () => void handleArchiveDoc(doc),
        },
        {
          id: `delete-${doc.id}`,
          title: t("aiManagement.actions.delete"),
          icon: <Trash2 className="h-4 w-4" />,
          iconColor: "text-red-600",
          disabled: isProcessing,
          onHandle: () => void handleDelete(doc.id),
        },
      );
    }

    return items;
  };

  const handleUploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isUploading) return;
    void (async () => {
      setIsUploading(true);
      try {
        let createdCount = 0;
        for (const file of Array.from(files)) {
          await createAiDocument(file, file.name);
          createdCount += 1;
        }
        showToast.success(
          t("aiManagement.toasts.uploadSuccess", {
            count: createdCount,
            defaultValue:
              createdCount === 1
                ? "Tải tài liệu lên thành công"
                : `Đã tải lên ${createdCount} tài liệu thành công`,
          }),
        );
        setCurrentPage(1);
        void refresh();
      } catch (error) {
        showToast.error(
          error instanceof Error
            ? error.message
            : t("aiManagement.toasts.uploadFailed", "Tải tài liệu lên thất bại"),
        );
        void refresh();
      } finally {
        setIsUploading(false);
      }
    })();
  };

  const addBlacklistWord = () => {
    const sanitized = newWord.trim().toLowerCase();
    if (!sanitized || isAdding || blacklistWords.includes(sanitized)) return;

    void (async () => {
      try {
        await submitAddKeyword(sanitized);
        showToast.success(
          t("aiManagement.toasts.addKeywordSuccess", "Đã thêm từ khoá cấm"),
        );
        setNewWord("");
        void refreshKeyword();
      } catch (error) {
        showToast.error(
          error instanceof Error
            ? error.message
            : t("aiManagement.toasts.addKeywordFailed", "Không thể thêm từ khoá"),
        );
      }
    })();
  };

  const saveEditKeyword = async (id: string) => {
    const trimmed = editingKeywordText.trim().toLowerCase();
    if (!trimmed || isUpdatingKeyword) return;
    try {
      await submitUpdateKeyword(id, trimmed);
      showToast.success(
        t("aiManagement.toasts.updateKeywordSuccess", "Đã cập nhật từ khoá"),
      );
      setEditingKeywordId(null);
      setEditingKeywordText("");
      void refreshKeyword();
    } catch (error) {
      showToast.error(
        error instanceof Error
          ? error.message
          : t("common.failed", "Thao tác thất bại"),
      );
    }
  };

  const removeBlacklistWord = (id: string) => {
    if (isDeletingKeyword) return;
    void (async () => {
      try {
        await submitDeleteKeyword(id);
        showToast.success(
          t("aiManagement.toasts.removeKeywordSuccess", "Đã xoá từ khoá"),
        );
        void refreshKeyword();
      } catch (error) {
        showToast.error(
          error instanceof Error
            ? error.message
            : t("aiManagement.toasts.removeKeywordFailed", "Không thể xoá từ khoá"),
        );
      }
    })();
  };

  const handleVerifyFeedback = async (id: string) => {
    if (verifyingFeedbackId) return;
    setVerifyingFeedbackId(id);
    try {
      await submitVerify(id);
      showToast.success(
        t("aiManagement.feedbacks.verifiedSuccess", "Đã xác nhận phản hồi AI."),
      );
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    } finally {
      setVerifyingFeedbackId(null);
    }
  };

  const handleMarkHelpfulFeedback = async (id: string) => {
    if (markingHelpfulFeedbackId) return;
    setMarkingHelpfulFeedbackId(id);
    try {
      await markAiFeedbackHelpful(id);
      await refreshFeedbacks();
      showToast.success(
        t("aiManagement.feedbacks.helpfulUpdated", "Đã cập nhật đánh dấu hữu ích."),
      );
    } catch (error) {
      showToast.error(
        error instanceof Error ? error.message : t("common.failed", "Thao tác thất bại"),
      );
    } finally {
      setMarkingHelpfulFeedbackId(null);
    }
  };

  return (
    <div className="relative w-full p-6">
      {isProcessing ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-white/70 dark:bg-slate-950/70 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-5 shadow-lg">
            <Spinner size="md" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {t("aiManagement.processing", "Đang xử lý thay đổi...")}
            </p>
          </div>
        </div>
      ) : null}

      <div className="rounded-3xl border border-slate-200/70 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold text-slate-900 dark:text-gray-100">
              {t("aiManagement.title")}
            </h1>
            <p className="text-sm text-slate-500 dark:text-gray-400">
              {t("aiManagement.subtitle")}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={
              isDocsLoading ||
              isCandidatesLoading ||
              isKeywordsLoading ||
              isFeedbacksLoading
            }
            onClick={() => {
              if (tab === "doc") void refresh();
              else if (tab === "candidates") void refreshCandidates();
              else if (tab === "words") void refreshKeyword();
              else void refreshFeedbacks();
            }}
            className="rounded-xl dark:border-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${
                isDocsLoading ||
                isCandidatesLoading ||
                isKeywordsLoading ||
                isFeedbacksLoading
                  ? "animate-spin"
                  : ""
              }`}
            />
            {t("common.refresh", "Làm mới")}
          </Button>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-5 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div className="flex items-center gap-6 min-w-max">
            <button
              type="button"
              className={`flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition cursor-pointer ${
                tab === "doc"
                  ? "border-brand text-brand"
                  : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
              onClick={() => setTab("doc")}
            >
              <BookOpen className="h-4 w-4" />
              {t("aiManagement.tabs.documents")}
              <span className="ml-1 text-xs text-slate-400 dark:text-gray-500">
                {totalDocs}
              </span>
            </button>

            <button
              type="button"
              className={`flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition cursor-pointer ${
                tab === "candidates"
                  ? "border-teal-500 text-teal-600 dark:text-teal-400"
                  : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
              onClick={() => setTab("candidates")}
            >
              <Microscope className="h-4 w-4" />
              {t("aiManagement.tabs.candidates", "Ứng viên PubMed")}
              <span className="ml-1 text-xs text-slate-400 dark:text-gray-500">
                {candidateList.length || ""}
              </span>
            </button>

            <button
              type="button"
              className={`flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition cursor-pointer ${
                tab === "words"
                  ? "border-red-400 text-red-500"
                  : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
              onClick={() => setTab("words")}
            >
              <Ban className="h-4 w-4" />
              {t("aiManagement.tabs.blacklist")}
              <span className="ml-1 text-xs text-slate-400 dark:text-gray-500">
                {keywordData?.total ?? blacklistWords.length}
              </span>
            </button>

            <button
              type="button"
              className={`flex items-center gap-2 border-b-2 px-1 py-3 text-sm font-semibold transition cursor-pointer ${
                tab === "feedbacks"
                  ? "border-indigo-500 text-indigo-600 dark:text-indigo-400"
                  : "border-transparent text-slate-500 hover:text-slate-700 dark:text-gray-400 dark:hover:text-gray-200"
              }`}
              onClick={() => setTab("feedbacks")}
            >
              <MessageSquareHeart className="h-4 w-4" />
              {t("aiManagement.tabs.feedbacks", "Phản hồi AI")}
              <span className="ml-1 text-xs text-slate-400 dark:text-gray-500">
                {feedbackData?.total ?? ""}
              </span>
            </button>
          </div>
        </div>

        {tab === "doc" ? (
          <div>
            {/* Stat cards */}
            <ul className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <li className="rounded-2xl border border-blue-100 dark:border-blue-900/50 bg-white dark:bg-slate-900 p-4 shadow-sm">
                <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-600">
                  <FileText className="h-5 w-5" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-gray-100">
                  {totalDocs}
                </p>
                <p className="text-sm text-slate-600 dark:text-gray-400">
                  {t("aiManagement.stats.total")}
                </p>
              </li>
              <li className="rounded-2xl border border-emerald-100 dark:border-emerald-900/50 bg-white dark:bg-slate-900 p-4 shadow-sm">
                <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600">
                  <Check className="h-5 w-5" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-gray-100">
                  {activeDocuments}
                </p>
                <p className="text-sm text-slate-600 dark:text-gray-400">
                  {t("aiManagement.stats.active")}
                </p>
              </li>
              <li className="rounded-2xl border border-amber-100 dark:border-amber-900/50 bg-white dark:bg-slate-900 p-4 shadow-sm">
                <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-600">
                  <Clock className="h-5 w-5" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-gray-100">
                  {pendingDocuments}
                </p>
                <p className="text-sm text-slate-600 dark:text-gray-400">
                  {t("aiManagement.stats.pending", "Đang chờ xử lý / duyệt")}
                </p>
              </li>
              <li className="rounded-2xl border border-red-100 dark:border-red-900/50 bg-white dark:bg-slate-900 p-4 shadow-sm">
                <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 dark:bg-red-900/20 text-red-600">
                  <TriangleAlert className="h-5 w-5" />
                </div>
                <p className="text-2xl font-bold text-slate-900 dark:text-gray-100">
                  {errorDocuments}
                </p>
                <p className="text-sm text-slate-600 dark:text-gray-400">
                  {t("aiManagement.stats.error")}
                </p>
              </li>
            </ul>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
              <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 p-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchDoc}
                      onChange={(e) => {
                        setSearchDoc(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder={t("aiManagement.filters.searchDoc")}
                      className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-xs text-slate-700 dark:text-gray-200 outline-none transition focus:ring-2 focus:ring-brand/30 md:w-64"
                    />
                  </div>

                  <Combobox
                    value={selectedType}
                    itemToStringLabel={(value) =>
                      value === "all"
                        ? t("aiManagement.filters.allTypes")
                        : String(value).toUpperCase()
                    }
                    onValueChange={(value) => {
                      setSelectedType(value as "all" | DocumentType);
                      setCurrentPage(1);
                    }}
                  >
                    <ComboboxInput
                      placeholder={t("aiManagement.filters.allTypes")}
                      className="w-full md:w-44 bg-white dark:bg-slate-900 dark:border-slate-700"
                    />
                    <ComboboxContent className="dark:bg-slate-900">
                      <ComboboxEmpty>{t("aiManagement.combobox.noType")}</ComboboxEmpty>
                      <ComboboxList>
                        <ComboboxItem value="all">{t("aiManagement.filters.allTypes")}</ComboboxItem>
                        <ComboboxItem value="pdf">PDF</ComboboxItem>
                        <ComboboxItem value="doc">DOC</ComboboxItem>
                        <ComboboxItem value="docx">DOCX</ComboboxItem>
                        <ComboboxItem value="txt">TXT</ComboboxItem>
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>

                  <Combobox
                    value={selectedStatus}
                    itemToStringLabel={(value) =>
                      value === "all"
                        ? t("aiManagement.filters.allStatus")
                        : t(`aiManagement.status.${String(value)}`, String(value))
                    }
                    onValueChange={(value) => {
                      setSelectedStatus(value as "all" | DocumentStatus);
                      setCurrentPage(1);
                    }}
                  >
                    <ComboboxInput
                      placeholder={t("aiManagement.filters.allStatus")}
                      className="w-full md:w-44 bg-white dark:bg-slate-900 dark:border-slate-700"
                    />
                    <ComboboxContent className="dark:bg-slate-900">
                      <ComboboxEmpty>{t("aiManagement.combobox.noStatus")}</ComboboxEmpty>
                      <ComboboxList>
                        <ComboboxItem value="all">{t("aiManagement.filters.allStatus")}</ComboboxItem>
                        <ComboboxItem value="pending_ingestion">{t("aiManagement.status.pending_ingestion", "Chờ xử lý")}</ComboboxItem>
                        <ComboboxItem value="processing">{t("aiManagement.status.processing", "Đang xử lý")}</ComboboxItem>
                        <ComboboxItem value="ready_for_activation">{t("aiManagement.status.ready_for_activation", "Sẵn sàng kích hoạt")}</ComboboxItem>
                        <ComboboxItem value="active">{t("aiManagement.status.active", "Hoạt động")}</ComboboxItem>
                        <ComboboxItem value="inactive">{t("aiManagement.status.inactive", "Ngừng hoạt động")}</ComboboxItem>
                        <ComboboxItem value="error">{t("aiManagement.status.error", "Lỗi")}</ComboboxItem>
                      </ComboboxList>
                    </ComboboxContent>
                  </Combobox>
                </div>

                {canManageKnowledge && (
                  <div>
                    <input
                      ref={inputFileRef}
                      type="file"
                      className="hidden"
                      multiple
                      accept=".pdf,.doc,.docx,.txt"
                      onChange={(e) => {
                        handleUploadFiles(e.target.files);
                        e.target.value = "";
                      }}
                    />
                    <Button
                      type="button"
                      className="h-9 rounded-full bg-lime-500 px-4 text-white hover:bg-lime-600 cursor-pointer"
                      onClick={() => inputFileRef.current?.click()}
                      disabled={isProcessing}
                    >
                      <Upload className="mr-1 h-4 w-4" />
                      {t("aiManagement.actions.upload")}
                    </Button>
                  </div>
                )}
              </div>

              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.table.docName")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.table.uploadedBy")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.table.uploadedDate")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.table.status")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.table.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isDocsLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={`doc-skel-${i}`}>
                        <TableCell className="px-3 py-3"><Skeleton className="h-6 w-48" /></TableCell>
                        <TableCell className="px-3"><Skeleton className="h-5 w-28" /></TableCell>
                        <TableCell className="px-3"><Skeleton className="h-5 w-24" /></TableCell>
                        <TableCell className="px-3"><Skeleton className="h-6 w-24 rounded-full" /></TableCell>
                        <TableCell className="px-3"><Skeleton className="h-6 w-8" /></TableCell>
                      </TableRow>
                    ))
                  ) : filteredDocs.length > 0 ? (
                    filteredDocs.map((doc) => {
                      const actions = getActionItems(doc);
                      return (
                        <TableRow key={doc.id}>
                          <TableCell className="px-3 py-3 max-w-md whitespace-normal break-words">
                            <div className="flex items-center gap-3">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
                                <FileText className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="text-sm font-semibold leading-snug text-slate-800 dark:text-slate-200">
                                    {doc.title}
                                  </p>
                                  <Badge
                                    variant="outline"
                                    className="h-4 px-1.5 py-0 text-[10px] font-semibold dark:border-slate-700"
                                  >
                                    v{doc.documentVersion}
                                  </Badge>
                                </div>
                                <p className="text-xs text-slate-400">
                                  <span className="uppercase">{doc.fileType}</span>{" "}
                                  •{" "}
                                  {t(
                                    `aiManagement.scopes.${doc.scope}`,
                                    doc.scope,
                                  )}{" "}
                                  •{" "}
                                  <span className="uppercase">
                                    {doc.knowledgeLanguage}
                                  </span>
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="px-3 text-sm text-slate-700 dark:text-slate-300">
                            {doc.uploadedByName ||
                              (doc.uploadedBy.length === 24 &&
                              /^[0-9a-f]{24}$/i.test(doc.uploadedBy)
                                ? `#${doc.uploadedBy.slice(-6).toUpperCase()}`
                                : doc.uploadedBy)}
                          </TableCell>
                          <TableCell className="px-3 text-sm text-slate-500 dark:text-slate-400">
                            {doc.createdAt}
                          </TableCell>
                          <TableCell className="px-3">
                            <div className="flex flex-col gap-1">
                              <Badge
                                variant="outline"
                                className={`h-5 w-fit rounded-full border px-2 text-[10px] font-medium ${getStatusClassName(doc.status)}`}
                              >
                                {t(
                                  `aiManagement.status.${doc.status}`,
                                  doc.status,
                                )}
                              </Badge>
                              <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                                {doc.reviewStatus === "approved"
                                  ? t("aiManagement.reviewStatus.approved")
                                  : doc.reviewStatus === "rejected"
                                    ? t("aiManagement.reviewStatus.rejected")
                                    : doc.reviewStatus === "archived"
                                      ? t("aiManagement.reviewStatus.archived")
                                      : t("aiManagement.reviewStatus.pending")}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell className="px-3">
                            <div className="relative inline-flex items-center gap-2">
                              <button
                                type="button"
                                className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                onClick={(event) => handleToggleActionMenu(event, doc.id)}
                              >
                                <Ellipsis className="h-4 w-4" />
                              </button>

                              {openActionFor === doc.id ? (
                                <ActionCard
                                  actions={actions}
                                  onClickOutside={() => {
                                    setOpenActionFor(null);
                                    setOpenActionRect(null);
                                  }}
                                  anchorRect={openActionRect}
                                />
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={5}
                        className="px-3 py-10 text-center text-sm text-slate-500"
                      >
                        {t("aiManagement.table.noDocs")}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>

              <div className="flex flex-col gap-3 border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between">
                <p>
                  {t("aiManagement.pagination.showing")} {filteredDocs.length}{" "}
                  {t("aiManagement.pagination.of")} {totalDocs}{" "}
                  {t("aiManagement.pagination.documents")}
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isDocsLoading || currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    {t("appointmentManagement.pagination.prev", "Trước")}
                  </button>
                  <span>
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={isDocsLoading || currentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    {t("appointmentManagement.pagination.next", "Sau")}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : tab === "candidates" ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/80 dark:bg-teal-950/30 p-4 text-xs text-teal-900 dark:text-teal-200">
              <Microscope className="h-4 w-4 shrink-0 mt-0.5 text-teal-600 dark:text-teal-400" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {t(
                    "aiManagement.candidates.title",
                    "Hàng đợi cách ly Ứng viên PubMed",
                  )}
                </p>
                <p className="text-teal-800/90 dark:text-teal-300/90">
                  {t(
                    "aiManagement.candidates.quarantineNotice",
                    "Ứng viên PubMed chỉ lưu metadata công khai (PMID, tiêu đề, URL nguồn — không lưu abstract) và nằm ở trạng thái chờ duyệt. Chỉ super_admin mới được thăng cấp ứng viên thành tài liệu tri thức chính thức.",
                  )}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchCandidate}
                      onChange={(e) => {
                        setSearchCandidate(e.target.value);
                        setCandidatePage(1);
                      }}
                      placeholder={t(
                        "aiManagement.candidates.searchPlaceholder",
                        "Tìm theo PMID hoặc tiêu đề...",
                      )}
                      className="h-9 w-full sm:w-64 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-xs text-slate-700 dark:text-slate-200 outline-none"
                    />
                  </div>
                  <select
                    value={candidateStatusFilter}
                    onChange={(e) => {
                      setCandidateStatusFilter(
                        e.target.value as "all" | CandidateStatus,
                      );
                      setCandidatePage(1);
                    }}
                    className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-700 dark:text-slate-200 outline-none"
                  >
                    <option value="all">
                      {t("aiManagement.candidates.allStatus", "Tất cả trạng thái")}
                    </option>
                    <option value="pending_review">
                      {t("aiManagement.candidates.statusPending", "Chờ duyệt")}
                    </option>
                    <option value="promoted">
                      {t("aiManagement.candidates.statusPromoted", "Đã thăng cấp")}
                    </option>
                    <option value="rejected">
                      {t("aiManagement.candidates.statusRejected", "Đã từ chối")}
                    </option>
                  </select>
                </div>

                {canManageKnowledge && (
                  <Button
                    type="button"
                    className="h-9 rounded-full bg-teal-600 px-4 text-white hover:bg-teal-700 cursor-pointer"
                    onClick={() => setIsProposeModalOpen(true)}
                    disabled={isProcessing}
                  >
                    <Plus className="mr-1 h-4 w-4" />
                    {t("aiManagement.candidates.proposeBtn", "Đề xuất ứng viên")}
                  </Button>
                )}
              </div>

              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.candidates.pmidCol", "PMID")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.candidates.titleCol", "TIÊU ĐỀ BÀI BÁO")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.candidates.sourceCol", "NGUỒN")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.candidates.statusCol", "TRẠNG THÁI")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400">
                      {t("aiManagement.candidates.dateCol", "NGÀY TẠO")}
                    </TableHead>
                    <TableHead className="px-3 text-xs text-slate-400 text-right">
                      {t("aiManagement.table.actions")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isCandidatesLoading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <TableRow key={`cand-skel-${idx}`}>
                        <TableCell className="px-3 py-3">
                          <Skeleton className="h-5 w-20" />
                        </TableCell>
                        <TableCell className="px-3">
                          <Skeleton className="h-5 w-60" />
                        </TableCell>
                        <TableCell className="px-3">
                          <Skeleton className="h-5 w-24" />
                        </TableCell>
                        <TableCell className="px-3">
                          <Skeleton className="h-5 w-24 rounded-full" />
                        </TableCell>
                        <TableCell className="px-3">
                          <Skeleton className="h-5 w-24" />
                        </TableCell>
                        <TableCell className="px-3 text-right">
                          <Skeleton className="h-7 w-24 ml-auto" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : paginatedCandidates.length > 0 ? (
                    paginatedCandidates.map((cand) => (
                      <TableRow key={cand.id}>
                        <TableCell className="px-3 py-3 font-mono text-xs font-semibold text-slate-700 dark:text-slate-200">
                          {cand.pmid}
                        </TableCell>
                        <TableCell className="px-3 py-3 max-w-md whitespace-normal break-words">
                          <p className="text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">
                            {cand.title}
                          </p>
                          {cand.reviewReason && (
                            <p className="mt-1 text-xs leading-snug text-slate-500 dark:text-slate-400">
                              {cand.reviewReason}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-xs">
                          {isSafeHttpUrl(cand.sourceUrl) ? (
                            <a
                              href={cand.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-teal-600 dark:text-teal-400 hover:underline"
                            >
                              PubMed
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </TableCell>
                        <TableCell className="px-3 py-3">
                          <Badge
                            variant="outline"
                            className={`h-5 w-fit rounded-full border px-2 text-[10px] font-medium ${getCandidateStatusClassName(cand.status)}`}
                          >
                            {cand.status === "promoted"
                              ? t("aiManagement.candidates.statusPromoted", "Đã thăng cấp")
                              : cand.status === "rejected"
                                ? t("aiManagement.candidates.statusRejected", "Đã từ chối")
                                : t("aiManagement.candidates.statusPending", "Chờ duyệt")}
                          </Badge>
                        </TableCell>
                        <TableCell className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400">
                          {cand.createdAt}
                          {cand.reviewedAt ? ` · ${cand.reviewedAt}` : ""}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-right">
                          {cand.status === "pending_review" ? (
                            isSuperAdmin ? (
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isProcessing}
                                  onClick={() => void handlePromoteCandidate(cand)}
                                  className="h-7 rounded-lg px-2.5 text-xs text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                                >
                                  <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                  {t("aiManagement.candidates.promoteBtn", "Thăng cấp")}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={isProcessing}
                                  onClick={() => {
                                    setRejectCandidateTarget(cand);
                                    setRejectCandidateReason("");
                                  }}
                                  className="h-7 rounded-lg px-2.5 text-xs text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <XCircle className="mr-1 h-3.5 w-3.5" />
                                  {t("aiManagement.candidates.rejectBtn", "Từ chối")}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                                {t(
                                  "aiManagement.candidates.superAdminOnlyNote",
                                  "Cần Super Admin duyệt",
                                )}
                              </span>
                            )
                          ) : (
                            <span className="text-xs text-slate-400">-</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={6}
                        className="px-4 py-12 text-center text-sm text-slate-500"
                      >
                        {t(
                          "aiManagement.candidates.empty",
                          "Chưa có ứng viên PubMed nào.",
                        )}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>

              <TablePagination
                page={safeCandidatePage}
                totalPages={candidateTotalPages}
                totalItems={filteredCandidates.length}
                pageSize={PAGE_LIMIT}
                shownCount={paginatedCandidates.length}
                disabled={isCandidatesLoading}
                onPageChange={setCandidatePage}
              />
            </div>
          </div>
        ) : tab === "words" ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 p-5">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-red-50 dark:bg-red-900/30 text-red-500">
                    <Ban className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                      {t("aiManagement.blacklistTab.title")}
                    </h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      {t("aiManagement.blacklistTab.subtitle")}
                    </p>
                  </div>
                </div>
                <Badge
                  variant="outline"
                  className="rounded-full border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 px-3 py-1 text-sm text-red-500 dark:text-red-400"
                >
                  {blacklistWords.length} {t("aiManagement.blacklistTab.wordsCount")}
                </Badge>
              </div>

              <div className="p-5">
                <div className="mb-4 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchWord}
                      onChange={(e) => setSearchWord(e.target.value)}
                      placeholder={t("aiManagement.blacklistTab.searchPlaceholder")}
                      className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-sm text-slate-700 dark:text-slate-200 outline-none transition focus:ring-2 focus:ring-red-100 dark:focus:ring-red-900/30"
                    />
                  </div>

                  <input
                    type="text"
                    value={newWord}
                    onChange={(e) => setNewWord(e.target.value)}
                    placeholder={t("aiManagement.blacklistTab.inputPlaceholder")}
                    className="h-10 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 outline-none transition focus:ring-2 focus:ring-red-100 dark:focus:ring-red-900/30"
                  />

                  <Button
                    type="button"
                    className="h-10 rounded-lg bg-red-500 px-5 text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                    onClick={addBlacklistWord}
                    disabled={
                      isAdding ||
                      !newWord.trim() ||
                      blacklistWords.includes(newWord.trim().toLowerCase())
                    }
                  >
                    {t("aiManagement.blacklistTab.addWord")}
                  </Button>
                </div>

                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {t("aiManagement.blacklistTab.allWords")}
                </p>

                {isKeywordsLoading ? (
                  <div className="flex flex-wrap gap-2">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <Skeleton key={`kw-skel-${idx}`} className="h-8 w-24 rounded-full" />
                    ))}
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {filteredWords.length > 0 ? (
                      filteredWords.map((item) =>
                        editingKeywordId === item.id ? (
                          <div
                            key={item.id}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1"
                          >
                            <input
                              type="text"
                              value={editingKeywordText}
                              onChange={(e) => setEditingKeywordText(e.target.value)}
                              className="w-28 bg-transparent text-xs text-slate-900 dark:text-slate-100 outline-none"
                            />
                            <button
                              type="button"
                              disabled={isUpdatingKeyword}
                              onClick={() => void saveEditKeyword(item.id)}
                              className="text-emerald-600 hover:text-emerald-700 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingKeywordId(null)}
                              className="text-slate-400 hover:text-slate-600 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span
                            key={item.id}
                            className="inline-flex items-center gap-2 rounded-full border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 px-3 py-1 text-sm font-medium text-red-500 dark:text-red-400"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            {item.keyword}
                            <button
                              type="button"
                              className="rounded p-0.5 text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer"
                              onClick={() => {
                                setEditingKeywordId(item.id);
                                setEditingKeywordText(item.keyword);
                              }}
                              title={t("aiManagement.chunksModal.editBtn", "Sửa")}
                            >
                              <Edit3 className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              className="rounded p-0.5 text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50 hover:text-red-600 cursor-pointer"
                              onClick={() => removeBlacklistWord(item.id)}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ),
                      )
                    ) : (
                      <p className="text-sm text-slate-500">
                        {t("aiManagement.blacklistTab.noWordsFound")}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Content moderation quick checker */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-500" />
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t("aiManagement.blacklistTab.checkTitle", "Kiểm thử bộ lọc nội dung")}
                </h4>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={checkSampleText}
                  onChange={(e) => setCheckSampleText(e.target.value)}
                  placeholder={t("aiManagement.blacklistTab.checkPlaceholder", "Nhập câu mẫu cần kiểm tra từ khoá cấm...")}
                  className="flex-1 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-700 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand/30"
                />
                <Button
                  type="button"
                  disabled={isCheckingContent || !checkSampleText.trim()}
                  onClick={() => void checkContent(checkSampleText)}
                  className="h-10 rounded-lg bg-slate-900 dark:bg-brand text-white dark:text-slate-950 px-4 cursor-pointer"
                >
                  {t("aiManagement.blacklistTab.checkBtn", "Kiểm tra")}
                </Button>
              </div>
              {checkResult && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    checkResult.flagged
                      ? "border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"
                      : "border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300"
                  }`}
                >
                  {checkResult.flagged ? (
                    <span>
                      {t("aiManagement.blacklistTab.flaggedResult", "Phát hiện từ khoá vi phạm")}:{" "}
                      <strong>{checkResult.flaggedWords.join(", ")}</strong>
                    </span>
                  ) : (
                    <span>
                      {t("aiManagement.blacklistTab.cleanResult", "Nội dung hợp lệ, không chứa từ khoá cấm.")}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Tab 3: AI Feedbacks */
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {t("aiManagement.feedbacks.title", "Phản hồi của người dùng về Trợ lý AI")}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t("aiManagement.feedbacks.subtitle", "Xem và xác minh chất lượng các phản hồi từ hội thoại AI")}
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={feedbackConvFilter}
                  onChange={(e) => {
                    setFeedbackConvFilter(e.target.value);
                    setFeedbackPage(1);
                  }}
                  placeholder={t("aiManagement.feedbacks.filterConvPlaceholder", "Lọc theo mã hội thoại...")}
                  className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 text-xs text-slate-700 dark:text-slate-200 outline-none"
                />
              </div>
            </div>

            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 text-xs text-slate-400">
                    {t("aiManagement.feedbacks.patientCol", "Người gửi")}
                  </TableHead>
                  <TableHead className="px-4 text-xs text-slate-400">
                    {t("aiManagement.feedbacks.conversationCol", "Hội thoại")}
                  </TableHead>
                  <TableHead className="px-4 text-xs text-slate-400">
                    {t("aiManagement.feedbacks.contentCol", "Nội dung phản hồi")}
                  </TableHead>
                  <TableHead className="px-4 text-xs text-slate-400">
                    {t("aiManagement.feedbacks.helpfulCol", "Hữu ích")}
                  </TableHead>
                  <TableHead className="px-4 text-xs text-slate-400">
                    {t("aiManagement.feedbacks.verifyCol", "Trạng thái")}
                  </TableHead>
                  <TableHead className="px-4 text-xs text-slate-400 text-right">
                    {t("aiManagement.table.actions")}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isFeedbacksLoading ? (
                  Array.from({ length: 4 }).map((_, i) => (
                    <TableRow key={`fb-skel-${i}`}>
                      <TableCell className="px-4"><Skeleton className="h-5 w-24" /></TableCell>
                      <TableCell className="px-4"><Skeleton className="h-5 w-28" /></TableCell>
                      <TableCell className="px-4"><Skeleton className="h-5 w-52" /></TableCell>
                      <TableCell className="px-4"><Skeleton className="h-5 w-12" /></TableCell>
                      <TableCell className="px-4"><Skeleton className="h-5 w-20 rounded-full" /></TableCell>
                      <TableCell className="px-4"><Skeleton className="h-7 w-20 ml-auto" /></TableCell>
                    </TableRow>
                  ))
                ) : displayedFeedbacks.length > 0 ? (
                  displayedFeedbacks.map((fb) => (
                    <TableRow key={fb.id}>
                      <TableCell className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200">
                        <div>
                          <p>{fb.patientName}</p>
                          {fb.patientEmail ? (
                            <p className="text-[11px] font-normal text-slate-400">
                              {fb.patientEmail}
                            </p>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="px-4 py-3 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {fb.aiConversationId}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs leading-relaxed text-slate-700 dark:text-slate-300 max-w-md whitespace-normal break-words">
                        {fb.content}
                      </TableCell>
                      <TableCell className="px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                        <button
                          type="button"
                          disabled={markingHelpfulFeedbackId === fb.id}
                          onClick={() => void handleMarkHelpfulFeedback(fb.id)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 transition cursor-pointer ${
                            fb.isHelpful
                              ? "border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                              : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          }`}
                        >
                          <ThumbsUp
                            className={`h-3 w-3 ${
                              fb.isHelpful
                                ? "fill-current text-blue-600 dark:text-blue-400"
                                : "text-blue-500"
                            }`}
                          />
                          {fb.helpfulCount}
                        </button>
                      </TableCell>
                      <TableCell className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={`text-[11px] ${
                            fb.verified
                              ? "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300"
                              : "border-amber-200 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {fb.verified
                            ? t("aiManagement.feedbacks.verified", "Đã xác minh")
                            : t("aiManagement.feedbacks.unverified", "Chờ xem xét")}
                        </Badge>
                      </TableCell>
                      <TableCell className="px-4 py-3 text-right">
                        {!fb.verified ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={verifyingFeedbackId === fb.id}
                            onClick={() => void handleVerifyFeedback(fb.id)}
                            className="h-7 rounded-lg text-xs cursor-pointer dark:border-slate-700"
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5 text-emerald-500" />
                            {t("aiManagement.feedbacks.verifyBtn", "Xác minh")}
                          </Button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {t("aiManagement.feedbacks.verified", "Đã xác minh")}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="px-4 py-12 text-center text-sm text-slate-500">
                      {t("aiManagement.feedbacks.empty", "Chưa có phản hồi AI nào.")}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>

            <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {t("aiManagement.feedbacks.summary", {
                  page: feedbackPage,
                  totalPages: feedbackData?.totalPages ?? 1,
                  total: feedbackData?.total ?? 0,
                  defaultValue: `Trang ${feedbackPage} / ${feedbackData?.totalPages ?? 1} (${feedbackData?.total ?? 0})`,
                })}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFeedbacksLoading || feedbackPage <= 1}
                  onClick={() => setFeedbackPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={
                    isFeedbacksLoading ||
                    feedbackPage >= (feedbackData?.totalPages ?? 1)
                  }
                  onClick={() =>
                    setFeedbackPage((p) =>
                      Math.min(feedbackData?.totalPages ?? 1, p + 1),
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        <DocumentPreviewModal
          document={activePreviewDoc}
          isOpen={isPreviewOpen}
          onClose={() => {
            setIsPreviewOpen(false);
            setPreviewDoc(null);
          }}
          onRetryIngestion={
            isSuperAdmin ? (doc) => void handleRetryIngestionDoc(doc) : undefined
          }
          onActivate={
            isSuperAdmin ? (doc) => void handleActivateDoc(doc) : undefined
          }
          isProcessing={isProcessing}
        />

        {/* Edit Document Metadata Modal */}
        {editModalDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t("aiManagement.actions.editMeta", "Cập nhật thông tin tài liệu")}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditModalDoc(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.table.docName")}
                </label>
                <input
                  type="text"
                  value={editTitleInput}
                  onChange={(e) => setEditTitleInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.previewModal.validUntil", "Hiệu lực đến")}
                </label>
                <input
                  type="date"
                  value={editValidUntilInput}
                  onChange={(e) => setEditValidUntilInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditModalDoc(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {t("common.cancel", "Hủy")}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleSaveDocMetadata()}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold disabled:opacity-50 cursor-pointer"
                >
                  {t("common.confirm", "Lưu")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Reject Document Modal */}
        {rejectModalDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t("aiManagement.rejectModal.title", "Từ chối tài liệu tri thức")}
                </h3>
                <button
                  type="button"
                  onClick={() => setRejectModalDoc(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  "aiManagement.rejectModal.desc",
                  "Tài liệu bị từ chối sẽ không được xử lý hay kích hoạt vào kho tri thức RAG.",
                )}{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  ({rejectModalDoc.title})
                </span>
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.rejectModal.reasonLabel", "Lý do từ chối")}
                </label>
                <textarea
                  rows={3}
                  value={rejectReasonInput}
                  onChange={(e) => setRejectReasonInput(e.target.value)}
                  placeholder={t(
                    "aiManagement.rejectModal.reasonPlaceholder",
                    "Nhập lý do kiểm duyệt không đạt...",
                  )}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectModalDoc(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {t("common.cancel", "Hủy")}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleConfirmRejectDoc()}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  {t("aiManagement.rejectModal.confirmBtn", "Xác nhận từ chối")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Replace Document Version Modal */}
        {replaceModalDoc && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-indigo-500" />
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {t(
                      "aiManagement.replaceModal.title",
                      "Nộp phiên bản tài liệu mới",
                    )}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReplaceModalDoc(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t("aiManagement.replaceModal.parentLabel", "Bản gốc hiện tại")}:{" "}
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  {replaceModalDoc.title} (v{replaceModalDoc.documentVersion})
                </span>
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.replaceModal.fileLabel", "Tệp phiên bản mới")} *
                </label>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                  <span className="truncate">
                    {replaceFile
                      ? replaceFile.name
                      : t(
                          "aiManagement.replaceModal.chooseFile",
                          "Chọn PDF, DOC, DOCX hoặc TXT...",
                        )}
                  </span>
                  <Upload className="h-4 w-4 shrink-0 text-slate-400" />
                  <input
                    type="file"
                    accept=".pdf,.doc,.docx,.txt"
                    className="hidden"
                    onChange={(e) =>
                      setReplaceFile(e.target.files?.[0] ?? null)
                    }
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.replaceModal.titleLabel", "Tiêu đề phiên bản mới")}
                </label>
                <input
                  type="text"
                  value={replaceTitleInput}
                  onChange={(e) => setReplaceTitleInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.previewModal.validUntil", "Hiệu lực đến")}
                </label>
                <input
                  type="date"
                  value={replaceValidUntilInput}
                  onChange={(e) => setReplaceValidUntilInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReplaceModalDoc(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {t("common.cancel", "Hủy")}
                </button>
                <button
                  type="button"
                  disabled={isProcessing || !replaceFile}
                  onClick={() => void handleConfirmReplaceVersion()}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                >
                  {t("aiManagement.replaceModal.submitBtn", "Nộp phiên bản mới")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Propose PubMed Candidate Modal */}
        {isProposeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t(
                    "aiManagement.candidates.proposeModalTitle",
                    "Đề xuất ứng viên tri thức PubMed",
                  )}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsProposeModalOpen(false)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                {t(
                  "aiManagement.candidates.noAbstractWarning",
                  "Chỉ nhập metadata PubMed công khai (PMID, tiêu đề, link). API không nhận hoặc lưu tóm tắt abstract.",
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.candidates.pmidLabel", "PubMed ID (PMID)")} *
                </label>
                <input
                  type="text"
                  value={proposePmid}
                  onChange={(e) => setProposePmid(e.target.value)}
                  placeholder={t(
                    "aiManagement.candidates.pmidPlaceholder",
                    "Ví dụ: 38291042",
                  )}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.candidates.titleLabel", "Tiêu đề bài báo")} *
                </label>
                <input
                  type="text"
                  value={proposeTitle}
                  onChange={(e) => setProposeTitle(e.target.value)}
                  placeholder={t(
                    "aiManagement.candidates.titlePlaceholder",
                    "Nhập tiêu đề gốc bài báo PubMed...",
                  )}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.candidates.urlLabel", "URL nguồn PubMed")} *
                </label>
                <input
                  type="url"
                  value={proposeUrl}
                  onChange={(e) => setProposeUrl(e.target.value)}
                  placeholder={t(
                    "aiManagement.candidates.urlPlaceholder",
                    "https://pubmed.ncbi.nlm.nih.gov/...",
                  )}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsProposeModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {t("common.cancel", "Hủy")}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleProposeCandidate()}
                  className="px-4 py-2 rounded-xl bg-teal-600 text-white text-xs font-bold hover:bg-teal-700 disabled:opacity-50 cursor-pointer"
                >
                  {t("aiManagement.candidates.proposeBtn", "Đề xuất ứng viên")}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Reject PubMed Candidate Modal */}
        {rejectCandidateTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {t(
                    "aiManagement.candidates.rejectModalTitle",
                    "Từ chối ứng viên PubMed",
                  )}
                </h3>
                <button
                  type="button"
                  onClick={() => setRejectCandidateTarget(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  "aiManagement.candidates.rejectModalDesc",
                  "Ứng viên sẽ không được thăng cấp thành tài liệu tri thức.",
                )}{" "}
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  PMID {rejectCandidateTarget.pmid}
                </span>
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {t("aiManagement.rejectModal.reasonLabel", "Lý do từ chối")}
                </label>
                <textarea
                  rows={3}
                  value={rejectCandidateReason}
                  onChange={(e) => setRejectCandidateReason(e.target.value)}
                  placeholder={t(
                    "aiManagement.rejectModal.reasonPlaceholder",
                    "Nhập lý do kiểm duyệt không đạt...",
                  )}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectCandidateTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {t("common.cancel", "Hủy")}
                </button>
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => void handleConfirmRejectCandidate()}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  {t("aiManagement.rejectModal.confirmBtn", "Xác nhận từ chối")}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
