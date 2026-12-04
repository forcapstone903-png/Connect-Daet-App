// app/(subsystems)/info/admin/moderation/page.js
'use client';

import { Suspense, useState, useEffect, useCallback, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import sanitizeHtml from 'sanitize-html'
import { supabase } from '@/lib/supabase';
import AdminSidebar from '@/app/(subsystems)/info/components/AdminSidebar';
import AdminAvatar from '@/app/(subsystems)/info/components/admin/AdminAvatar';
import { AdminBadge, AdminPageHeader, AdminPageSkeleton, AdminPanelSkeleton } from '@/app/(subsystems)/info/components/admin';
import { Icon } from '@/app/(subsystems)/info/components/Icon';
import { hasAdminAccess } from '@/lib/adminRoles'
import { getStoredSession } from '@/lib/authCookies';
import { normalizeStaffRole } from '@/lib/staffRoles.mjs'
import { notifyToast } from '@/lib/toast.mjs';
import { getTotalSuspensionDays } from '@/lib/suspensionDuration.mjs'
import { sanitizeRichText } from '@/lib/sanitizeRichText'
import SuspensionAppealsQueue from './SuspensionAppealsQueue'

function sanitizeReportedContentPreview(value) {
  return sanitizeHtml(sanitizeRichText(value), {
    allowedTags: ['p', 'h1', 'h2', 'blockquote', 'ul', 'ol', 'li', 'strong', 'em', 'u', 'br', 'figure', 'figcaption', 'img', 'hr'],
    allowedAttributes: { img: ['src', 'alt'] },
    allowedSchemes: ['http', 'https'],
    allowedSchemesByTag: { img: ['http', 'https'] },
  })
}

const isUrgentInquiry = (inquiry) => {
  if (!inquiry?.created_at) return false;
  const cutoff = new Date();
  cutoff.setTime(cutoff.getTime() - 2 * 24 * 60 * 60 * 1000);
  return new Date(inquiry.created_at) < cutoff;
};

const TRUST_ACCOUNT_PAGE_SIZE = 10;
const REPORTS_SUBTABS = ['reports', 'accounts', 'verification', 'appeals', 'policies', 'history']

export default function AdminModerationPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500" role="status">Loading moderation tools...</div>}>
      <AdminModerationPageContent />
    </Suspense>
  )
}

function AdminModerationPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams()
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // State for different moderation sections
  const [pendingPosts, setPendingPosts] = useState([]);
  const [flaggedPosts, setFlaggedPosts] = useState([]);
  const [approvedPosts, setApprovedPosts] = useState([]);
  const [openInquiries, setOpenInquiries] = useState([]);
  const [inProgressInquiries, setInProgressInquiries] = useState([]);
  const [answeredInquiries, setAnsweredInquiries] = useState([]);
  
  // UI State
  const activeTab = pathname === '/info/admin/post-moderation'
    ? 'posts'
    : pathname === '/info/admin/inquiry-forum'
      ? 'inquiries'
      : 'reports';
  const requestedReportsSubtab = searchParams.get('tab')
  const reportsSubtab = REPORTS_SUBTABS.includes(requestedReportsSubtab) ? requestedReportsSubtab : 'reports'
  const [selectedPost, setSelectedPost] = useState(null);
  const [selectedInquiry, setSelectedInquiry] = useState(null);
  const [showPostModal, setShowPostModal] = useState(false);
  const [showInquiryModal, setShowInquiryModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectionModal, setShowRejectionModal] = useState(false);
  const [postToReject, setPostToReject] = useState(null);
  const [filterCategory, setFilterCategory] = useState('all');
  const [inquiryFilter, setInquiryFilter] = useState('all');
  const [stats, setStats] = useState({
    pendingCount: 0,
    flaggedCount: 0,
    openInquiries: 0,
    inProgressInquiries: 0,
    avgResponseTime: null
  });
  const [toastMessage, setToastMessage] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [internalNote, setInternalNote] = useState('');
  const [showInternalNoteModal, setShowInternalNoteModal] = useState(false);
  const [selectedInquiryForNote, setSelectedInquiryForNote] = useState(null);
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedPosts, setSelectedPosts] = useState([]);
  const [blockedUsers, setBlockedUsers] = useState([]);
  const [moderationLog, setModerationLog] = useState([]);
  const [reportQueue, setReportQueue] = useState([]);
  const [previewedReport, setPreviewedReport] = useState(null);
  const [editingReport, setEditingReport] = useState(null);
  const [reportEditValues, setReportEditValues] = useState({});
  const [reportEditReason, setReportEditReason] = useState('');
  const [savingReportEdit, setSavingReportEdit] = useState(false);
  const [appeals, setAppeals] = useState([]);
  const [profanityTerms, setProfanityTerms] = useState([]);
  const [profanityTermsText, setProfanityTermsText] = useState('');
  const [savingProfanityTerms, setSavingProfanityTerms] = useState(false);
  const [autoPublishPolicy, setAutoPublishPolicy] = useState({
    enabled: false,
    minAccountAgeDays: 7,
    minApprovedPosts: 3,
    maxRejectedPosts: 0,
    maxViolations: 0,
    maxRecentSubmissions: 2,
  });
  const [savingAutoPublishPolicy, setSavingAutoPublishPolicy] = useState(false);
  const [verificationApplications, setVerificationApplications] = useState([]);
  const [trustSearch, setTrustSearch] = useState('');
  const [trustAccounts, setTrustAccounts] = useState([]);
  const [trustAccountsLoaded, setTrustAccountsLoaded] = useState(false);
  const [trustPage, setTrustPage] = useState(1);
  const [trustPagination, setTrustPagination] = useState({ page: 1, pageSize: TRUST_ACCOUNT_PAGE_SIZE, total: 0, pageCount: 0 });
  const [trustEdits, setTrustEdits] = useState({});
  const [verificationOverrides, setVerificationOverrides] = useState({});
  const [loadingVerificationApplications, setLoadingVerificationApplications] = useState(false);
  const [loadingTrust, setLoadingTrust] = useState(false);
  const [trustActionId, setTrustActionId] = useState('');
  const [historyUser, setHistoryUser] = useState(null);
  const [postingHistory, setPostingHistory] = useState([]);
  const [loadingPostingHistory, setLoadingPostingHistory] = useState(false);
  const [historyMeta, setHistoryMeta] = useState({ warnings: [], warningCount: 0, activeRestriction: null });
  const [restrictDialog, setRestrictDialog] = useState(null);
  const [liftDialog, setLiftDialog] = useState(null);
  const [liftingRestriction, setLiftingRestriction] = useState(false);
  const [reviewDialog, setReviewDialog] = useState(null);
  const [accountReview, setAccountReview] = useState(null);
  const [loadingAccountReview, setLoadingAccountReview] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [investigationAssessment, setInvestigationAssessment] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [supportingExplanation, setSupportingExplanation] = useState('');
  const [suspensionDurationMonths, setSuspensionDurationMonths] = useState('0');
  const [suspensionDurationDays, setSuspensionDurationDays] = useState('7');
  const openedDeepLinkedReview = useRef(false);
  const isModerator = normalizeStaffRole(user?.role || user?.user_type) === 'moderator';

  useEffect(() => {
    const tab = searchParams.get('tab')
    const destinations = {
      posts: '/info/admin/moderation',
      inquiries: '/info/admin/inquiry-forum',
    }
    if (destinations[tab]) {
      const remainingParams = new URLSearchParams(searchParams.toString())
      remainingParams.delete('tab')
      const query = remainingParams.toString()
      router.replace(`${destinations[tab]}${query ? `?${query}` : ''}`)
    }
  }, [router, searchParams])

  const showToast = useCallback((message, isError = false) => {
    setToastMessage(null);
    notifyToast(message, isError ? 'error' : undefined);
  }, []);

  const loadModerationState = useCallback(async (isActive = () => true) => {
    const response = await fetch('/info/api/admin/moderation', {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load moderation records.');
    if (!isActive()) return;
    setBlockedUsers(result.blockedUsers || []);
    setModerationLog(result.logs || []);
    setReportQueue(result.reports || []);
    setAppeals(result.appeals || []);
    setProfanityTerms(result.profanityTerms || []);
    setProfanityTermsText((result.profanityTerms || []).join('\n'));
    setAutoPublishPolicy(result.autoPublish || {
      enabled: false,
      minAccountAgeDays: 7,
      minApprovedPosts: 3,
      maxRejectedPosts: 0,
      maxViolations: 0,
      maxRecentSubmissions: 2,
    });
  }, []);

  const loadVerificationApplications = useCallback(async () => {
    setLoadingVerificationApplications(true);
    try {
      const response = await fetch('/info/api/admin/verification?view=applications', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load verification applications.');
      setVerificationApplications(result.applications || []);
    } catch (error) {
      showToast(error.message || 'Unable to load verification applications.', true);
    } finally {
      setLoadingVerificationApplications(false);
    }
  }, [showToast]);

  const searchTrustAccounts = useCallback(async (search = trustSearch, requestedPage = trustPage) => {
    const normalizedSearch = search.trim();
    const page = Math.max(1, Number(requestedPage) || 1);
    setLoadingTrust(true);
    try {
      const params = new URLSearchParams({
        view: 'accounts',
        search: normalizedSearch,
        page: String(page),
        pageSize: String(TRUST_ACCOUNT_PAGE_SIZE),
      });
      const response = await fetch(`/info/api/admin/verification?${params.toString()}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to search accounts.');
      setTrustAccounts(result.accounts || []);
      setTrustAccountsLoaded(true);
      setTrustPage(result.pagination?.page || page);
      setTrustPagination(result.pagination || {
        page,
        pageSize: TRUST_ACCOUNT_PAGE_SIZE,
        total: (result.accounts || []).length,
        pageCount: 1,
      });
      setTrustEdits(Object.fromEntries((result.accounts || []).map((account) => [
        account.id,
        {
          isVerified: account.trust?.is_verified === true,
          autoPublishOverride: account.trust?.auto_publish_override === true,
        },
      ])));
    } catch (error) {
      showToast(error.message || 'Unable to search accounts.', true);
    } finally {
      setLoadingTrust(false);
    }
  }, [showToast, trustPage, trustSearch]);

  const reviewVerificationApplication = async (application, decision) => {
    const reviewNotes = window.prompt(
      decision === 'approved' ? 'Optional note for this verification decision:' : 'Reason for declining this application:',
      ''
    );
    if (reviewNotes === null) return;
    if (decision === 'rejected' && !reviewNotes.trim()) {
      showToast('Add a reason before declining an application.', true);
      return;
    }
    const autoPublishOverride = verificationOverrides[application.id] ?? true;
    setTrustActionId(application.id);
    try {
      const response = await fetch('/info/api/admin/verification', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'review-application',
          applicationId: application.id,
          decision,
          reviewNotes,
          autoPublishOverride,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to review this application.');
      showToast(decision === 'approved' ? 'Account verification approved.' : 'Verification application declined.');
      await Promise.all([loadVerificationApplications(), searchTrustAccounts()]);
    } catch (error) {
      showToast(error.message || 'Unable to review this application.', true);
    } finally {
      setTrustActionId('');
    }
  };

  const saveTrustAccount = async (userId) => {
    const trust = trustEdits[userId] || {};
    if (trust.autoPublishOverride && !trust.isVerified) {
      showToast('Trusted auto-publishing requires a verified account.', true);
      return;
    }
    setTrustActionId(userId);
    try {
      const response = await fetch('/info/api/admin/verification', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update-trust',
          userId,
          isVerified: trust.isVerified === true,
          autoPublishOverride: trust.autoPublishOverride === true,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to save account trust settings.');
      showToast('Account trust settings saved.');
      await searchTrustAccounts();
    } catch (error) {
      showToast(error.message || 'Unable to save account trust settings.', true);
    } finally {
      setTrustActionId('');
    }
  };

  const appendModerationLog = async (_actor, action, details, targetType = 'content') => {
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'record-action', label: action, details, targetType }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to save the moderation log.');
      await loadModerationState();
      return true;
    } catch (error) {
      console.error('Moderation audit log save failed:', error);
      return false;
    }
  };

  const blockUser = async (userId, reason = 'Content violation', durationDays = null, banType = 'posting', reportId = null, confirmPermanentBan = false) => {
    if (!userId) return;
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'ban-user', userId, reason, durationDays, banType, reportId, confirmPermanentBan }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to block this user.');
      await loadModerationState();
      showToast(banType === 'suspension'
        ? 'Account suspended for the selected duration.'
        : banType === 'permanent'
          ? 'Permanent account ban applied.'
          : 'User has been blocked from publishing.');
    } catch (error) {
      showToast(error.message || 'Unable to block this user.', true);
    }
  };

  const unblockUser = async (userId, reason, banType) => {
    setLiftingRestriction(true);
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unban-user', userId, reason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to lift this restriction.');
      await loadModerationState();
      const notices = [
        banType === 'suspension'
          ? 'Account suspension lifted; the user can sign in again.'
          : 'Posting ban lifted; the user can publish again.',
        result.emailNotificationSent === false ? 'The in-app notice was saved, but the email could not be sent.' : null,
        result.sessionRevocationWarning,
      ].filter(Boolean);
      showToast(notices.join(' '), result.emailNotificationSent === false || Boolean(result.sessionRevocationWarning));
    } catch (error) {
      showToast(error.message || 'Unable to lift this restriction.', true);
    } finally {
      setLiftingRestriction(false);
    }
  };

  const resolveReport = async (reportId, action = 'resolve-report') => {
    const reason = window.prompt(action === 'reject-report' ? 'Reason for dismissing this report:' : 'Resolution note:', 'Reviewed by a moderator.')?.trim();
    if (!reason) return;
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reportId, reason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to resolve this report.');
      await loadModerationState();
      showToast(action === 'reject-report' ? 'Report dismissed.' : 'Report marked as resolved.');
    } catch (error) {
      showToast(error.message || 'Unable to resolve this report.', true);
    }
  };

  const submitAccountInvestigation = async () => {
    if (!reviewDialog) return;
    const assessment = investigationAssessment.trim();
    const reason = reviewReason.trim();
    const explanation = supportingExplanation.trim();
    if (!assessment) {
      showToast('A written assessment is required.', true);
      return;
    }
    if (!recommendation) {
      showToast('Select a recommendation.', true);
      return;
    }
    if (!reason) {
      showToast('A recommendation reason is required.', true);
      return;
    }
    if (!explanation) {
      showToast('Supporting explanation is required.', true);
      return;
    }
    const recommendedDurationDays = recommendation === 'recommend_temporary_suspension'
      ? getTotalSuspensionDays(suspensionDurationMonths, suspensionDurationDays)
      : null;
    if (recommendation === 'recommend_temporary_suspension' && recommendedDurationDays === null) {
        showToast('Enter a valid duration from 1 to 365 days. Each month is 30 days.', true);
        return;
    }

    try {
      const presetDuration = null;
      const customDuration = recommendedDurationDays;
      const evidenceSnapshot = {
        report: accountReview?.report || null,
        account: accountReview?.account || null,
        reporter: accountReview?.reporter || null,
        violations: accountReview?.violations || [],
        postingHistory: accountReview?.postingHistory || [],
        warnings: accountReview?.warnings || [],
        restrictions: accountReview?.restrictions || [],
        auditHistory: accountReview?.auditHistory || [],
      };
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit-moderator-account-investigation',
          reportId: reviewDialog.id,
          assessment,
          recommendation,
          reason,
          supportingExplanation: explanation,
          suspensionDurationDays: presetDuration,
          customDurationDays: customDuration,
          evidenceSnapshot,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to submit the investigation.');
      await loadModerationState();
      showToast(
        [result.confirmation || 'Investigation submitted. The case is pending Tourism Officer review.', result.notificationLinkWarning]
          .filter(Boolean)
          .join(' '),
        Boolean(result.notificationLinkWarning),
      );
      setReviewDialog(null);
    } catch (error) {
      showToast(error.message || 'Unable to submit the investigation.', true);
    }
  };

  const openAccountReview = useCallback(async (report) => {
    setReviewDialog(report);
    setAccountReview(null);
    setReviewReason('');
    setInvestigationAssessment('');
    setRecommendation('');
    setSupportingExplanation('');
    setSuspensionDurationMonths('0');
    setSuspensionDurationDays('');
    setLoadingAccountReview(true);
    try {
      const response = await fetch(`/info/api/admin/moderation?reviewReportId=${encodeURIComponent(report.id)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load account review details.');
      setAccountReview(result.review);
      setReviewReason(result.review.report.moderation_notes || result.review.report.resolution?.replace(/^Moderator recommendation:[^.]*\.?\s*/i, '') || '');
    } catch (error) {
      showToast(error.message || 'Unable to load account review details.', true);
      setReviewDialog(null);
    } finally {
      setLoadingAccountReview(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (loading || openedDeepLinkedReview.current) return;
    const reportId = new URLSearchParams(window.location.search).get('reviewReportId');
    if (!reportId) return;
    openedDeepLinkedReview.current = true;
    const report = reportQueue.find((item) => item.id === reportId);
    if (report) {
      const timeoutId = window.setTimeout(() => openAccountReview(report), 0);
      return () => window.clearTimeout(timeoutId);
    } else if (reportQueue.length) {
      const timeoutId = window.setTimeout(
        () => showToast('The escalated report is no longer available for review.', true),
        0,
      );
      return () => window.clearTimeout(timeoutId);
    }
  }, [loading, openAccountReview, reportQueue, showToast]);

  const warnUser = async (userId, reportId = null) => {
    const reason = window.prompt('Warning to send to this user:')?.trim();
    if (!reason) return;
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'warn-user', userId, reason, reportId }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to send this warning.');
      await loadModerationState();
      showToast('Warning sent to the user.');
    } catch (error) {
      showToast(error.message || 'Unable to send this warning.', true);
    }
  };

  const moderateReportedContent = async (report, disposition) => {
    const isBlogUnpublish = disposition === 'hide' && report.reported_item_table === 'info_blogs';
    const actionLabel = disposition === 'hide'
      ? isBlogUnpublish ? 'Unpublish' : 'Hide'
      : 'Delete';
    if (!window.confirm(`${actionLabel} this reported content?`)) return;
    const promptedReason = window.prompt(
      isBlogUnpublish ? 'Optional comment about why this blog is being unpublished:' : `${actionLabel} reason:`,
    );
    if (promptedReason === null) return;
    const reason = promptedReason.trim();
    if (!reason && !isBlogUnpublish) return;
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'moderate-content', reportId: report.id, disposition, reason }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || `Unable to ${actionLabel.toLowerCase()} this content.`);
      await loadModerationState();
      const successMessage = isBlogUnpublish
        ? 'Blog unpublished and report resolved.'
        : `Content ${disposition === 'hide' ? 'hidden' : 'deleted'} and report resolved.`;
      const warnings = [result.notificationWarning, result.mediaCleanupWarning].filter(Boolean)
      showToast(warnings.join(' ') || successMessage, warnings.length > 0);
    } catch (error) {
      showToast(error.message || `Unable to ${actionLabel.toLowerCase()} this content.`, true);
    }
  };

  const reviewSubmission = async (submission, decision) => {
    const reason = window.prompt(
      decision === 'approve' ? 'Approval note:' : 'Reason for rejecting this submission:'
    )?.trim();
    if (!reason) return;
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'review-submission',
          submissionId: submission.id,
          tableName: submission.table,
          decision,
          reason,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to review this submission.');
      await loadModerationState();
      await fetchModerationData();
      showToast(decision === 'approve' ? 'Submission approved.' : 'Submission rejected.');
    } catch (error) {
      showToast(error.message || 'Unable to review this submission.', true);
    }
  };

  const openReportedContentEditor = (report) => {
    setEditingReport(report);
    setReportEditValues({ ...report.reportedContent.editable });
    setReportEditReason('');
  };

  const saveReportedContentEdit = async () => {
    if (!editingReport || !reportEditReason.trim()) {
      showToast('Add a reason for the edit before saving.', true);
      return;
    }
    setSavingReportEdit(true);
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'edit-reported-content',
          reportId: editingReport.id,
          edits: reportEditValues,
          reason: reportEditReason.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to edit this content.');
      setEditingReport(null);
      await loadModerationState();
      await fetchModerationData();
      showToast(result.notificationWarning || 'Content updated and report resolved.', Boolean(result.notificationWarning));
    } catch (error) {
      showToast(error.message || 'Unable to edit this content.', true);
    } finally {
      setSavingReportEdit(false);
    }
  };

  const reviewAppeal = async (appeal, decision) => {
    const prompts = {
      start_review: 'Add a note to start reviewing this appeal:',
      approve: 'Reason for approving this appeal:',
      reject: 'Reason for rejecting this appeal:',
      reduce_suspension: 'Reason for reducing the suspension duration:',
      request_more_information: 'Instructions describing the additional information required:',
    };
    const reason = window.prompt(prompts[decision] || 'Provide the review reason:')?.trim();
    if (!reason) return;
    let durationDays;
    if (decision === 'reduce_suspension') {
      const input = window.prompt('New suspension duration in days (1-365):')?.trim();
      if (!input) return;
      durationDays = Number(input);
      if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365) {
        showToast('Enter a whole number between 1 and 365 days.', true);
        return;
      }
    }
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'review-appeal', appealId: appeal.id, decision, reason, durationDays }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to review this appeal.');
      await loadModerationState();
      const messages = {
        start_review: 'Appeal moved to Under Review.',
        approve: `Appeal approved. Current account status: ${String(result.appeal?.new_status || 'updated').toUpperCase()}.`,
        reject: 'Appeal rejected; the existing restriction remains in effect.',
        reduce_suspension: 'Suspension duration reduced and the updated expiration was saved.',
        request_more_information: 'Additional information requested from the account holder.',
      };
      const warnings = [result.emailQueued === false ? 'The user email could not be queued.' : null, result.sessionRevocationWarning].filter(Boolean);
      showToast([messages[decision] || 'Appeal review saved.', ...warnings].join(' '), warnings.length > 0);
    } catch (error) {
      showToast(error.message || 'Unable to review this appeal.', true);
    }
  };

  const saveProfanityTerms = async () => {
    const terms = profanityTermsText.split(/\r?\n/).map((term) => term.trim()).filter(Boolean);
    setSavingProfanityTerms(true);
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-profanity-terms', terms }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to save the word filter.');
      setProfanityTerms(result.profanityTerms || []);
      setProfanityTermsText((result.profanityTerms || []).join('\n'));
      showToast('Profanity filter saved.');
    } catch (error) {
      showToast(error.message || 'Unable to save the word filter.', true);
    } finally {
      setSavingProfanityTerms(false);
    }
  };

  const saveAutoPublishPolicy = async () => {
    setSavingAutoPublishPolicy(true);
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save-auto-publish-policy', policy: autoPublishPolicy }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to save auto-publishing requirements.');
      setAutoPublishPolicy(result.autoPublish);
      showToast('Auto-publishing requirements saved.');
    } catch (error) {
      showToast(error.message || 'Unable to save auto-publishing requirements.', true);
    } finally {
      setSavingAutoPublishPolicy(false);
    }
  };

  const showPostingHistory = async (person) => {
    if (!person?.id) return;
    setHistoryUser(person);
    setPostingHistory([]);
    setHistoryMeta({ warnings: [], warningCount: 0, activeRestriction: null });
    setLoadingPostingHistory(true);
    try {
      const response = await fetch(`/info/api/admin/moderation?userId=${encodeURIComponent(person.id)}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Unable to load posting history.');
      setPostingHistory(result.postingHistory || []);
      setHistoryMeta({
        warnings: result.warnings || [],
        warningCount: result.warningCount || 0,
        activeRestriction: result.activeRestriction || null,
      });
    } catch (error) {
      showToast(error.message || 'Unable to load posting history.', true);
      setHistoryUser(null);
    } finally {
      setLoadingPostingHistory(false);
    }
  };

  const calculateAvgResponseTime = (answeredInquiries) => {
    if (!answeredInquiries.length) return null;
    let totalMinutes = 0;
    let count = 0;
    answeredInquiries.forEach(inquiry => {
      if (inquiry.created_at && inquiry.responded_at) {
        const created = new Date(inquiry.created_at);
        const responded = new Date(inquiry.responded_at);
        const diffMinutes = (responded - created) / (1000 * 60);
        totalMinutes += diffMinutes;
        count++;
      }
    });
    if (count === 0) return null;
    const avgMinutes = Math.round(totalMinutes / count);
    if (avgMinutes < 60) return `${avgMinutes} minutes`;
    if (avgMinutes < 1440) return `${Math.round(avgMinutes / 60)} hours`;
    return `${Math.round(avgMinutes / 1440)} days`;
  };

  const fetchModerationData = useCallback(async (isActive = () => true) => {
    try {
      // Fetch pending posts
      const { data: pending, error: pendingErr } = await supabase
        .from('info_user_posts')
        .select(`
          *,
          user:user_id (full_name, profile_image_url)
        `)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      
      if (pendingErr) throw pendingErr;
      if (!isActive()) return;
      setPendingPosts(pending || []);
      
      // Fetch flagged posts
      const { data: flagged, error: flaggedErr } = await supabase
        .from('info_user_posts')
        .select(`
          *,
          user:user_id (full_name, profile_image_url)
        `)
        .eq('status', 'flagged')
        .order('created_at', { ascending: false });
      
      if (flaggedErr) throw flaggedErr;
      if (!isActive()) return;
      setFlaggedPosts(flagged || []);
      
      // Fetch approved/recent posts (last 30 days)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      
      const { data: approved, error: approvedErr } = await supabase
        .from('info_user_posts')
        .select(`
          *,
          user:user_id (full_name, profile_image_url)
        `)
        .eq('status', 'published')
        .gte('created_at', thirtyDaysAgo.toISOString())
        .order('created_at', { ascending: false })
        .limit(50);
      
      if (approvedErr) throw approvedErr;
      if (!isActive()) return;
      setApprovedPosts(approved || []);

      const currentSession = getStoredSession();
      const currentRole = currentSession ? JSON.parse(currentSession).role : '';
      if (currentRole === 'moderator') {
        if (!isActive()) return;
        setStats({
          pendingCount: pending?.length || 0,
          flaggedCount: flagged?.length || 0,
          openInquiries: 0,
          inProgressInquiries: 0,
          avgResponseTime: null,
        });
        return;
      }
      
      // Fetch open inquiries
      const { data: open, error: openErr } = await supabase
        .from('info_inquiries')
        .select(`
          *,
          user:user_id (full_name, profile_image_url)
        `)
        .eq('status', 'open')
        .order('created_at', { ascending: false });
      
      if (openErr) throw openErr;
      if (!isActive()) return;
      setOpenInquiries(open || []);
      
      // Fetch in-progress inquiries
      const { data: inProgress, error: inProgressErr } = await supabase
        .from('info_inquiries')
        .select(`
          *,
          user:user_id (full_name, profile_image_url)
        `)
        .eq('status', 'in_progress')
        .order('updated_at', { ascending: false });
      
      if (inProgressErr) throw inProgressErr;
      if (!isActive()) return;
      setInProgressInquiries(inProgress || []);
      
      // Fetch answered inquiries (last 30 days)
      const { data: answered, error: answeredErr } = await supabase
        .from('info_inquiries')
        .select(`
          *,
          user:user_id (full_name, profile_image_url)
        `)
        .eq('status', 'answered')
        .gte('created_at', thirtyDaysAgo.toISOString())
        .order('responded_at', { ascending: false })
        .limit(50);
      
      if (answeredErr) throw answeredErr;
      if (!isActive()) return;
      setAnsweredInquiries(answered || []);
      
      // Calculate stats
      if (!isActive()) return;
      setStats({
        pendingCount: pending?.length || 0,
        flaggedCount: flagged?.length || 0,
        openInquiries: open?.length || 0,
        inProgressInquiries: inProgress?.length || 0,
        avgResponseTime: calculateAvgResponseTime(answered || [])
      });

    } catch (err) {
      console.error('Error fetching moderation data:', err);
      if (isActive()) showToast('Failed to load moderation data', true);
    }
  }, [showToast]);

  // Fetch moderation data
  useEffect(() => {
    let active = true;
    const checkAuth = async () => {
      const session = getStoredSession();
      if (!session) {
        if (active) router.push('/info/login');
        return;
      }
      const userData = JSON.parse(session);
      if (!hasAdminAccess(userData.role)) {
        if (active) router.push('/info/admin/dashboard');
        return;
      }
      if (!active) return;
      setUser(userData);
      try {
        await Promise.all([
          loadModerationState(() => active),
          fetchModerationData(() => active),
        ]);
      } catch (error) {
        console.error('Moderation data load failed:', error);
        if (active) showToast(error.message || 'Failed to load moderation data.', true);
      } finally {
        if (active) setLoading(false);
      }
    };
    checkAuth();
    return () => {
      active = false;
    };
  }, [fetchModerationData, loadModerationState, router, showToast]);

  // Approve a post
  const handleApprovePost = async (post) => {
    setProcessing(true);
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'review-submission',
          submissionId: post.id,
          tableName: 'info_user_posts',
          decision: 'approve',
          reason: 'Approved by moderator.',
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'This post could not be approved.');
      showToast(`Post "${post.title}" approved.`);
      await loadModerationState();
      await fetchModerationData();
    } catch (err) {
      console.error('Error approving post:', err);
      showToast(err.message || 'Failed to approve post.', true);
    } finally {
      setProcessing(false);
    }
  };

  // Reject a post with reason
  const handleRejectPost = async () => {
    if (!postToReject) return;
    if (!rejectionReason.trim()) {
      showToast('Please provide a rejection reason', true);
      return;
    }
    
    setProcessing(true);
    try {
      const response = await fetch('/info/api/admin/moderation', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'review-submission',
          submissionId: postToReject.id,
          tableName: 'info_user_posts',
          decision: 'reject',
          reason: rejectionReason.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'This post could not be rejected.');
      showToast(`Post "${postToReject.title}" rejected.`);
      setShowRejectionModal(false);
      setRejectionReason('');
      setPostToReject(null);
      await loadModerationState();
      await fetchModerationData();
    } catch (err) {
      console.error('Error rejecting post:', err);
      showToast(err.message || 'Failed to reject post.', true);
    } finally {
      setProcessing(false);
    }
  };

  // Flag a post for review (from admin)
  const handleFlagPost = async (post) => {
    setProcessing(true);
    try {
      const { error } = await supabase
        .from('info_user_posts')
        .update({
          status: 'flagged',
          moderated_by: user?.id,
          moderated_at: new Date(),
          moderation_notes: 'Flagged by moderator for review'
        })
        .eq('id', post.id);
      
      if (error) throw error;
      
      const logged = await appendModerationLog(user?.full_name || 'Admin', 'Flag Content', `Flagged post for review: ${post.title}`, 'content');
      showToast(logged
        ? 'Post flagged for review.'
        : 'Post flagged, but its moderation log could not be saved.',
      !logged);
      await fetchModerationData();
    } catch (err) {
      console.error('Error flagging post:', err);
      showToast('Failed to flag post', true);
    } finally {
      setProcessing(false);
    }
  };

  // Bulk approve posts
  const handleBulkApprove = async () => {
    if (selectedPosts.length === 0) {
      showToast('No posts selected', true);
      return;
    }
    
    setProcessing(true);
    try {
      let approvedCount = 0;
      for (const submissionId of selectedPosts) {
        const response = await fetch('/info/api/admin/moderation', {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'review-submission',
            submissionId,
            tableName: 'info_user_posts',
            decision: 'approve',
            reason: 'Bulk approved by moderator.',
          }),
        });
        const result = await response.json();
        if (response.ok && result.success) approvedCount += 1;
      }
      if (approvedCount !== selectedPosts.length) {
        await loadModerationState();
        await fetchModerationData();
        setSelectedPosts([]);
        setBulkSelectMode(false);
        showToast(`Approved ${approvedCount} of ${selectedPosts.length} selected posts. The remaining posts may no longer be pending.`, true);
        return;
      }

      showToast(`${approvedCount} posts approved.`, false);
      setSelectedPosts([]);
      setBulkSelectMode(false);
      await loadModerationState();
      await fetchModerationData();
    } catch (err) {
      console.error('Error bulk approving:', err);
      showToast('Failed to bulk approve posts', true);
    } finally {
      setProcessing(false);
    }
  };

  // Create notification
  const createNotification = async (userId, title, message, type = 'info') => {
    try {
      await supabase
        .from('info_notifications')
        .insert({
          user_id: userId,
          title,
          message,
          type
        });
    } catch (err) {
      console.error('Error creating notification:', err);
    }
  };

  // Assign inquiry to staff member
  const handleAssignInquiry = async (inquiryId, staffId) => {
    setProcessing(true);
    try {
      const { error } = await supabase
        .from('info_inquiries')
        .update({
          assigned_to: staffId,
          status: 'in_progress',
          updated_at: new Date()
        })
        .eq('id', inquiryId);
      
      if (error) throw error;
      
      showToast('Inquiry assigned successfully', false);
      await fetchModerationData();
    } catch (err) {
      console.error('Error assigning inquiry:', err);
      showToast('Failed to assign inquiry', true);
    } finally {
      setProcessing(false);
    }
  };

  // Reply to inquiry
  const handleReplyToInquiry = async () => {
    if (!selectedInquiry) return;
    if (!replyText.trim()) {
      showToast('Please enter a reply', true);
      return;
    }
    
    setProcessing(true);
    try {
      const { error } = await supabase
        .from('info_inquiries')
        .update({
          admin_response: replyText,
          status: 'answered',
          responded_by: user?.id,
          responded_at: new Date(),
          updated_at: new Date()
        })
        .eq('id', selectedInquiry.id);
      
      if (error) throw error;
      
      // Notify user
      await createNotification(
        selectedInquiry.user_id,
        'Your Inquiry Has Been Answered',
        `Response to: ${selectedInquiry.title}`,
        'success'
      );
      
      showToast('Reply sent successfully!', false);
      setReplyText('');
      setShowInquiryModal(false);
      setSelectedInquiry(null);
      await fetchModerationData();
    } catch (err) {
      console.error('Error replying to inquiry:', err);
      showToast('Failed to send reply', true);
    } finally {
      setProcessing(false);
    }
  };

  // Add internal note to inquiry
  const handleAddInternalNote = async () => {
    if (!selectedInquiryForNote) return;
    if (!internalNote.trim()) {
      showToast('Please enter a note', true);
      return;
    }
    
    setProcessing(true);
    try {
      const { data: existingNotes } = await supabase
        .from('info_inquiries')
        .select('internal_notes')
        .eq('id', selectedInquiryForNote.id)
        .single();
      
      const currentNotes = existingNotes?.internal_notes || [];
      const updatedNotes = [...currentNotes, {
        note: internalNote,
        created_by: user?.full_name || user?.user_name,
        created_at: new Date()
      }];
      
      const { error } = await supabase
        .from('info_inquiries')
        .update({
          internal_notes: updatedNotes,
          updated_at: new Date()
        })
        .eq('id', selectedInquiryForNote.id);
      
      if (error) throw error;
      
      showToast('Internal note added', false);
      setInternalNote('');
      setShowInternalNoteModal(false);
      setSelectedInquiryForNote(null);
      await fetchModerationData();
    } catch (err) {
      console.error('Error adding note:', err);
      showToast('Failed to add note', true);
    } finally {
      setProcessing(false);
    }
  };

  // Mark inquiry as resolved/closed
  const handleCloseInquiry = async (inquiry) => {
    setProcessing(true);
    try {
      const { error } = await supabase
        .from('info_inquiries')
        .update({
          status: 'closed',
          updated_at: new Date()
        })
        .eq('id', inquiry.id);
      
      if (error) throw error;
      
      showToast('Inquiry closed', false);
      await fetchModerationData();
    } catch (err) {
      console.error('Error closing inquiry:', err);
      showToast('Failed to close inquiry', true);
    } finally {
      setProcessing(false);
    }
  };

  // Get filtered posts based on category
  const getFilteredPosts = (posts) => {
    if (filterCategory === 'all') return posts;
    return posts.filter(post => post.post_type === filterCategory);
  };

  // Get filtered inquiries
  const getFilteredInquiries = (inquiries) => {
    if (inquiryFilter === 'all') return inquiries;
    return inquiries.filter(inq => inq.category === inquiryFilter);
  };

  const getPostTypeIcon = (type) => {
    const icons = {
      'general': 'note',
      'review': 'star',
      'question': 'question',
      'tip': 'idea',
      'photo_share': 'photo'
    };
    return icons[type] || 'file';
  };

  const getUrgencyColor = (inquiry) => {
    if (!inquiry.created_at) return '';
    const createdDate = new Date(inquiry.created_at);
    const now = new Date();
    const daysDiff = (now - createdDate) / (1000 * 60 * 60 * 24);
    if (daysDiff > 5) return 'bg-red-50 border-red-200';
    if (daysDiff > 2) return 'bg-yellow-50 border-yellow-200';
    return '';
  };

  const openAppealsCount = appeals.filter((appeal) => (
    ['pending', 'under_review', 'more_information_required'].includes(appeal.status)
  )).length;
  const reportsSections = [
    { id: 'reports', label: 'Open reports', count: reportQueue.length },
    { id: 'accounts', label: 'Restricted accounts', count: blockedUsers.length },
    { id: 'verification', label: 'Trust & verification', count: verificationApplications.length },
    { id: 'appeals', label: 'Appeals', count: openAppealsCount },
    { id: 'policies', label: 'Safety policies' },
    { id: 'history', label: 'History', count: moderationLog.length },
  ];
  const activeReviewReport = accountReview?.report || reviewDialog;
  const isAccountInvestigationReview = activeReviewReport?.reported_item_table === 'info_users'
    && activeReviewReport?.reported_item_id === activeReviewReport?.reported_user_id;

  if (loading) {
    return <AdminPageSkeleton variant="dashboard" />;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <AdminSidebar user={user} roleLabel="Content Moderator" />

      {/* Main Content */}
      <div style={{ marginLeft: 'var(--admin-sidebar-width)' }} className="admin-page">
        <AdminPageHeader
          eyebrow="Trust & safety"
          title={activeTab === 'posts'
            ? 'Community Posts'
            : activeTab === 'inquiries'
              ? 'Inquiries'
              : 'Reports & Restrictions'}
          description={activeTab === 'posts'
            ? 'Review pending and flagged posts submitted by community members.'
            : activeTab === 'inquiries'
              ? 'Respond to open and in-progress community inquiries.'
              : 'Process reports, restrictions, appeals, safety rules, and moderation history.'}
          icon="moderation"
          meta={
            <>
              {activeTab === 'posts' && (
                <>
                  <AdminBadge tone="warning">Pending posts {stats.pendingCount}</AdminBadge>
                  <AdminBadge tone="danger">Flagged posts {stats.flaggedCount}</AdminBadge>
                </>
              )}
              {activeTab === 'inquiries' && (
                <>
                  <AdminBadge tone="info">Open inquiries {stats.openInquiries}</AdminBadge>
                  <AdminBadge tone="success">Avg response {stats.avgResponseTime || 'N/A'}</AdminBadge>
                </>
              )}
              {activeTab === 'reports' && (
                <>
                  <AdminBadge tone="warning">Open reports {reportQueue.length}</AdminBadge>
                  <AdminBadge tone="danger">Restricted accounts {blockedUsers.length}</AdminBadge>
                  <AdminBadge tone="success">Open appeals {openAppealsCount}</AdminBadge>
                </>
              )}
            </>
          }
        />

        {/* POST MODERATION SECTION */}
        {activeTab === 'posts' && (
          <div className="space-y-6">
            {/* Bulk Actions Bar */}
            {bulkSelectMode && (
              <div className="bg-blue-50 rounded-2xl p-4 border border-blue-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-blue-800">
                    {selectedPosts.length} post(s) selected
                  </span>
                  <button
                    onClick={handleBulkApprove}
                    disabled={processing || selectedPosts.length === 0}
                    className="px-4 py-2 bg-green-600 text-white rounded-full text-sm hover:bg-green-700 disabled:opacity-50"
                  >
                    Approve Selected
                  </button>
                  <button
                    onClick={() => {
                      setSelectedPosts([]);
                      setBulkSelectMode(false);
                    }}
                    className="px-4 py-2 border border-gray-300 rounded-full text-sm hover:bg-white"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Filter Bar */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm text-gray-500">Filter by type:</span>
                  <select
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="px-3 py-1.5 border border-gray-300 rounded-full text-sm focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="all">All Types</option>
                    <option value="general">General Posts</option>
                    <option value="review">Reviews</option>
                    <option value="question">Questions</option>
                    <option value="tip">Tips</option>
                    <option value="photo_share">Photo Shares</option>
                  </select>
                </div>
                {!bulkSelectMode && pendingPosts.length > 0 && (
                  <button
                    onClick={() => setBulkSelectMode(true)}
                    className="px-4 py-1.5 border border-blue-600 text-blue-600 rounded-full text-sm hover:bg-blue-50"
                  >
                    Bulk Approve Mode
                  </button>
                )}
              </div>
            </div>

            {/* Pending Posts Queue */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-gray-200 bg-gray-50">
                  <h2 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                  Pending Approval
                  <span className="text-sm font-normal text-gray-500">({getFilteredPosts(pendingPosts).length} items)</span>
                </h2>
              </div>
              
              <div className="divide-y divide-gray-100">
                {getFilteredPosts(pendingPosts).length > 0 ? (
                  getFilteredPosts(pendingPosts).map((post) => (
                    <div key={post.id} className="p-4 hover:bg-gray-50 transition-colors">
                      <div className="flex flex-wrap items-start gap-4">
                        {/* Checkbox for bulk select */}
                        {bulkSelectMode && (
                          <input
                            type="checkbox"
                            checked={selectedPosts.includes(post.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedPosts([...selectedPosts, post.id]);
                              } else {
                                setSelectedPosts(selectedPosts.filter(id => id !== post.id));
                              }
                            }}
                            className="mt-1 w-4 h-4 text-blue-600 rounded"
                          />
                        )}
                        
                        {/* Avatar */}
                        <div className="w-10 h-10 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                          {post.user?.full_name?.charAt(0) || post.user?.email?.charAt(0) || 'U'}
                        </div>
                        
                        {/* Content */}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-medium text-gray-900">{post.user?.full_name || post.user?.email}</span>
                            <span className="text-xs text-gray-400">{new Date(post.created_at).toLocaleString()}</span>
                            <span className="text-xs px-2 py-0.5 bg-gray-100 rounded-full flex items-center gap-1">
                              {getPostTypeIcon(post.post_type)} {post.post_type}
                            </span>
                            {post.category && (
                              <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">
                                #{post.category}
                              </span>
                            )}
                          </div>
                          <h3 className="font-semibold text-gray-800 mb-1">{post.title}</h3>
                          <p className="text-gray-600 text-sm mb-2 line-clamp-2">{post.content}</p>
                          {post.images && post.images.length > 0 && (
                            <div className="flex gap-2 mb-3">
                              {post.images.slice(0, 3).map((img, idx) => (
                                <div key={idx} className="w-16 h-16 bg-gray-100 rounded-lg flex items-center justify-center text-sm text-gray-600">
                                  Image
                                </div>
                              ))}
                              {post.images.length > 3 && (
                                <div className="w-16 h-16 bg-gray-100 rounded-lg flex items-center justify-center text-sm text-gray-500">
                                  +{post.images.length - 3}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <div className="flex w-full flex-wrap gap-2 xl:w-auto xl:justify-end xl:self-center">
                          <button
                            onClick={() => handleApprovePost(post)}
                            disabled={processing}
                            className="px-3 py-1.5 bg-green-600 text-white rounded-full text-xs hover:bg-green-700 disabled:opacity-50 flex items-center gap-1"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => {
                              setPostToReject(post);
                              setShowRejectionModal(true);
                            }}
                            disabled={processing}
                            className="px-3 py-1.5 bg-red-600 text-white rounded-full text-xs hover:bg-red-700 disabled:opacity-50 flex items-center gap-1"
                          >
                            Reject
                          </button>
                          <button
                            onClick={() => {
                              setSelectedPost(post);
                              setShowPostModal(true);
                            }}
                            className="px-3 py-1.5 border border-gray-300 rounded-full text-xs hover:bg-gray-50"
                          >
                            View Details
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center">
                    <div className="text-5xl mb-3">Success</div>
                    <p className="text-gray-500">No pending posts to review</p>
                    <p className="text-sm text-gray-400">All user content has been moderated</p>
                  </div>
                )}
              </div>
            </div>

            {/* Flagged Posts Section */}
            {flaggedPosts.length > 0 && (
              <div id="flagged-posts" className="bg-white rounded-2xl shadow-sm border border-red-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-red-200 bg-red-50">
                    <h2 className="text-lg font-semibold text-red-800 flex items-center gap-2">
                    Flagged for Review
                    <span className="text-sm font-normal text-red-600">({flaggedPosts.length} items)</span>
                  </h2>
                </div>
                
                <div className="divide-y divide-gray-100">
                  {flaggedPosts.map((post) => (
                    <div key={post.id} className="p-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 bg-gradient-to-br from-red-400 to-red-600 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                          {post.user?.full_name?.charAt(0) || 'U'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-medium text-gray-900">{post.user?.full_name || post.user?.email}</span>
                            <span className="text-xs text-gray-400">{new Date(post.created_at).toLocaleString()}</span>
                            <span className="text-xs px-2 py-0.5 bg-red-100 text-red-700 rounded-full">Flagged</span>
                          </div>
                          <h3 className="font-semibold text-gray-800 mb-1">{post.title}</h3>
                          <p className="text-gray-600 text-sm mb-2">{post.content}</p>
                          <div className="flex gap-2 mt-2">
                            <button
                              onClick={() => handleApprovePost(post)}
                              className="px-3 py-1.5 bg-green-600 text-white rounded-full text-xs"
                            >
                              Approve & Remove Flag
                            </button>
                            <button
                              onClick={() => {
                                setPostToReject(post);
                                setShowRejectionModal(true);
                              }}
                              className="px-3 py-1.5 bg-red-600 text-white rounded-full text-xs"
                            >
                              Delete Post
                            </button>
                            <button
                              onClick={() => {
                                setSelectedPost(post);
                                setShowPostModal(true);
                              }}
                              className="px-3 py-1.5 border border-gray-300 rounded-full text-xs"
                            >
                              View Details
                            </button>
                          </div>
                          {post.moderation_notes && (
                            <p className="text-xs text-gray-400 mt-2">Note: {post.moderation_notes}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recently Approved Posts */}
            {approvedPosts.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-200 bg-gray-50">
                  <h2 className="text-lg font-semibold text-gray-800">Recently Approved (Last 30 Days)</h2>
                </div>
                <div className="divide-y divide-gray-100 max-h-96 overflow-y-auto">
                  {approvedPosts.slice(0, 10).map((post) => (
                    <div key={post.id} className="p-3 hover:bg-gray-50">
                      <div className="flex min-w-0 items-center gap-3">
                        <AdminBadge tone="success" className="shrink-0">Approved</AdminBadge>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-gray-800 text-sm truncate">{post.title}</p>
                          <p className="text-xs text-gray-400">
                            By {post.user?.full_name || 'User'} • {new Date(post.created_at).toLocaleDateString()}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            setSelectedPost(post);
                            setShowPostModal(true);
                          }}
                          className="shrink-0 text-xs text-blue-600"
                        >
                          View
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
              <div className="flex min-w-max border-b border-gray-200" role="tablist" aria-label="Reports and restrictions sections">
                {reportsSections.map((section) => {
                  const selected = reportsSubtab === section.id;
                  return (
                    <button
                      key={section.id}
                      id={`reports-tab-${section.id}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls="reports-section-panel"
                      onClick={() => {
                        const nextParams = new URLSearchParams(searchParams.toString())
                        if (section.id === 'reports') nextParams.delete('tab')
                        else nextParams.set('tab', section.id)
                        const query = nextParams.toString()
                        router.replace(`${pathname}${query ? `?${query}` : ''}`, { scroll: false })
                        if (section.id === 'verification') {
                          loadVerificationApplications();
                          searchTrustAccounts('', 1);
                        }
                      }}
                      className={`inline-flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                        selected
                          ? 'border-blue-600 text-blue-700'
                          : 'border-transparent text-gray-500 hover:text-gray-800'
                      }`}
                    >
                      {section.label}
                      {section.count > 0 && (
                        <span className={`rounded-full px-2 py-0.5 text-xs ${
                          selected ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-600'
                        }`}>
                          {section.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              id="reports-section-panel"
              role="tabpanel"
              aria-labelledby={`reports-tab-${reportsSubtab}`}
              className="space-y-6"
            >
            {reportsSubtab === 'policies' && (
              <>
            <section className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-800">Low-risk auto-publishing</h2>
              <p className="mt-1 text-sm text-gray-500">
                This policy covers Stories, Community posts, and Forum topics. An account must be verified with Trusted auto-publishing enabled, and each submission must pass the active policy and safety checks. Missing checks, flags, reports, or unmet requirements keep submissions unpublished for review.
              </p>
              <details className="mt-3 rounded-xl border border-sky-100 bg-sky-50 p-3 text-sm text-slate-700">
                <summary className="cursor-pointer font-semibold">Auto-publishing eligibility requirements</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>The site auto-publishing policy is enabled and the submission is low risk (score below 30) with no critical signals.</li>
                  <li>All content and media checks must complete and pass; flagged or unscannable media requires review.</li>
                  <li>There must be no valid reports, and the account must stay within the configured rejection, violation, and recent-post limits.</li>
                  <li>Verified + Trusted auto-publishing bypasses only minimum account-age and previously-approved-post thresholds; it does not bypass safety or report checks.</li>
                </ul>
              </details>
              <label className="mt-4 flex items-start gap-3 text-sm font-medium text-gray-700">
                <input
                  type="checkbox"
                  checked={autoPublishPolicy.enabled}
                  onChange={(event) => setAutoPublishPolicy((current) => ({ ...current, enabled: event.target.checked }))}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600"
                />
                Enable auto-publishing for eligible low-risk submissions
              </label>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  ['minAccountAgeDays', 'Minimum account age (days)'],
                  ['minApprovedPosts', 'Minimum previously approved posts'],
                  ['maxRejectedPosts', 'Maximum previous rejections'],
                  ['maxViolations', 'Maximum moderation violations'],
                  ['maxRecentSubmissions', 'Maximum posts in the last 10 minutes'],
                ].map(([field, label]) => (
                  <label key={field} className="text-xs font-semibold text-gray-600">
                    {label}
                    <input
                      type="number"
                      min="0"
                      max={field === 'minAccountAgeDays' ? '3650' : field === 'maxRecentSubmissions' ? '100' : '10000'}
                      value={autoPublishPolicy[field]}
                      onChange={(event) => setAutoPublishPolicy((current) => ({
                        ...current,
                        [field]: event.target.value === '' ? '' : Number(event.target.value),
                      }))}
                      className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm text-gray-800 outline-none focus:border-blue-400"
                    />
                  </label>
                ))}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={saveAutoPublishPolicy}
                  disabled={savingAutoPublishPolicy}
                  className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingAutoPublishPolicy ? 'Saving...' : 'Save auto-publishing policy'}
                </button>
              </div>
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-800">Profanity filter</h2>
              <p className="mt-1 text-sm text-gray-500">
                Enter a word or phrase per line. Unicode letters are accepted; spaces separate phrase words and punctuation is normalized away. Matching comments and posts are hidden from public view, added to the review queue, and their authors and moderators are notified.
              </p>
              <textarea
                value={profanityTermsText}
                onChange={(event) => setProfanityTermsText(event.target.value)}
                rows={5}
                maxLength={10000}
                aria-label="Profanity filter terms"
                placeholder="Add a word or phrase per line"
                className="mt-3 w-full rounded-xl border border-gray-200 p-3 text-sm text-gray-800 outline-none focus:border-blue-400"
              />
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-xs text-gray-500">
                  {profanityTermsText.split(/\r?\n/).map((term) => term.trim()).filter(Boolean).length} terms entered; max 250 and 10,000 characters total.
                </p>
                <button
                  type="button"
                  onClick={saveProfanityTerms}
                  disabled={savingProfanityTerms}
                  className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingProfanityTerms ? 'Saving...' : 'Save filter'}
                </button>
              </div>
            </section>
              </>
            )}

            {reportsSubtab === 'reports' && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-gray-800">Open user reports</h2>
              {reportQueue.length ? (
                <div className="space-y-3">
                  {reportQueue.map((report) => (
                    <article key={report.id} className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                      <details className="group">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-4 text-left marker:hidden hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-semibold text-gray-800">{report.reason}</span>
                            <span className="mt-1 block text-xs text-gray-500">
                              {report.report_type === 'profanity'
                                ? 'Automatic profanity filter'
                                : report.reporter?.full_name || report.reporter?.email || 'Unknown reporter'} · {report.report_type} · {new Date(report.created_at).toLocaleString()}
                            </span>
                            <span className="mt-1 block truncate text-xs text-gray-500">
                              {report.reportedContent?.label || report.reported_item_table || 'Unknown content'}
                              {report.reportedUser
                                ? ` · ${report.reportedUser.full_name || report.reportedUser.email || 'Community member'}`
                                : ''}
                            </span>
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600">
                            Review
                            <svg className="h-4 w-4 transition-transform group-open:rotate-180" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                              <path d="m5 7.5 5 5 5-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </span>
                        </summary>

                        <div className="space-y-4 border-t border-gray-200 p-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="rounded-lg bg-gray-50 p-3">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Reported content</p>
                            <p className="mt-1 text-sm font-medium text-gray-800">
                              {report.reportedContent?.label || report.reported_item_table || 'Unknown content'}
                            </p>
                            <p className="mt-1 break-all font-mono text-[11px] text-gray-500">
                              ID: {report.reported_item_id || 'Unavailable'}
                            </p>
                          </div>
                          {report.reportedUser && (
                            <div className="rounded-lg bg-gray-50 p-3">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Reported account</p>
                              <p className="mt-1 break-words text-sm font-medium text-gray-800">
                                {report.reportedUser.full_name || report.reportedUser.email || 'Community member'}
                              </p>
                            </div>
                          )}
                        </div>

                        <div className="rounded-lg border border-gray-200 px-3 py-2.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Report details</p>
                          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">
                            {report.description || 'No additional details provided.'}
                          </p>
                        </div>

                        {report.reportedContent && (
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-800">{report.reportedContent.title}</p>
                              {report.reportedContent.isPreservedSnapshot ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700">
                                  Preserved evidence
                                </span>
                              ) : (
                                <span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">
                                  Current content only · no report-time snapshot
                                </span>
                              )}
                            </div>
                            {report.reportedContent.snapshotCapturedAt && report.reportedContent.isPreservedSnapshot && (
                              <p className="mt-1 text-xs text-slate-500">
                                Captured {new Date(report.reportedContent.snapshotCapturedAt).toLocaleString()}
                              </p>
                            )}
                            {report.reportedContent.sourceCreatedAt && (
                              <p className="mt-1 text-xs text-slate-500">
                                Originally published {new Date(report.reportedContent.sourceCreatedAt).toLocaleString()}
                              </p>
                            )}
                            {report.reportedContent.excerpt && (
                              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-600">{report.reportedContent.excerpt}</p>
                            )}
                            {report.reportedContent.photoUrl && (
                              <img src={report.reportedContent.photoUrl} alt="Reported review photo" loading="lazy" className="mt-3 max-h-48 w-full rounded-lg object-cover sm:max-w-sm" />
                            )}
                            {(report.reportedContent.href || report.reportedContent.isPreservedSnapshot) && (
                              <button
                                type="button"
                                onClick={() => setPreviewedReport(report)}
                                className="mt-3 inline-flex text-xs font-semibold text-blue-700 hover:underline"
                              >
                                Review case evidence
                              </button>
                            )}
                          </div>
                        )}

                        <div className="grid gap-4 border-t border-gray-200 pt-4 md:grid-cols-2 xl:grid-cols-3">
                          {report.reported_user_id && (
                            <section aria-label="Account actions">
                              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Account</h4>
                              <div className="grid gap-2 sm:grid-cols-2">
                                <button
                                  type="button"
                                  onClick={() => void openAccountReview(report)}
                                  className="inline-flex min-h-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-xs font-semibold text-emerald-800"
                                >
                                  View Account
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void showPostingHistory(report.reportedUser)}
                                  className="inline-flex min-h-9 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 py-2 text-center text-xs font-semibold text-gray-700"
                                >
                                  Posting history
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void warnUser(report.reported_user_id, report.id)}
                                  className="inline-flex min-h-9 items-center justify-center rounded-lg bg-yellow-50 px-3 py-2 text-center text-xs font-semibold text-yellow-800"
                                >
                                  {report.reported_item_table === 'info_users' ? 'Warn user' : 'Warn author'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRestrictDialog({
                                    userId: report.reported_user_id,
                                    reportId: report.id,
                                    reason: '',
                                    durationMonths: '0',
                                    durationDays: '7',
                                    banType: 'posting',
                                    confirmPermanentBan: false,
                                  })}
                                  className="inline-flex min-h-9 items-center justify-center rounded-lg bg-amber-50 px-3 py-2 text-center text-xs font-semibold text-amber-700"
                                >
                                  {report.reported_item_table === 'info_users' ? 'Restrict user' : 'Restrict author'}
                                </button>
                              </div>
                            </section>
                          )}

                          {(report.reportedContent?.editable || report.reportedContent?.canHide || report.reportedContent?.canDelete) && (
                            <section aria-label="Content actions">
                              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Content</h4>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {report.reportedContent?.editable && (
                                  <button
                                    type="button"
                                    onClick={() => openReportedContentEditor(report)}
                                    className="inline-flex min-h-9 items-center justify-center rounded-lg bg-blue-50 px-3 py-2 text-center text-xs font-semibold text-blue-700"
                                  >
                                    Edit content
                                  </button>
                                )}
                                {report.reportedContent?.canHide && (
                                  <button
                                    type="button"
                                    onClick={() => void moderateReportedContent(report, 'hide')}
                                    className="inline-flex min-h-9 items-center justify-center rounded-lg bg-orange-50 px-3 py-2 text-center text-xs font-semibold text-orange-800"
                                  >
                                    {report.reported_item_table === 'info_blogs' ? 'Unpublish blog' : 'Hide content'}
                                  </button>
                                )}
                                {report.reportedContent?.canDelete && (
                                  <button
                                    type="button"
                                    onClick={() => void moderateReportedContent(report, 'delete')}
                                    className="inline-flex min-h-9 items-center justify-center rounded-lg bg-red-50 px-3 py-2 text-center text-xs font-semibold text-red-700"
                                  >
                                    Delete content
                                  </button>
                                )}
                              </div>
                            </section>
                          )}

                          <section aria-label="Report actions">
                            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Report</h4>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {report.reported_item_table === 'info_users' ? (
                                <button
                                  type="button"
                                  onClick={() => void openAccountReview(report)}
                                  className="inline-flex min-h-9 items-center justify-center rounded-lg bg-emerald-600 px-3 py-2 text-center text-xs font-semibold text-white"
                                >
                                  Investigate Report
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void resolveReport(report.id)}
                                  className="inline-flex min-h-9 items-center justify-center rounded-lg bg-emerald-600 px-3 py-2 text-center text-xs font-semibold text-white"
                                >
                                  Resolve
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => void resolveReport(report.id, 'reject-report')}
                                className="inline-flex min-h-9 items-center justify-center rounded-lg border border-gray-200 bg-white px-3 py-2 text-center text-xs font-semibold text-gray-700"
                              >
                                Dismiss
                              </button>
                            </div>
                          </section>
                        </div>
                      </div>
                      </details>
                    </article>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-500">No open reports.</p>}
            </section>
            )}

            {reportsSubtab === 'accounts' && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-gray-800">Restricted users</h2>
              {blockedUsers.length ? (
                <div className="space-y-2">
                  {blockedUsers.map((entry) => (
                    <div key={entry.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-gray-50 p-3">
                      <div>
                        <p className="font-medium text-gray-800">
                          {entry.user?.full_name || entry.user?.email || 'Account holder'}
                          <span className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${entry.ban_type === 'suspension' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                            {entry.ban_type === 'suspension' ? 'Suspended' : 'Posting ban'}
                          </span>
                        </p>
                        <p className="text-xs text-gray-500">
                          {entry.reason} · Restricted {new Date(entry.banned_at).toLocaleDateString()} ·
                          {' '}{entry.expires_at ? `until ${new Date(entry.expires_at).toLocaleDateString()}` : 'permanent'}
                          {entry.moderator?.full_name ? ` · by ${entry.moderator.full_name}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Link
                          href={`/info/admin/account-oversight?userId=${encodeURIComponent(entry.user_id)}&review=1`}
                          className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800"
                        >
                          View Account
                        </Link>
                        <button
                          type="button"
                          onClick={() => setLiftDialog({ userId: entry.user_id, banType: entry.ban_type || 'posting', reason: '' })}
                          className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700"
                        >
                          {entry.ban_type === 'suspension' ? 'Lift Suspension' : 'Lift Ban'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-500">No users are currently restricted.</p>}
            </section>
            )}

            {reportsSubtab === 'verification' && (
              <div className="space-y-5">
                <section className="rounded-2xl border border-sky-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-800">Verification applications</h2>
                      <p className="mt-1 max-w-3xl text-sm text-gray-600">
                        Approving an application adds the public verified badge. Trusted auto-publishing is a separate moderator-controlled setting and bypasses only account-age and approved-post thresholds; every content, media, report, rate, violation, and restriction check still applies.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        loadVerificationApplications();
                        searchTrustAccounts(trustSearch, 1);
                      }}
                      disabled={loadingVerificationApplications}
                      className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-50"
                    >
                      Refresh
                    </button>
                  </div>

                  {loadingVerificationApplications && !verificationApplications.length ? (
                    <p className="mt-4 text-sm text-gray-500">Loading applications...</p>
                  ) : verificationApplications.length ? (
                    <div className="mt-4 space-y-3">
                      {verificationApplications.map((application) => {
                        const applicant = application.user || {};
                        const grantAutoPublish = verificationOverrides[application.id] ?? false;
                        return (
                          <article key={application.id} className="rounded-xl border border-gray-200 p-4">
                            {applicant.cover_photo_url ? (
                              <div className="mb-3 overflow-hidden rounded-lg">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={applicant.cover_photo_url}
                                  alt={`${applicant.full_name || 'Applicant'} cover photo`}
                                  className="h-28 w-full object-cover"
                                />
                              </div>
                            ) : (
                              <p className="mb-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">No cover photo was provided.</p>
                            )}
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-3">
                                <AdminAvatar user={applicant} size={44} />
                                <div className="min-w-0">
                                  <p className="font-semibold text-gray-900">{applicant.full_name || applicant.email || 'Community member'}</p>
                                  <p className="mt-1 text-xs text-gray-500">
                                    {applicant.email || 'Email unavailable'} · Account {applicant.status || 'unknown'} ·
                                    {' '}Joined {applicant.created_at ? new Date(applicant.created_at).toLocaleDateString() : 'unknown'}
                                  </p>
                                </div>
                              </div>
                              <p className="text-xs text-gray-500">Applied {new Date(application.submitted_at).toLocaleString()}</p>
                            </div>
                            <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-gray-700">{application.reason}</p>
                            <label className="mt-4 flex items-start gap-2 text-sm text-gray-700">
                              <input
                                type="checkbox"
                                checked={grantAutoPublish}
                                onChange={(event) => setVerificationOverrides((current) => ({
                                  ...current,
                                  [application.id]: event.target.checked,
                                }))}
                                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600"
                              />
                              Grant trusted auto-publishing after approval (still safety-gated)
                            </label>
                            <div className="mt-4 flex flex-wrap justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => reviewVerificationApplication(application, 'rejected')}
                                disabled={trustActionId === application.id}
                                className="rounded-full border border-red-200 px-4 py-2 text-xs font-semibold text-red-700 disabled:opacity-50"
                              >
                                Decline
                              </button>
                              <button
                                type="button"
                                onClick={() => reviewVerificationApplication(application, 'approved')}
                                disabled={trustActionId === application.id}
                                className="rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                              >
                                {trustActionId === application.id ? 'Saving...' : 'Approve'}
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-4 text-sm text-gray-500">No pending verification applications.</p>
                  )}
                </section>

                <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                  <h2 className="text-lg font-semibold text-gray-800">Individual account trust</h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Browse accounts or search by name or email to adjust badges and low-risk auto-publishing eligibility. Each account shows its own verification checks below.
                  </p>
                  <form
                    className="mt-4 flex flex-wrap gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      searchTrustAccounts();
                    }}
                  >
                    <input
                      type="search"
                      value={trustSearch}
                      onChange={(event) => {
                        setTrustSearch(event.target.value);
                        setTrustAccountsLoaded(false);
                        setTrustPage(1);
                        setTrustAccounts([]);
                        setTrustPagination({ page: 1, pageSize: TRUST_ACCOUNT_PAGE_SIZE, total: 0, pageCount: 0 });
                      }}
                      placeholder="Search name or email (optional)"
                      aria-label="Search accounts by name or email"
                      className="min-w-[220px] flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none focus:border-blue-400"
                    />
                    <button
                      type="submit"
                      disabled={loadingTrust}
                      className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Search
                    </button>
                  </form>

                  {trustAccounts.length ? (
                    <>
                      <div className="mt-4 space-y-3">
                        {trustAccounts.map((account) => {
                          const trust = trustEdits[account.id] || { isVerified: false, autoPublishOverride: false };
                          return (
                            <article key={account.id} className="rounded-xl border border-gray-200 p-4">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                  <AdminAvatar user={account} size={44} />
                                  <div className="min-w-0">
                                    <p className="break-words font-semibold text-gray-900">{account.full_name || account.email || 'Community member'}</p>
                                    <p className="break-all text-xs text-gray-500">{account.email || 'Email unavailable'} · {account.status}</p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => saveTrustAccount(account.id)}
                                  disabled={trustActionId === account.id}
                                  className="rounded-full bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  {trustActionId === account.id ? 'Saving...' : 'Save trust settings'}
                                </button>
                              </div>
                              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                                <label className="flex items-center gap-2 text-sm text-gray-700">
                                  <input
                                    type="checkbox"
                                    checked={trust.isVerified}
                                    onChange={(event) => setTrustEdits((current) => ({
                                      ...current,
                                      [account.id]: {
                                        ...trust,
                                        isVerified: event.target.checked,
                                        autoPublishOverride: event.target.checked ? trust.autoPublishOverride : false,
                                      },
                                    }))}
                                    className="h-4 w-4 rounded border-gray-300 text-blue-600"
                                  />
                                  Verified badge
                                </label>
                                <label className="flex items-center gap-2 text-sm text-gray-700">
                                  <input
                                    type="checkbox"
                                    checked={trust.autoPublishOverride}
                                    disabled={!trust.isVerified}
                                    onChange={(event) => setTrustEdits((current) => ({
                                      ...current,
                                      [account.id]: { ...trust, autoPublishOverride: event.target.checked },
                                    }))}
                                    className="h-4 w-4 rounded border-gray-300 text-blue-600 disabled:opacity-50"
                                  />
                                  Trusted auto-publishing
                                </label>
                              </div>
                              <p className="mt-2 text-xs text-gray-500">
                                Account-level status: {trust.isVerified ? 'Verified' : 'Not verified'} · {trust.autoPublishOverride ? 'Trusted auto-publishing enabled' : 'Trusted auto-publishing disabled'}. Enabling trust does not guarantee a post will publish automatically; the global policy and every content, media, report, history, and rate check still apply.
                              </p>
                              <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                                <p className="text-xs font-semibold text-gray-700">This account’s self-service verification checks</p>
                                {account.verificationChecks?.length ? (
                                  <ul className="mt-2 grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                                    {account.verificationChecks.map((check) => (
                                      <li key={check.id} className="flex items-start gap-2">
                                        <span className={`shrink-0 font-semibold ${check.passed ? 'text-emerald-700' : 'text-amber-700'}`}>
                                          {check.passed ? 'Passed' : 'Not met'}
                                        </span>
                                        <span className="text-gray-600">{check.label}</span>
                                      </li>
                                    ))}
                                  </ul>
                                ) : (
                                  <p className="mt-1 text-xs text-amber-700">Verification checks are unavailable for this account.</p>
                                )}
                                <p className="mt-2 text-xs text-gray-500">
                                  All eight checks are required before the account can apply for self-service verification. Trusted auto-publishing is separate and each post must still pass the global policy and safety checks.
                                </p>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-gray-600">
                        <p aria-live="polite">
                          Showing {(trustPagination.page - 1) * trustPagination.pageSize + 1}-
                          {Math.min(trustPagination.page * trustPagination.pageSize, trustPagination.total)} of {trustPagination.total} accounts
                        </p>
                        <nav aria-label="Trust account search results pagination" className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => searchTrustAccounts(trustSearch, trustPage - 1)}
                            disabled={loadingTrust || trustPage <= 1}
                            className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-50"
                          >
                            Previous
                          </button>
                          <span>Page {trustPagination.page} of {trustPagination.pageCount}</span>
                          <button
                            type="button"
                            onClick={() => searchTrustAccounts(trustSearch, trustPage + 1)}
                            disabled={loadingTrust || trustPage >= trustPagination.pageCount}
                            className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-50"
                          >
                            Next
                          </button>
                        </nav>
                      </div>
                    </>
                  ) : loadingTrust ? (
                    <p className="mt-4 text-sm text-gray-500">Loading accounts...</p>
                  ) : trustAccountsLoaded ? (
                    <p className="mt-4 text-sm text-gray-500">No matching accounts.</p>
                  ) : null}
                </section>
              </div>
            )}

            {reportsSubtab === 'appeals' && (
            <>
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-gray-800">Account and posting restriction appeals</h2>
              {appeals.length ? (
                <div className="space-y-3">
                  {appeals.map((appeal) => (
                    <article key={appeal.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 p-4">
                      <div>
                        <p className="font-semibold text-gray-800">{appeal.user?.full_name || appeal.user?.email || 'Account holder'}</p>
                        {appeal.user_id ? (
                          <Link
                            href={`/info/admin/account-oversight?userId=${encodeURIComponent(appeal.user_id)}&review=1`}
                            className="mt-1 inline-flex text-xs font-semibold text-emerald-700 underline"
                          >
                            View Account Review
                          </Link>
                        ) : null}
                        <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-sky-800">
                          {appeal.appeal_type === 'account_suspension'
                            ? 'Account suspension appeal'
                            : appeal.appeal_type === 'permanent_ban'
                              ? 'Permanent ban appeal'
                              : 'Posting restriction appeal'}
                          {appeal.user?.status ? ` · Account ${appeal.user.status}` : ''}
                          {` · ${appeal.status.replaceAll('_', ' ')}`}
                        </p>
                        {appeal.suspension && (
                          <p className="mt-1 text-xs text-red-700">
                            {appeal.suspension.ban_type === 'suspension' ? 'Suspension' : appeal.suspension.ban_type === 'permanent' ? 'Permanent ban' : 'Posting restriction'} reason: {appeal.suspension.reason}
                            {appeal.suspension.expires_at ? ` · Ends ${new Date(appeal.suspension.expires_at).toLocaleString()}` : appeal.suspension.ban_type === 'permanent' ? ' · No expiry' : ''}
                          </p>
                        )}
                        <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">{appeal.reason}</p>
                        {appeal.explanation && <p className="mt-2 whitespace-pre-wrap text-sm text-gray-600">{appeal.explanation}</p>}
                        {appeal.status === 'more_information_required' && appeal.decision_notes && (
                          <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Information requested: {appeal.decision_notes}</p>
                        )}
                        <p className="mt-1 text-xs text-gray-500">Submitted {new Date(appeal.created_at).toLocaleString()}</p>
                        {appeal.evidence?.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-3 text-sm">
                            {appeal.evidence.map((file) => file.url
                              ? <a key={file.name} href={file.url} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">{file.name}</a>
                              : <span key={file.name} className="text-gray-500">{file.name} (unavailable)</span>)}
                          </div>
                        )}
                        {appeal.reviewHistory?.length > 0 && (
                          <div className="mt-3 space-y-2 border-t border-gray-100 pt-3">
                            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Review history</p>
                            {appeal.reviewHistory.map((review) => (
                              <p key={review.id} className="text-xs leading-5 text-gray-600">
                                {review.reviewer?.full_name || review.reviewer_role} · {review.decision.replaceAll('_', ' ')} · {new Date(review.created_at).toLocaleString()}: {review.reason}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                      {['pending', 'under_review', 'more_information_required'].includes(appeal.status) && (
                        <div className="flex flex-wrap gap-2">
                          {appeal.status === 'pending' && (
                            <button type="button" onClick={() => void reviewAppeal(appeal, 'start_review')} className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800">Start Review</button>
                          )}
                          <button type="button" onClick={() => void reviewAppeal(appeal, 'approve')} className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Approve Appeal</button>
                          <button type="button" onClick={() => void reviewAppeal(appeal, 'reject')} className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700">Reject Appeal</button>
                          {appeal.appeal_type === 'account_suspension' && (
                            <button type="button" onClick={() => void reviewAppeal(appeal, 'reduce_suspension')} className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">Reduce Duration</button>
                          )}
                          <button type="button" onClick={() => void reviewAppeal(appeal, 'request_more_information')} className="rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700">Request Information</button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-500">No appeals on record.</p>}
            </section>
            <SuspensionAppealsQueue />
            </>
            )}

            {reportsSubtab === 'history' && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="mb-4 text-lg font-semibold text-gray-800">Moderation history</h2>
              {moderationLog.length ? (
                <div className="divide-y divide-gray-100">
                  {moderationLog.map((entry) => (
                    <div key={entry.id} className="py-3">
                      <p className="text-sm font-medium text-gray-800">{entry.action}</p>
                      <p className="text-xs text-gray-500">
                        {entry.actor?.full_name || entry.actor?.email || 'Moderator'} · {entry.table_name} · {new Date(entry.created_at).toLocaleString()}
                      </p>
                      {entry.changes?.details && <p className="mt-1 text-sm text-gray-600">{entry.changes.details}</p>}
                      {entry.changes?.appealType && <p className="mt-1 text-xs font-medium text-sky-800">{entry.changes.appealType.replaceAll('_', ' ')} · {entry.changes.status}</p>}
                      {(entry.changes?.reason || entry.changes?.liftReason) && (
                        <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">
                          {entry.changes.reason || entry.changes.liftReason}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-gray-500">No moderation actions recorded yet.</p>}
            </section>
            )}
            </div>
          </div>
        )}

        {/* INQUIRY FORUM SECTION */}
        {activeTab === 'inquiries' && (
          <div className="space-y-6">
            {/* Filter Bar for Inquiries */}
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm text-gray-500">Filter by category:</span>
                <select
                  value={inquiryFilter}
                  onChange={(e) => setInquiryFilter(e.target.value)}
                  className="px-3 py-1.5 border border-gray-300 rounded-full text-sm"
                >
                  <option value="all">All Categories</option>
                  <option value="accommodation">Accommodation</option>
                  <option value="transport">Transport</option>
                  <option value="events">Events</option>
                  <option value="safety">Safety</option>
                  <option value="general">General</option>
                </select>
              </div>
            </div>

            {/* Open Inquiries (Urgent) */}
            <div className="bg-white rounded-2xl shadow-sm border border-orange-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-orange-200 bg-orange-50">
                  <h2 className="text-lg font-semibold text-orange-800">Open Inquiries - Awaiting Response <span className="text-sm font-normal text-orange-600">({getFilteredInquiries(openInquiries).length})</span></h2>
                <p className="text-xs text-orange-600 mt-1">Response required within 48 hours</p>
              </div>
              
              <div className="divide-y divide-gray-100">
                {getFilteredInquiries(openInquiries).length > 0 ? (
                  getFilteredInquiries(openInquiries).map((inquiry) => (
                    <div key={inquiry.id} className={`p-4 hover:bg-gray-50 transition-colors ${getUrgencyColor(inquiry)}`}>
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 bg-gradient-to-br from-orange-400 to-orange-600 rounded-full flex items-center justify-center text-white font-bold text-sm flex-shrink-0">
                          {inquiry.user_name?.charAt(0) || '?'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-medium text-gray-900">{inquiry.user_name || 'Anonymous User'}</span>
                            <span className="text-xs text-gray-400">{new Date(inquiry.created_at).toLocaleString()}</span>
                            <span className="text-xs px-2 py-0.5 bg-orange-100 text-orange-700 rounded-full">Open</span>
                            {inquiry.category && (
                              <span className="text-xs px-2 py-0.5 bg-gray-100 rounded-full">{inquiry.category}</span>
                            )}
                            {isUrgentInquiry(inquiry) && (
                              <span className="text-xs px-2 py-0.5 bg-red-100 text-red-700 rounded-full">Urgent</span>
                            )}
                          </div>
                          <h3 className="font-semibold text-gray-800 mb-1">{inquiry.title}</h3>
                          <p className="text-gray-600 text-sm mb-3">{inquiry.message}</p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => {
                                setSelectedInquiry(inquiry);
                                setReplyText('');
                                setShowInquiryModal(true);
                              }}
                              className="px-3 py-1.5 bg-blue-600 text-white rounded-full text-xs hover:bg-blue-700 flex items-center gap-2"
                            >
                              Reply Now <Icon name="arrow" className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setSelectedInquiryForNote(inquiry);
                                setInternalNote('');
                                setShowInternalNoteModal(true);
                              }}
                              className="px-3 py-1.5 border border-gray-300 rounded-full text-xs hover:bg-gray-50"
                            >
                              Add Internal Note
                            </button>
                            <button
                              onClick={() => handleCloseInquiry(inquiry)}
                              className="px-3 py-1.5 text-gray-500 rounded-full text-xs hover:text-gray-700"
                            >
                              Mark as Closed
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-8 text-center">
                    <div className="text-5xl mb-3">Inbox</div>
                    <p className="text-gray-500">No open inquiries</p>
                    <p className="text-sm text-gray-400">All questions have been answered</p>
                  </div>
                )}
              </div>
            </div>

            {/* In-Progress Inquiries */}
            {inProgressInquiries.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-blue-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-blue-200 bg-blue-50">
                  <h2 className="text-lg font-semibold text-blue-800">In Progress <span className="text-sm font-normal text-blue-600">({inProgressInquiries.length})</span></h2>
                </div>
                <div className="divide-y divide-gray-100">
                  {inProgressInquiries.slice(0, 10).map((inquiry) => (
                    <div key={inquiry.id} className="p-4 hover:bg-gray-50">
                      <div className="flex items-start gap-4">
                        <div className="w-10 h-10 bg-blue-100 rounded-full flex items-center justify-center text-lg flex-shrink-0">
                          Message
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <span className="font-medium text-gray-900">{inquiry.user_name || 'Anonymous'}</span>
                            <span className="text-xs text-gray-400">{new Date(inquiry.created_at).toLocaleDateString()}</span>
                            <span className="text-xs px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">In Progress</span>
                          </div>
                          <p className="font-medium text-gray-800 text-sm">{inquiry.title}</p>
                          <button
                            onClick={() => {
                              setSelectedInquiry(inquiry);
                              setReplyText(inquiry.admin_response || '');
                              setShowInquiryModal(true);
                            }}
                            className="mt-2 text-xs text-blue-600"
                          >
                            Continue Response →
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recently Answered */}
            {answeredInquiries.length > 0 && (
              <div className="bg-white rounded-2xl shadow-sm border border-green-200 overflow-hidden">
                <div className="px-5 py-4 border-b border-green-200 bg-green-50">
                  <h2 className="text-lg font-semibold text-green-800">Recently Answered</h2>
                </div>
                <div className="divide-y divide-gray-100 max-h-96 overflow-y-auto">
                  {answeredInquiries.slice(0, 10).map((inquiry) => (
                    <div key={inquiry.id} className="p-4 hover:bg-gray-50">
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center text-sm">
                          Answered
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-gray-800 text-sm">{inquiry.title}</p>
                          <p className="text-xs text-gray-400">
                            Asked by {inquiry.user_name || 'User'} • 
                            Responded {new Date(inquiry.responded_at).toLocaleDateString()}
                          </p>
                          <p className="text-xs text-gray-500 mt-1 line-clamp-1">Response: {inquiry.admin_response}</p>
                        </div>
                        <button
                          onClick={() => {
                            setSelectedInquiry(inquiry);
                            setShowInquiryModal(true);
                          }}
                          className="text-xs text-blue-600"
                        >
                          View
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Post Details Modal */}
      {showPostModal && selectedPost && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg p-5 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
                <h3 className="text-xl font-bold text-gray-800">Post Details</h3>
              <button onClick={() => { setShowPostModal(false); setSelectedPost(null); }} className="text-gray-400 hover:text-gray-600">Close</button>
            </div>
            
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 bg-gradient-to-br from-blue-400 to-blue-600 rounded-full flex items-center justify-center text-white font-bold">
                  {selectedPost.user?.full_name?.charAt(0) || 'U'}
                </div>
                <div>
                  <p className="font-medium text-gray-900">{selectedPost.user?.full_name || 'User'}</p>
                  <p className="text-xs text-gray-400">{selectedPost.user?.email}</p>
                  <p className="text-xs text-gray-400">Posted: {new Date(selectedPost.created_at).toLocaleString()}</p>
                </div>
              </div>
              
              <div className="bg-gray-50 rounded-2xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm px-2 py-0.5 bg-gray-200 rounded-full">{selectedPost.post_type}</span>
                  {selectedPost.category && <span className="text-sm px-2 py-0.5 bg-blue-100 rounded-full">{selectedPost.category}</span>}
                </div>
                <h2 className="text-lg font-bold text-gray-800 mb-2">{selectedPost.title}</h2>
                <p className="text-gray-600 whitespace-pre-wrap">{selectedPost.content}</p>
              </div>
              
              {selectedPost.images && selectedPost.images.length > 0 && (
                <div>
                  <p className="text-sm font-medium text-gray-700 mb-2">Attached Images:</p>
                  <div className="flex gap-2 flex-wrap">
                    {selectedPost.images.map((img, idx) => (
                      <div key={idx} className="w-20 h-20 bg-gray-100 rounded-lg flex items-center justify-center text-2xl">
                        Image
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              <div className="flex gap-2">
                {selectedPost.status === 'pending' && (
                  <>
                    <button
                      onClick={() => {
                        handleApprovePost(selectedPost);
                        setShowPostModal(false);
                      }}
                      className="flex-1 py-2 bg-green-600 text-white rounded-full hover:bg-green-700"
                    >
                      Approve Post
                    </button>
                    <button
                      onClick={() => {
                        setShowPostModal(false);
                        setPostToReject(selectedPost);
                        setShowRejectionModal(true);
                      }}
                      className="flex-1 py-2 bg-red-600 text-white rounded-full hover:bg-red-700"
                    >
                      Reject Post
                    </button>
                  </>
                )}
                <button
                  onClick={() => setShowPostModal(false)}
                  className="flex-1 py-2 border border-gray-300 rounded-full hover:bg-gray-50"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inquiry Reply Modal */}
      {showInquiryModal && selectedInquiry && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg p-5 shadow-xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-gray-800">Reply to Inquiry</h3>
              <button onClick={() => { setShowInquiryModal(false); setSelectedInquiry(null); }} className="text-gray-400 hover:text-gray-600">Close</button>
            </div>
            
            <div className="bg-gray-50 rounded-2xl p-4 mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium text-gray-900">{selectedInquiry.user_name || 'Anonymous User'}</span>
                <span className="text-xs text-gray-400">{new Date(selectedInquiry.created_at).toLocaleString()}</span>
              </div>
              <h4 className="font-semibold text-gray-800 mb-2">{selectedInquiry.title}</h4>
              <p className="text-gray-600 text-sm">{selectedInquiry.message}</p>
              {selectedInquiry.admin_response && (
                <div className="mt-3 pt-3 border-t border-gray-200">
                  <p className="text-xs font-medium text-blue-600 mb-1">Previous Response:</p>
                  <p className="text-gray-600 text-sm">{selectedInquiry.admin_response}</p>
                </div>
              )}
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Your Official Response</label>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows="5"
                className="w-full px-4 py-3 border border-gray-300 rounded-2xl focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                placeholder="Type your response here. This will be visible to the user and may be added to the public FAQ..."
              />
            </div>
            
            <div className="flex gap-3 mt-5">
              <button
                onClick={handleReplyToInquiry}
                disabled={processing}
                className="flex-1 py-2 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:opacity-50"
              >
                {processing ? 'Sending...' : 'Send Reply'}
              </button>
              <button
                onClick={() => { setShowInquiryModal(false); setSelectedInquiry(null); }}
                className="flex-1 py-2 border border-gray-300 rounded-full hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
            
            <p className="text-xs text-gray-400 text-center mt-4">
              Tip: Your response will be marked as &quot;Official Response&quot; on the public inquiry page
            </p>
          </div>
        </div>
      )}

      {/* Rejection Reason Modal */}
      {showRejectionModal && postToReject && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-5 shadow-xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-red-100 p-3 rounded-2xl">
                <span className="text-2xl">Reject</span>
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-800">Reject Post</h3>
                <p className="text-xs text-gray-500">Provide a reason for the user</p>
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Rejection Reason</label>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                rows="3"
                className="w-full px-3 py-2 border border-gray-300 rounded-2xl focus:ring-2 focus:ring-red-500"
                placeholder="Explain why this post was not approved..."
              />
                <p className="text-xs text-gray-400 mt-2">This reason will be sent to the user as a notification.</p>
            </div>
            
            <div className="flex gap-3 mt-5">
              <button
                onClick={handleRejectPost}
                disabled={processing}
                className="flex-1 py-2 bg-red-600 text-white rounded-full hover:bg-red-700 disabled:opacity-50"
              >
                {processing ? 'Processing...' : 'Reject Post'}
              </button>
              <button
                onClick={() => { setShowRejectionModal(false); setPostToReject(null); setRejectionReason(''); }}
                className="flex-1 py-2 border border-gray-300 rounded-full hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Internal Note Modal */}
      {showInternalNoteModal && selectedInquiryForNote && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-5 shadow-xl">
            <div className="flex items-center gap-3 mb-4">
                <div className="bg-gray-100 p-3 rounded-2xl">
                <span className="text-2xl">Note</span>
              </div>
              <div>
                <h3 className="text-xl font-bold text-gray-800">Add Internal Note</h3>
                <p className="text-xs text-gray-500">Visible only to staff members</p>
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Note</label>
              <textarea
                value={internalNote}
                onChange={(e) => setInternalNote(e.target.value)}
                rows="3"
                className="w-full px-3 py-2 border border-gray-300 rounded-2xl focus:ring-2 focus:ring-blue-500"
                placeholder="Add coordination notes, follow-up items, or internal comments..."
              />
            </div>
            
            <div className="flex gap-3 mt-5">
              <button
                onClick={handleAddInternalNote}
                disabled={processing}
                className="flex-1 py-2 bg-blue-600 text-white rounded-full hover:bg-blue-700 disabled:opacity-50"
              >
                {processing ? 'Saving...' : 'Add Note'}
              </button>
              <button
                onClick={() => { setShowInternalNoteModal(false); setSelectedInquiryForNote(null); setInternalNote(''); }}
                className="flex-1 py-2 border border-gray-300 rounded-full hover:bg-gray-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {reviewDialog && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="account-review-title">
          <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-red-700">
                  {isAccountInvestigationReview ? 'Account suspension review' : 'Account review'}
                </p>
                <h2 id="account-review-title" className="text-xl font-bold text-slate-900">
                  {accountReview?.account?.full_name || accountReview?.account?.email || 'Reported account'}
                </h2>
              </div>
              <button type="button" onClick={() => setReviewDialog(null)} className="rounded-full border border-slate-300 px-3 py-1.5 text-sm text-slate-700">Close</button>
            </div>

            {loadingAccountReview ? (
              <div className="grid min-w-0 gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_320px]" aria-label="Loading account review">
                <div className="min-w-0 space-y-5"><AdminPanelSkeleton rows={5} /><AdminPanelSkeleton rows={4} /></div>
                <AdminPanelSkeleton rows={4} />
              </div>
            ) : accountReview ? (
              <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0 space-y-5">
                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">User account information</h3>
                    <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                      <div><dt className="text-xs text-slate-500">Name</dt><dd className="font-medium text-slate-800">{accountReview.account?.full_name || 'Not provided'}</dd></div>
                      <div><dt className="text-xs text-slate-500">Username</dt><dd className="font-medium text-slate-800">{accountReview.account?.user_name || 'Not provided'}</dd></div>
                      <div><dt className="text-xs text-slate-500">Email</dt><dd className="font-medium text-slate-800">{accountReview.account?.email || 'Not provided'}</dd></div>
                      <div><dt className="text-xs text-slate-500">Role</dt><dd className="font-medium text-slate-800">{accountReview.account?.user_type || 'tourist'}</dd></div>
                      <div><dt className="text-xs text-slate-500">Status</dt><dd className="font-medium text-slate-800">{accountReview.account?.status || 'active'}</dd></div>
                      <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Account created</dt><dd className="font-medium text-slate-800">{accountReview.account?.created_at ? new Date(accountReview.account.created_at).toLocaleString() : 'Unknown'}</dd></div>
                    </dl>
                  </section>

                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Reported violations and evidence</h3>
                    {accountReview.violations.length ? (
                      <div className="mt-3 space-y-3">
                        {accountReview.violations.map((violation) => (
                          <article key={violation.id} className="rounded-lg bg-slate-50 p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-800">{violation.report_type || 'Account/report violation'}</p>
                              <span className="rounded-full bg-white px-2 py-0.5 text-xs text-slate-600">{violation.status}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">Reported {new Date(violation.created_at).toLocaleString()}</p>
                            <p className="mt-2 text-sm text-slate-700"><strong>Reason:</strong> {violation.reason}</p>
                            {violation.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600"><strong>Description:</strong> {violation.description}</p> : null}
                            {violation.reporter ? <p className="mt-2 text-xs text-slate-500">Reporting user: {violation.reporter.full_name || violation.reporter.email || 'Community member'}</p> : null}
                            {violation.evidence ? (
                              <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Original reported item</p>
                                {violation.evidence.title ? <p className="mt-1 text-sm font-semibold text-slate-800">{violation.evidence.title}</p> : null}
                                {violation.evidence.name ? <p className="mt-1 text-sm font-semibold text-slate-800">{violation.evidence.name}</p> : null}
                                {violation.evidence.content ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{violation.evidence.content}</p> : null}
                                {violation.evidence.body ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{violation.evidence.body}</p> : null}
                                {violation.evidence.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{violation.evidence.description}</p> : null}
                                {violation.evidence.content && violation.evidence.title ? null : null}
                              </div>
                            ) : null}
                          </article>
                        ))}
                      </div>
                    ) : <p className="mt-3 text-sm text-slate-500">No violation records were found.</p>}
                  </section>

                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Reported posts, comments and replies</h3>
                    {accountReview.postingHistory.length ? (
                      <div className="mt-3 grid gap-2">
                        {accountReview.postingHistory.slice(0, 30).map((item) => (
                          <article key={`${item.type}-${item.id}`} className="rounded-lg border border-slate-100 px-3 py-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-700">{item.type}</p>
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{item.approval_status || item.status || 'submitted'}</span>
                            </div>
                            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{item.title || 'Untitled content'}</p>
                            {item.content && item.content !== item.title ? <p className="mt-1 whitespace-pre-wrap text-xs text-slate-500">{item.content}</p> : null}
                            <p className="mt-1 text-xs text-slate-400">{new Date(item.created_at).toLocaleString()}</p>
                          </article>
                        ))}
                      </div>
                    ) : <p className="mt-3 text-sm text-slate-500">No posts, comments or replies were found.</p>}
                  </section>

                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Previous moderation history</h3>
                    {accountReview.warnings.length || accountReview.restrictions.length || accountReview.auditHistory.length ? (
                      <div className="mt-3 space-y-2">
                        {accountReview.restrictions.map((restriction) => (
                          <p key={restriction.banned_at} className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
                            <strong>{restriction.ban_type === 'suspension' ? 'Suspension' : 'Posting restriction'}:</strong> {restriction.reason} · {new Date(restriction.banned_at).toLocaleString()}
                          </p>
                        ))}
                        {accountReview.warnings.map((warning) => (
                          <p key={warning.id} className="rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900">
                            <strong>Warning:</strong> {warning.reason} · {new Date(warning.created_at).toLocaleString()}
                          </p>
                        ))}
                        {accountReview.auditHistory.slice(0, 20).map((entry) => (
                          <p key={entry.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                            <strong>{entry.action}</strong> · {new Date(entry.created_at).toLocaleString()}
                          </p>
                        ))}
                      </div>
                    ) : <p className="mt-3 text-sm text-slate-500">No previous moderation history was found.</p>}
                  </section>
                </div>

                <aside className="space-y-4">
                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Reporting user</h3>
                    {accountReview.reporter ? (
                      <div className="mt-2 text-sm text-slate-700">
                        <p className="font-semibold">{accountReview.reporter.full_name || 'Community member'}</p>
                        <p className="text-xs text-slate-500">{accountReview.reporter.email || 'Email unavailable'}</p>
                        <p className="mt-1 text-xs text-slate-500">Role: {accountReview.reporter.user_type || 'tourist'}</p>
                      </div>
                    ) : <p className="mt-2 text-sm text-slate-500">Reporter unavailable.</p>}
                  </section>

                  {isAccountInvestigationReview && (
                  <section className="rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-bold text-slate-900">Submit Recommendation</h3>
                    {accountReview.report.status === 'reviewing' ? (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                        This case is pending Tourism Officer review. The account remains unchanged.
                      </p>
                    ) : null}
                    {accountReview.report.resolution?.startsWith('Returned for investigation:') ? (
                      <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                        Tourism Officer instructions: {accountReview.report.resolution.replace('Returned for investigation:', '').trim()}
                      </p>
                    ) : null}
                    <label className="mt-3 block text-xs font-semibold text-slate-700">
                      Moderator assessment
                      <textarea
                        value={investigationAssessment}
                        onChange={(event) => setInvestigationAssessment(event.target.value)}
                        maxLength={5000}
                        rows={5}
                        placeholder="Explain your findings and the evidence considered."
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      />
                    </label>
                    <label className="mt-3 block text-xs font-semibold text-slate-700">
                      Recommendation
                      <select
                        value={recommendation}
                        onChange={(event) => {
                          setRecommendation(event.target.value)
                          setSuspensionDurationMonths('0')
                          setSuspensionDurationDays('')
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      >
                        <option value="">Select a recommendation</option>
                        <option value="no_violation">No Violation</option>
                        <option value="issue_warning">Issue Warning</option>
                        <option value="recommend_temporary_suspension">Recommend Temporary Suspension</option>
                        <option value="recommend_permanent_ban">Recommend Permanent Ban</option>
                      </select>
                    </label>
                    {recommendation === 'recommend_temporary_suspension' ? (
                      <div className="mt-3">
                        <p className="text-xs font-semibold text-slate-700">Suspension duration (1 month = 30 days; maximum 365 days)</p>
                        <div className="mt-2 grid grid-cols-2 gap-3">
                          <label className="block text-xs font-semibold text-slate-700">
                            Months
                            <input type="number" min="0" max="12" step="1" value={suspensionDurationMonths} onChange={(event) => setSuspensionDurationMonths(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                          </label>
                          <label className="block text-xs font-semibold text-slate-700">
                            Additional days
                            <input type="number" min="0" max="29" step="1" value={suspensionDurationDays} onChange={(event) => setSuspensionDurationDays(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                          </label>
                        </div>
                      </div>
                    ) : null}
                    <label className="mt-3 block text-xs font-semibold text-slate-700">
                      Reason
                      <textarea value={reviewReason} onChange={(event) => setReviewReason(event.target.value)} maxLength={1000} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="mt-3 block text-xs font-semibold text-slate-700">
                      Supporting explanation
                      <textarea value={supportingExplanation} onChange={(event) => setSupportingExplanation(event.target.value)} maxLength={5000} rows={5} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <button type="button" onClick={() => void submitAccountInvestigation()} className="mt-4 w-full rounded-full bg-sky-700 py-2.5 text-sm font-semibold text-white hover:bg-sky-800">
                      Submit Investigation
                    </button>
                  </section>
                  )}
                </aside>
              </div>
            ) : (
              <p className="py-16 text-center text-sm text-slate-500">Account review unavailable.</p>
            )}
          </div>
        </div>
      )}

      {restrictDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="restrict-user-title">
          <form
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = restrictDialog.reason.trim();
              const durationDays = restrictDialog.banType === 'suspension'
                ? getTotalSuspensionDays(restrictDialog.durationMonths, restrictDialog.durationDays)
                : restrictDialog.banType === 'posting' && restrictDialog.durationDays.trim()
                  ? Number(restrictDialog.durationDays)
                  : null;
              if (!reason) { showToast('Enter a reason.', true); return; }
              if (restrictDialog.banType === 'suspension' && durationDays === null) {
                showToast('Enter a suspension duration from 1 to 365 days. Each month is 30 days.', true);
                return;
              }
              if (restrictDialog.banType === 'posting' && durationDays !== null && (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 365)) {
                showToast('Use a whole number between 1 and 365 days, or leave blank for no expiry.', true);
                return;
              }
              if (restrictDialog.banType === 'permanent' && !restrictDialog.confirmPermanentBan) {
                showToast('Confirm the permanent account ban before submitting.', true);
                return;
              }
              const { userId, banType, reportId, confirmPermanentBan } = restrictDialog;
              setRestrictDialog(null);
              void blockUser(userId, reason, durationDays, banType, reportId, confirmPermanentBan);
            }}
          >
            <h2 id="restrict-user-title" className="text-lg font-bold text-gray-900">Restrict this user</h2>
            <fieldset className="mt-4 space-y-2">
              <legend className="text-sm font-medium text-gray-700">Moderation action</legend>
              <label className="flex items-start gap-2 text-sm text-gray-700">
                <input type="radio" name="ban-type" checked={restrictDialog.banType === 'posting'} onChange={() => setRestrictDialog((current) => ({ ...current, banType: 'posting' }))} className="mt-1" />
                <span><strong>Posting ban</strong> — can still sign in and browse, but cannot publish posts, comments or replies. Can appeal.</span>
              </label>
              {!isModerator ? (
                <>
                  <label className="flex items-start gap-2 text-sm text-gray-700">
                    <input type="radio" name="ban-type" checked={restrictDialog.banType === 'suspension'} onChange={() => setRestrictDialog((current) => ({ ...current, banType: 'suspension' }))} className="mt-1" />
                    <span><strong>Temporary account suspension</strong> — requires a reason and duration.</span>
                  </label>
                  <label className="flex items-start gap-2 text-sm text-gray-700">
                    <input type="radio" name="ban-type" checked={restrictDialog.banType === 'permanent'} onChange={() => setRestrictDialog((current) => ({ ...current, banType: 'permanent', durationMonths: '0', durationDays: '' }))} className="mt-1" />
                    <span><strong>Permanent account ban</strong> — requires a reason and final confirmation.</span>
                  </label>
                </>
              ) : (
                <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">
                  Account suspension or ban requires an account investigation and Tourism Officer review. Open View Account to submit a recommendation; this action only limits posting.
                </p>
              )}
            </fieldset>
            <label className="mt-4 block text-sm font-medium text-gray-700">
              Reason (shown to the user)
              <textarea value={restrictDialog.reason} onChange={(event) => setRestrictDialog((current) => ({ ...current, reason: event.target.value }))} maxLength={1000} rows={3} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm" required />
            </label>
            {restrictDialog.banType === 'suspension' ? (
              <>
                <p className="mt-3 text-sm font-medium text-gray-700">Suspension duration (1 month = 30 days; maximum 365 days)</p>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <label className="text-xs font-semibold text-gray-600">
                    Months
                    <input type="number" min="0" max="12" step="1" value={restrictDialog.durationMonths} onChange={(event) => setRestrictDialog((current) => ({ ...current, durationMonths: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="text-xs font-semibold text-gray-600">
                    Additional days
                    <input type="number" min="0" max="29" step="1" value={restrictDialog.durationDays} onChange={(event) => setRestrictDialog((current) => ({ ...current, durationDays: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm" />
                  </label>
                </div>
              </>
            ) : restrictDialog.banType === 'posting' ? (
              <label className="mt-3 block text-sm font-medium text-gray-700">
                Posting restriction in days (blank = no expiry)
                <input type="number" min="1" max="365" value={restrictDialog.durationDays} onChange={(event) => setRestrictDialog((current) => ({ ...current, durationDays: event.target.value }))} className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm" />
              </label>
            ) : null}
            {restrictDialog.banType === 'permanent' ? (
              <label className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <input type="checkbox" checked={restrictDialog.confirmPermanentBan} onChange={(event) => setRestrictDialog((current) => ({ ...current, confirmPermanentBan: event.target.checked }))} className="mt-1" />
                <span>I understand this permanently bans the account and prevents sign-in unless an authorized decision reverses it.</span>
              </label>
            ) : null}
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setRestrictDialog(null)} className="flex-1 rounded-full border border-gray-300 py-2 text-sm">Cancel</button>
              <button type="submit" className="flex-1 rounded-full bg-amber-600 py-2 text-sm font-semibold text-white">Apply restriction</button>
            </div>
          </form>
        </div>
      )}

      {liftDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="lift-restriction-title">
          <form
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
            onSubmit={(event) => {
              event.preventDefault();
              const reason = liftDialog.reason.trim();
              if (!reason) { showToast('Enter a reason for lifting this restriction.', true); return; }
              const { userId, banType } = liftDialog;
              setLiftDialog(null);
              void unblockUser(userId, reason, banType);
            }}
          >
            <h2 id="lift-restriction-title" className="text-lg font-bold text-gray-900">
              {liftDialog.banType === 'suspension' ? 'Lift account suspension' : 'Lift posting ban'}
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              {liftDialog.banType === 'suspension'
                ? 'The account will return to Active and the user will be able to sign in.'
                : 'The user will be able to publish posts, comments and replies again.'}
            </p>
            <label className="mt-4 block text-sm font-medium text-gray-700">
              Reason for lifting
              <textarea
                value={liftDialog.reason}
                onChange={(event) => setLiftDialog((current) => ({ ...current, reason: event.target.value }))}
                maxLength={1000}
                rows={4}
                className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm"
                required
              />
            </label>
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={liftingRestriction} onClick={() => setLiftDialog(null)} className="flex-1 rounded-full border border-gray-300 py-2 text-sm disabled:opacity-50">Cancel</button>
              <button type="submit" disabled={liftingRestriction} className="flex-1 rounded-full bg-emerald-700 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {liftingRestriction ? 'Lifting...' : 'Confirm lift'}
              </button>
            </div>
          </form>
        </div>
      )}

      {historyUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="posting-history-title">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 id="posting-history-title" className="text-lg font-bold text-gray-900">Posting history</h2>
                <p className="text-sm text-gray-500">{historyUser.full_name || historyUser.email || 'Account holder'}</p>
              </div>
              <button type="button" onClick={() => setHistoryUser(null)} className="rounded-full border border-gray-200 px-3 py-1.5 text-sm text-gray-700">Close</button>
            </div>
            {!loadingPostingHistory && (
              <div className="mb-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-yellow-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-yellow-800">Warnings</p>
                  <p className="text-2xl font-bold text-yellow-900">{historyMeta.warningCount}</p>
                  {historyMeta.warnings[0] ? <p className="mt-1 text-xs text-yellow-800">Latest: {historyMeta.warnings[0].reason} ({new Date(historyMeta.warnings[0].created_at).toLocaleDateString()})</p> : null}
                </div>
                <div className="rounded-xl bg-gray-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">Current restriction</p>
                  <p className="text-sm font-semibold text-gray-800">
                    {historyMeta.activeRestriction
                      ? `${historyMeta.activeRestriction.ban_type === 'suspension' ? 'Suspended' : 'Posting ban'} · ${historyMeta.activeRestriction.expires_at ? `until ${new Date(historyMeta.activeRestriction.expires_at).toLocaleDateString()}` : 'permanent'}`
                      : 'None'}
                  </p>
                </div>
              </div>
            )}
            {loadingPostingHistory ? (
              <div className="w-full min-w-0 max-w-full space-y-3 py-4" aria-label="Loading posting history">
                {[0, 1, 2].map((item) => <div key={item} className="h-16 animate-pulse rounded-xl bg-slate-100" />)}
              </div>
            ) : postingHistory.length ? (
              <div className="divide-y divide-gray-100">
                {postingHistory.map((item) => (
                  <article key={`${item.type}-${item.id}`} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-gray-800">{item.type}</p>
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">{item.approval_status || item.status || 'submitted'}</span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-gray-700">{item.title || 'Untitled content'}</p>
                    <p className="mt-1 text-xs text-gray-500">{new Date(item.created_at).toLocaleString()}</p>
                  </article>
                ))}
              </div>
            ) : <p className="py-8 text-center text-sm text-gray-500">No posting history was found.</p>}
          </div>
        </div>
      )}

      {editingReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-reported-content-title">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <h2 id="edit-reported-content-title" className="text-lg font-bold text-gray-900">Edit reported {editingReport.reportedContent.label.toLowerCase()}</h2>
            <div className="mt-4 space-y-4">
              {Object.entries(reportEditValues).map(([field, value]) => (
                <label key={field} className="block text-sm font-medium capitalize text-gray-700">
                  {field}
                  {field === 'title' ? (
                    <input
                      value={value}
                      onChange={(event) => setReportEditValues((current) => ({ ...current, [field]: event.target.value }))}
                      maxLength={200}
                      className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2"
                    />
                  ) : (
                    <textarea
                      value={value}
                      onChange={(event) => setReportEditValues((current) => ({ ...current, [field]: event.target.value }))}
                      maxLength={field === 'excerpt' ? 5000 : 50000}
                      rows={field === 'excerpt' ? 3 : 7}
                      className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2"
                    />
                  )}
                </label>
              ))}
              <label className="block text-sm font-medium text-gray-700">
                Moderator note
                <textarea
                  value={reportEditReason}
                  onChange={(event) => setReportEditReason(event.target.value)}
                  maxLength={1000}
                  rows={3}
                  className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2"
                  required
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingReport(null)} className="rounded-full border border-gray-300 px-4 py-2 text-sm text-gray-700">
                Cancel
              </button>
              <button type="button" onClick={() => void saveReportedContentEdit()} disabled={savingReportEdit} className="rounded-full bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {savingReportEdit ? 'Saving...' : 'Save edit and resolve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {previewedReport && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reported-content-preview-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPreviewedReport(null);
          }}
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Report case evidence · {previewedReport.reportedContent.label}
                </p>
                <h2 id="reported-content-preview-title" className="mt-1 text-lg font-bold text-slate-900">
                  {previewedReport.reportedContent.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewedReport(null)}
                className="rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <dl className="mt-4 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2">
              <div><dt className="font-semibold text-slate-800">Case</dt><dd>{previewedReport.id}</dd></div>
              <div><dt className="font-semibold text-slate-800">Status</dt><dd className="capitalize">{previewedReport.status || 'pending'}</dd></div>
              <div><dt className="font-semibold text-slate-800">Reported by</dt><dd>{previewedReport.reporter?.full_name || previewedReport.reporter?.email || 'Unknown reporter'}</dd></div>
              <div><dt className="font-semibold text-slate-800">Report submitted</dt><dd>{new Date(previewedReport.created_at).toLocaleString()}</dd></div>
              {previewedReport.reportedUser?.full_name && (
                <div><dt className="font-semibold text-slate-800">Reported account</dt><dd>{previewedReport.reportedUser.full_name}</dd></div>
              )}
              {previewedReport.reportedUser?.created_at && (
                <div><dt className="font-semibold text-slate-800">Account created</dt><dd>{new Date(previewedReport.reportedUser.created_at).toLocaleDateString()}</dd></div>
              )}
              {previewedReport.reportedContent.sourceAuthorId && (
                <div><dt className="font-semibold text-slate-800">Original author ID</dt><dd>{previewedReport.reportedContent.sourceAuthorId}</dd></div>
              )}
            </dl>
            {previewedReport.reportedContent.isPreservedSnapshot ? (
              <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                This read-only snapshot was captured when the report was submitted. Later edits or deletion of the original content do not change this evidence.
                {previewedReport.reportedContent.snapshotCapturedAt ? ` Captured ${new Date(previewedReport.reportedContent.snapshotCapturedAt).toLocaleString()}.` : ''}
              </p>
            ) : (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                This report predates evidence snapshots. The content shown below is the current item and may have changed since the report was submitted.
              </p>
            )}
            {previewedReport.reportedContent.sourceAvailable && previewedReport.reportedContent.href ? (
              <a href={previewedReport.reportedContent.href} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-semibold text-blue-700 underline">
                Open current content
              </a>
            ) : (
              <p className="mt-3 text-sm text-slate-600">The original item is no longer available; review the preserved snapshot below.</p>
            )}
            {previewedReport.reported_item_table === 'info_blogs' && (
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                {previewedReport.reportedUser?.full_name && <span>{previewedReport.reportedUser.full_name}</span>}
                {previewedReport.reportedContent.category && <span>· {previewedReport.reportedContent.category}</span>}
                {previewedReport.reportedContent.location && <span>· {previewedReport.reportedContent.location}</span>}
                {previewedReport.reportedContent.publishedAt && (
                  <time dateTime={previewedReport.reportedContent.publishedAt}>
                    · {new Date(previewedReport.reportedContent.publishedAt).toLocaleDateString()}
                  </time>
                )}
              </div>
            )}
            {previewedReport.reason && (
              <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <span className="font-semibold">Report reason:</span> {previewedReport.reason}
              </p>
            )}
            {previewedReport.reportedContent.summary && (
              <p className="mt-4 text-sm italic text-slate-600">{previewedReport.reportedContent.summary}</p>
            )}
            {previewedReport.reportedContent.tags?.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {previewedReport.reportedContent.tags.map((tag, index) => (
                  <span key={`${tag}-${index}`} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                    {tag}
                  </span>
                ))}
              </div>
            )}
            {previewedReport.reportedContent.images?.map((image) => (
              <img
                key={image.url}
                src={image.url}
                alt={image.alt || previewedReport.reportedContent.title}
                className="mt-4 max-h-96 w-full rounded-xl object-contain"
              />
            ))}
            {previewedReport.reportedContent.videos?.map((videoUrl) => (
              <video
                key={videoUrl}
                src={videoUrl}
                controls
                preload="metadata"
                className="mt-4 max-h-96 w-full rounded-xl bg-black"
              />
            ))}
            {previewedReport.reportedContent.photoUrl && (
              <img
                src={previewedReport.reportedContent.photoUrl}
                alt="Reported content"
                className="mt-4 max-h-96 w-full rounded-xl object-contain"
              />
            )}
            {previewedReport.reportedContent.context && (
              <section className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-semibold text-slate-800">Related content context</h3>
                {(() => {
                  const context = previewedReport.reportedContent.context
                  const contextContent = context.content || {}
                  const contextTitle = contextContent.title || contextContent.name || 'Related item'
                  const contextBody = contextContent.content || contextContent.body || contextContent.excerpt || contextContent.description
                  return (
                    <>
                      <p className="mt-1 text-sm font-medium text-slate-700">{contextTitle}</p>
                      {context.contentCreatedAt && (
                        <p className="mt-1 text-xs text-slate-500">
                          Published {new Date(context.contentCreatedAt).toLocaleString()}
                        </p>
                      )}
                      {contextBody ? (
                        <div
                          className="prose prose-slate mt-2 max-w-none break-words text-sm"
                          dangerouslySetInnerHTML={{
                            __html: sanitizeReportedContentPreview(contextBody).replace(/\n/g, '<br />'),
                          }}
                        />
                      ) : null}
                    </>
                  )
                })()}
              </section>
            )}
            {previewedReport.reportedContent.editable?.content
              || previewedReport.reportedContent.editable?.body
              || previewedReport.reportedContent.excerpt ? (
              <div
                className="prose prose-slate mt-4 max-w-none break-words"
                dangerouslySetInnerHTML={{
                  __html: sanitizeReportedContentPreview(
                    previewedReport.reportedContent.editable?.content
                      || previewedReport.reportedContent.editable?.body
                      || previewedReport.reportedContent.excerpt,
                  ).replace(/\n/g, '<br />'),
                }}
              />
            ) : (
              <p className="mt-4 text-sm text-slate-700">No additional content is available.</p>
            )}
            {previewedReport.description && (
              <p className="mt-4 border-t border-slate-200 pt-4 text-sm text-slate-600">
                <span className="font-semibold">Report details:</span> {previewedReport.description}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMessage && (
        <div role={toastMessage.isError ? 'alert' : 'status'} aria-live={toastMessage.isError ? 'assertive' : 'polite'} className={`admin-toast ${toastMessage.isError ? 'admin-toast-error' : 'admin-toast-success'}`}>
          <span className="inline-block align-middle mr-2">{toastMessage.isError ? <Icon name="warning" className="w-4 h-4" /> : <Icon name="check" className="w-4 h-4" />}</span>
          <span className="align-middle">{toastMessage.message}</span>
        </div>
      )}

      <style jsx global>{`
        @keyframes slide-in {
          from { transform: translateX(100%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        .animate-slide-in {
          animation: slide-in 0.3s ease-out;
        }
        .line-clamp-2 {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .line-clamp-1 {
          display: -webkit-box;
          -webkit-line-clamp: 1;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
      `}</style>
    </div>
  );
}
