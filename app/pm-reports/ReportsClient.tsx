"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import styles from "./reports.module.css";
import PartsOrderEditor from "./PartsOrderEditor";
import { legacyPartOrder, partOrderTracking, supplierWebsiteUrl, type PartOrder, type TrackingPartOrders } from "@/lib/partsOrders";

type Category = "all" | "regular" | "proposed" | "pm" | "tugger" | "gas";
type TuggerView = "reports" | "history";
type WorkflowStatus = "complete" | "parts" | "return";
type TuggerWorkRecord = {
  itemNumber?: number;
  location?: string;
  facilityId?: string;
  customerName?: string;
  trackingNumber?: string;
  reportDate?: string;
  description?: string;
  tuggerId?: string;
  manufacturer?: string;
  serialNumber?: string;
  legacy?: boolean;
};
type GasCalibrationSheet = {
  manufacturer?: string;
  model?: string;
  serial?: string;
  gas?: string;
  tag?: string;
  range?: string;
  gasStandard?: string;
  notes?: string;
};
type CorrectiveAction = {
  id: string;
  assetTag: string;
  repairNeeded: string;
  urgency: string;
  serviceChannelWo: string;
  sourceReportId?: string;
};
type Report = {
  id: string;
  category?: string;
  reportTypeLabel?: string;
  technician?: string;
  reportDate?: string;
  facilityAddress?: string;
  trackingNumber?: string;
  baseTrackingNumber?: string;
  reportPart?: number;
  reportPartCount?: number;
  facilityId?: string;
  customerName?: string;
  fedexJob?: boolean;
  itemCount?: number;
  totalItemCount?: number;
  tuggerWorkRecords?: TuggerWorkRecord[];
  workflowStatus?: WorkflowStatus;
  partsNotes?: string;
  partsOrders?: PartOrder[] | null;
  workArrangement?: "alone" | "team";
  teamMembers?: string;
  hoursOnJob?: string;
  travelHours?: string;
  calibrationSheets?: GasCalibrationSheet[];
  manufacturer?: string;
  model?: string;
  serialNumber?: string;
  sensorType?: string;
  sensorTag?: string;
  correctiveActions?: CorrectiveAction[];
  savedAt?: string;
};
type JobHistory = { key: string; latest: Report; reports: Report[]; status: WorkflowStatus };
type ReportAttachment = {
  id: string;
  reportId: string;
  trackingNumber?: string;
  filename?: string;
  description?: string;
};
type Technician = { id: string; name: string; active: boolean };
type PmCatalogStatus = { filename: string; uploadedAt: string; groupCount: number; taskCount: number };

const TABS: { key: Category; label: string }[] = [
  { key: "all", label: "All Reports" },
  { key: "regular", label: "Regular Jobs" },
  { key: "proposed", label: "Proposed Work" },
  { key: "pm", label: "Preventive Maintenance" },
  { key: "tugger", label: "Tugger" },
  { key: "gas", label: "Gas Sensor" },
];
const REPORT_CACHE_KEY = "frontline_completed_reports_cache_v1";
const categoryOf = (report: Report) => report.category || "pm";
const statusOf = (report: Report): WorkflowStatus => report.workflowStatus || "complete";
const friendlyLoadError = (cause: unknown) => {
  const message = cause instanceof Error ? cause.message : String(cause);
  if (/<!doctype|cloudflare|error code 522|connection timed out|57014|statement timeout/i.test(message)) {
    return "The completed-report service is temporarily busy. Please use Try again.";
  }
  return message;
};
const STATUS_TABS: { key: WorkflowStatus; label: string }[] = [
  { key: "complete", label: "Job Complete" },
  { key: "parts", label: "Need Parts" },
  { key: "return", label: "Need to Return" },
];
const normalizedSearch = (value: unknown) =>
  String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const technicianIdentity = (value: unknown) => {
  const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "technician-not-entered";
  const firstName = normalizedSearch(parts[0]);
  // Historical reports contain two name variations for each of these techs.
  // Keep their reports together without rewriting the original PDFs.
  if (firstName === "jose") return "technician-jose-fonseca";
  if (firstName === "dennis") return "technician-dennis-white";
  if (parts.length === 1) return normalizedSearch(parts[0]);
  return `${normalizedSearch(parts[0])}-${normalizedSearch(parts.at(-1))}`;
};
const preferredTechnicianLabel = (key: string, entered: string) => {
  if (key === "technician-jose-fonseca") return "Jose Fonseca";
  if (key === "technician-dennis-white") return "Dennis White";
  return entered;
};
const reportMatches = (report: Report, query: string) => {
  const terms = [
    report.technician,
    report.trackingNumber,
    report.facilityId,
    report.customerName,
    report.facilityAddress,
    report.reportDate,
    report.reportTypeLabel,
  ];
  const plainQuery = query.trim().toLowerCase();
  const compactQuery = normalizedSearch(query);
  if (!plainQuery) return true;
  return terms.some((term) => {
    const value = String(term || "");
    return value.toLowerCase().includes(plainQuery) ||
      (compactQuery && normalizedSearch(value).includes(compactQuery));
  });
};
const trackingIdentity = (report: Report) => {
  const tracking = normalizedSearch(report.baseTrackingNumber || String(report.trackingNumber || "").replace(/\s+-\s+[A-Z]+$/i, ""));
  const visitDate = normalizedSearch(report.reportDate);
  return tracking ? `tracking-${tracking}-${visitDate || "date-not-entered"}` : `report-${report.id}`;
};
const reportTime = (report: Report) => {
  const reportDate = Date.parse(String(report.reportDate || ""));
  const savedAt = Date.parse(String(report.savedAt || ""));
  return { reportDate: Number.isNaN(reportDate) ? 0 : reportDate, savedAt: Number.isNaN(savedAt) ? 0 : savedAt };
};
const newestFirst = (left: Report, right: Report) => {
  const leftTime = reportTime(left);
  const rightTime = reportTime(right);
  // A report completed later should appear first, even when both reports use
  // the same job date. Fall back to the entered report date for recovered
  // historical reports that do not have a saved timestamp.
  return rightTime.savedAt - leftTime.savedAt || rightTime.reportDate - leftTime.reportDate;
};
const reportSectionOrder = (left: Report, right: Report) => {
  const leftTime = reportTime(left);
  const rightTime = reportTime(right);
  if (rightTime.reportDate !== leftTime.reportDate) return rightTime.reportDate - leftTime.reportDate;
  const leftPart = Number(left.reportPart || 0);
  const rightPart = Number(right.reportPart || 0);
  if (leftPart && rightPart && leftPart !== rightPart) return leftPart - rightPart;
  if (leftPart !== rightPart) return leftPart ? 1 : -1;
  return rightTime.savedAt - leftTime.savedAt;
};
const uniqueReportsById = (rows: Report[]) => {
  const unique = new Map<string, Report>();
  rows.forEach((report) => {
    if (report?.id) unique.set(report.id, report);
  });
  return Array.from(unique.values());
};

export default function ReportsClient() {
  const [reports, setReports] = useState<Report[]>([]);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<Category>("all");
  const [statusTab, setStatusTab] = useState<WorkflowStatus>("complete");
  const [showPartsOnOrder, setShowPartsOnOrder] = useState(false);
  const [showReceivedParts, setShowReceivedParts] = useState(false);
  const [editingPartsReportId, setEditingPartsReportId] = useState("");
  const [addingParts, setAddingParts] = useState(false);
  const [partTrackingInput, setPartTrackingInput] = useState("");
  const [trackingOrders, setTrackingOrders] = useState<TrackingPartOrders[]>([]);
  const [trackingDraft, setTrackingDraft] = useState<TrackingPartOrders | null>(null);
  const [partLocation, setPartLocation] = useState("");
  const [partLookupBusy, setPartLookupBusy] = useState(false);
  const [partLookupError, setPartLookupError] = useState("");
  const [trackingOrdersError, setTrackingOrdersError] = useState("");
  const [loadingTrackingOrders, setLoadingTrackingOrders] = useState(false);
  const [deletingPart, setDeletingPart] = useState(false);
  const [partDeleteFeedback, setPartDeleteFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const [tuggerView, setTuggerView] = useState<TuggerView>("reports");
  const [downloadingHistory, setDownloadingHistory] = useState(false);
  const [gasView, setGasView] = useState<TuggerView>("reports");
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const [editingPdfId, setEditingPdfId] = useState("");
  const [updatingId, setUpdatingId] = useState("");
  const [savingNoteId, setSavingNoteId] = useState("");
  const [partsNoteDrafts, setPartsNoteDrafts] = useState<Record<string, string>>({});
  const [savingActionsId, setSavingActionsId] = useState("");
  const [correctiveActionDrafts, setCorrectiveActionDrafts] = useState<Record<string, CorrectiveAction[]>>({});
  const [editingCustomerId, setEditingCustomerId] = useState("");
  const [editingTimeId, setEditingTimeId] = useState("");
  const [savingTimeId, setSavingTimeId] = useState("");
  const [timeDrafts, setTimeDrafts] = useState<Record<string, { jobHours: string; jobMinutes: string; travelHours: string; travelMinutes: string }>>({});
  const [savingCustomerId, setSavingCustomerId] = useState("");
  const [customerDrafts, setCustomerDrafts] = useState<Record<string, { fedexJob: boolean; customerName: string }>>({});
  const [attachments, setAttachments] = useState<ReportAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<{ report: Report; trackingNumber: string } | null>(null);
  const [attachmentDescription, setAttachmentDescription] = useState("");
  const [loadingReports, setLoadingReports] = useState(true);
  const [loadProgress, setLoadProgress] = useState({ loaded: 0, total: 0 });
  const [showTechAccess, setShowTechAccess] = useState(false);
  const [technicians, setTechnicians] = useState<Technician[]>([]);
  const [techName, setTechName] = useState("");
  const [techPin, setTechPin] = useState("");
  const [savingTech, setSavingTech] = useState(false);
  const [showPmTaskManager, setShowPmTaskManager] = useState(false);
  const [pmCatalogStatus, setPmCatalogStatus] = useState<PmCatalogStatus | null>(null);
  const [uploadingPmCatalog, setUploadingPmCatalog] = useState(false);
  const [consolidatingKey, setConsolidatingKey] = useState("");
  const attemptedLegacyConsolidations = useRef(new Set<string>());

  async function openPmTaskManager() {
    setShowPmTaskManager(true);
    setError("");
    try {
      const response = await fetch("/api/pm-task-catalog", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "PM task information could not be loaded.");
      setPmCatalogStatus(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  async function uploadPmCatalog(file: File) {
    setUploadingPmCatalog(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/pm-task-catalog", { method: "POST", body: form });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "The PM workbook could not be uploaded.");
      setPmCatalogStatus(result);
    } catch (cause) {
      setError(`PM tasks were not changed. ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setUploadingPmCatalog(false);
    }
  }

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    setError("");
    let cachedReports: Report[] = [];
    try {
      const cached = JSON.parse(localStorage.getItem(REPORT_CACHE_KEY) || "[]");
      if (Array.isArray(cached)) cachedReports = uniqueReportsById(cached.filter((report) => report?.id));
    } catch (_) {}
    if (cachedReports.length) setReports(cachedReports);
    setLoadProgress({ loaded: 0, total: 0 });
    try {
      const index: { id: string }[] = [];
      let cursor = "";
      for (let page = 0; page < 50; page += 1) {
        const listUrl = `/api/pm-reports?mode=list${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 16000);
        const listResponse = await fetch(listUrl, { cache: "no-store", signal: controller.signal }).finally(() => window.clearTimeout(timeout));
        if (!listResponse.ok) {
          const result = await listResponse.json().catch(() => ({}));
          throw new Error(result?.error || "Completed reports could not be loaded. Please try again.");
        }
        const result: { items?: { id: string }[]; hasMore?: boolean; nextCursor?: string } | { id: string }[] = await listResponse.json();
        if (Array.isArray(result)) {
          index.push(...result);
          break;
        }
        index.push(...(result.items || []));
        setLoadProgress({ loaded: 0, total: index.length });
        if (!result.hasMore || !result.nextCursor || result.nextCursor === cursor) break;
        cursor = result.nextCursor;
      }
      setLoadProgress({ loaded: 0, total: index.length });
      const chunks: string[][] = [];
      for (let offset = 0; offset < index.length; offset += 3) {
        chunks.push(index.slice(offset, offset + 3).map((item) => item.id));
      }
      const failedIds: string[] = [];
      const loadedIds = new Set<string>();
      const fetchChunk = async (ids: string[], attempts = 3): Promise<Report[] | null> => {
        for (let attempt = 0; attempt < attempts; attempt += 1) {
          try {
            const response = await fetch(`/api/pm-reports?ids=${encodeURIComponent(ids.join(","))}`, { cache: "no-store" });
            if (response.ok) return await response.json();
          } catch (_) {}
          if (attempt < attempts - 1) {
            await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          }
        }
        return null;
      };
      const addRows = (rows: Report[]) => {
        const freshRows = rows.filter((report) => {
          if (!report.id || loadedIds.has(report.id)) return false;
          loadedIds.add(report.id);
          return true;
        });
        if (!freshRows.length) return;
        setReports((current) => uniqueReportsById([...current, ...freshRows]));
        setLoadProgress((current) => ({ ...current, loaded: current.loaded + freshRows.length }));
      };
      let nextChunk = 0;
      const workers = Array.from({ length: Math.min(2, chunks.length) }, async () => {
        while (nextChunk < chunks.length) {
          const chunk = chunks[nextChunk++];
          const rows = await fetchChunk(chunk);
          if (rows) {
            addRows(rows);
            const received = new Set(rows.map((report) => report.id));
            const missing = chunk.filter((id) => !received.has(id));
            for (const reportId of missing) {
              const recovered = await fetchChunk([reportId]);
              if (recovered?.length) addRows(recovered);
              else failedIds.push(reportId);
            }
            continue;
          }
          // A single unusually large report should not prevent the rest of
          // the archive from loading. Retry every report separately and keep
          // processing later batches even if one remains temporarily slow.
          for (const reportId of chunk) {
            const recovered = await fetchChunk([reportId]);
            if (recovered?.length) addRows(recovered);
            else failedIds.push(reportId);
          }
        }
      });
      await Promise.all(workers);
      // Once the normal concurrent pass is finished, retry the remaining
      // reports one at a time. Large PDF-backed rows are much more reliable
      // when they are not competing with another metadata query.
      const stillUnavailable: string[] = [];
      for (const reportId of [...new Set(failedIds)]) {
        const recovered = await fetchChunk([reportId], 6);
        if (recovered?.length) addRows(recovered);
        else stillUnavailable.push(reportId);
      }
      if (stillUnavailable.length) {
        setError(`${stillUnavailable.length} of ${index.length} reports could not be loaded after automatic retries.`);
      }
      setReports((current) => {
        const currentIds = new Set(index.map((item) => item.id));
        const unique = uniqueReportsById(current).filter((report) => currentIds.has(report.id));
        try { localStorage.setItem(REPORT_CACHE_KEY, JSON.stringify(unique)); } catch (_) {}
        return unique;
      });
    } catch (cause) {
      setError(cachedReports.length
        ? "Showing the last saved report list while the completed-report service reconnects."
        : friendlyLoadError(cause));
    } finally {
      setLoadingReports(false);
    }
  }, []);

  useEffect(() => { void loadReports(); }, [loadReports]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("category") === "gas") setTab("gas");
    if (params.get("category") === "gas" && params.get("view") === "history") setGasView("history");
  }, []);

  useEffect(() => {
    if (loadingReports || !reports.length) return;
    let cancelled = false;
    const loadAttachments = async () => {
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          const response = await fetch("/api/pm-report-attachments", { cache: "no-store" });
          if (response.ok) {
            const rows = await response.json();
            if (!cancelled) setAttachments(rows);
            return;
          }
        } catch (_) {}
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
      }
      // Attachments are supplemental. A temporary attachment-list timeout must
      // not make a fully loaded completed-reports archive look like it failed.
    };
    void loadAttachments();
    return () => { cancelled = true; };
  }, [loadingReports, reports.length]);

  const loadTechnicians = useCallback(async () => {
    const response = await fetch("/api/pm-techs", { cache: "no-store" });
    if (!response.ok) throw new Error(await response.text());
    setTechnicians(await response.json());
  }, []);

  async function openTechAccess() {
    setShowTechAccess(true);
    setError("");
    try { await loadTechnicians(); } catch (cause) { setError(String(cause)); }
  }

  async function addTechnician(event: FormEvent) {
    event.preventDefault();
    setSavingTech(true);
    setError("");
    try {
      const response = await fetch("/api/pm-techs", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: techName, pin: techPin }),
      });
      if (!response.ok) throw new Error(await response.text());
      setTechName(""); setTechPin(""); await loadTechnicians();
    } catch (cause) { setError(`Could not add technician: ${cause instanceof Error ? cause.message : String(cause)}`); }
    finally { setSavingTech(false); }
  }

  async function setTechnicianActive(tech: Technician, active: boolean) {
    const response = await fetch("/api/pm-techs", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: tech.id, active }),
    });
    if (!response.ok) { setError(await response.text()); return; }
    await loadTechnicians();
  }

  async function deleteTechnician(tech: Technician) {
    if (!confirm(`Delete report access for ${tech.name}?`)) return;
    const response = await fetch(`/api/pm-techs?id=${encodeURIComponent(tech.id)}`, { method: "DELETE" });
    if (!response.ok) { setError(await response.text()); return; }
    await loadTechnicians();
  }

  const allJobHistories = useMemo(() => {
    const groups = new Map<string, Report[]>();
    reports.forEach((report) => {
      const key = trackingIdentity(report);
      groups.set(key, [...(groups.get(key) || []), report]);
    });
    return Array.from(groups.entries()).map(([key, groupedReports]) => {
      const sorted = [...groupedReports].sort(reportSectionOrder);
      return { key, latest: sorted[0], reports: sorted, status: statusOf(sorted[0]) } satisfies JobHistory;
    });
  }, [reports]);

  // Determine a tracking number's current status from its complete history
  // before applying category tabs. That keeps an old Need Parts/Return visit
  // from lingering in those tabs after a later report completes the job.
  const jobHistories = useMemo(() => allJobHistories.filter((history) =>
    tab === "all" || history.reports.some((report) => categoryOf(report) === tab)
  ), [allJobHistories, tab]);

  // "All Reports" is the unfiltered archive: it must include every workflow
  // status as well as every report category. A typed search also spans all
  // statuses so a report cannot disappear merely because a status tab was
  // selected earlier.
  const searchingAcrossStatuses = tab === "all" || Boolean(query.trim());
  const shown = useMemo(() => jobHistories.filter((history) =>
    (searchingAcrossStatuses || history.status === statusTab) &&
    history.reports.some((report) => reportMatches(report, query))
  ), [jobHistories, query, searchingAcrossStatuses, statusTab]);

  const technicianGroups = useMemo(() => {
    const groups = new Map<string, { label: string; histories: JobHistory[]; reportCount: number }>();
    shown.forEach((history) => {
      const technician = history.latest.technician?.trim() || "Technician not entered";
      const key = technicianIdentity(technician);
      const current = groups.get(key);
      groups.set(key, {
        label: preferredTechnicianLabel(key, current && current.label.length <= technician.length ? current.label : technician),
        histories: [...(current?.histories || []), history].sort((left, right) => newestFirst(left.latest, right.latest)),
        reportCount: (current?.reportCount || 0) + history.reports.length,
      });
    });
    return Array.from(groups.entries()).sort(([, left], [, right]) => {
      const newestComparison = newestFirst(left.histories[0].latest, right.histories[0].latest);
      return newestComparison || left.label.localeCompare(right.label, undefined, { sensitivity: "base" });
    });
  }, [shown]);

  const tuggerHistory = useMemo(
    () =>
      jobHistories
        .filter((history) => categoryOf(history.latest) === "tugger" && (searchingAcrossStatuses || history.status === statusTab))
        .flatMap((history) => history.reports)
        .flatMap((report) => {
          if (report.tuggerWorkRecords?.length) {
            return report.tuggerWorkRecords.map((item) => ({ item, report }));
          }
          return Array.from({ length: Math.max(1, report.itemCount || 1) }, (_, index) => ({
            report,
            item: {
              itemNumber: index + 1,
              location: report.facilityAddress,
              facilityId: report.facilityId,
              trackingNumber: report.trackingNumber,
              reportDate: report.reportDate,
              description: "Legacy completed report — view the PDF for the original tugger details.",
              legacy: true,
            } satisfies TuggerWorkRecord,
          }));
        })
        .filter(({ item, report }) => {
          if (reportMatches(report, query)) return true;
          const plainQuery = query.trim().toLowerCase();
          const compactQuery = normalizedSearch(query);
          return [item.tuggerId, item.manufacturer, item.serialNumber, item.description]
            .some((term) => {
              const value = String(term || "");
              return value.toLowerCase().includes(plainQuery) ||
                (compactQuery && normalizedSearch(value).includes(compactQuery));
            });
        }),
    [jobHistories, query, searchingAcrossStatuses, statusTab],
  );
  const gasHistory = useMemo(
    () =>
      jobHistories
        .filter((history) => categoryOf(history.latest) === "gas" && (searchingAcrossStatuses || history.status === statusTab))
        .flatMap((history) => history.reports)
        .flatMap((report) => {
          const sheets = report.calibrationSheets?.length
            ? report.calibrationSheets
            : [{ manufacturer: "", model: "", serial: "", gas: "", tag: "", gasStandard: "", notes: "" }];
          return sheets.map((sheet, index) => ({ sheet, report, index }));
        })
        .filter(({ sheet, report }) => {
          if (reportMatches(report, query)) return true;
          const plainQuery = query.trim().toLowerCase();
          const compactQuery = normalizedSearch(query);
          return [sheet.tag, sheet.manufacturer, sheet.model, sheet.serial, sheet.gas, sheet.gasStandard, sheet.notes]
            .some((term) => {
              const value = String(term || "");
              return value.toLowerCase().includes(plainQuery) ||
                (compactQuery && normalizedSearch(value).includes(compactQuery));
            });
        })
        .sort((left, right) => newestFirst(left.report, right.report)),
    [jobHistories, query, searchingAcrossStatuses, statusTab],
  );
  const showingParts = showPartsOnOrder || showReceivedParts;
  const tuggerHistoryMode = !showingParts && tab === "tugger" && tuggerView === "history";
  const gasHistoryMode = !showingParts && tab === "gas" && gasView === "history";
  useEffect(() => {
    const controller = new AbortController();
    setTrackingOrdersError("");
    setLoadingTrackingOrders(true);
    fetch("/api/parts-orders", { cache: "no-store", signal: controller.signal }).then(async response => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!controller.signal.aborted) setTrackingOrders(result);
    }).catch(cause => { if (!controller.signal.aborted) setTrackingOrdersError(cause.message || "Could not load tracking-number part orders."); })
      .finally(() => { if (!controller.signal.aborted) setLoadingTrackingOrders(false); });
    return () => controller.abort();
  }, []);
  const allSavedParts = useMemo(() => {
    const reported = allJobHistories.flatMap(history => history.reports.flatMap(report => {
      if (report.partsOrders == null && history.status === "complete") return [];
      const legacy = report.partsOrders == null ? legacyPartOrder(report.partsNotes) : undefined;
      return (report.partsOrders ?? (legacy ? [legacy] : []))
        .map((part, index) => ({ report, part, index, legacy: Boolean(legacy), trackingOrder: null as TrackingPartOrders | null }));
    }));
    return [...reported, ...trackingOrders.flatMap(trackingOrder => trackingOrder.partsOrders
      .map((part, index) => ({
        report: { id: `tracking-${trackingOrder.trackingNumber}`, trackingNumber: trackingOrder.trackingNumber, facilityId: trackingOrder.location } as Report,
        part, index, legacy: false, trackingOrder,
      })))];
  }, [allJobHistories, trackingOrders]);
  const outstandingParts = allSavedParts.filter(({ part }) => !part.received);
  const receivedParts = allSavedParts.filter(({ part }) => part.received);
  const visibleParts = (showReceivedParts ? receivedParts : outstandingParts).filter(({ report, part }) => reportMatches(report, query) || part.description.toLowerCase().includes(query.trim().toLowerCase()));
  const editingPartsReport = reports.find(report => report.id === editingPartsReportId);
  const partsEditorRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (showingParts && (editingPartsReportId || trackingDraft)) partsEditorRef.current?.focus();
  }, [showingParts, editingPartsReportId, trackingDraft]);

  async function savePartOrders(report: Report, partsOrders: PartOrder[]) {
    const response = await fetch("/api/pm-reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: report.id, partsOrders, previousPartsOrders: report.partsOrders ?? [] }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save part orders.");
    setReports(current => current.map(item => item.id === report.id ? { ...item, partsOrders: result.partsOrders } : item));
  }

  async function openTrackingOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const tracking = partOrderTracking(partTrackingInput);
    if (!tracking) { setPartLookupError("Enter a valid tracking number."); return; }
    setPartLookupBusy(true);
    setPartLookupError("");
    try {
      const response = await fetch(`/api/parts-orders?tracking=${encodeURIComponent(tracking)}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      const report = reports.find(item => partOrderTracking(item.baseTrackingNumber || item.trackingNumber) === tracking);
      setTrackingDraft(result);
      setPartLocation(result.location || report?.facilityId || report?.customerName || "");
    } catch (cause) { setPartLookupError(cause instanceof Error ? cause.message : "Could not open this tracking number."); }
    finally { setPartLookupBusy(false); }
  }

  async function saveTrackingOrder(record: TrackingPartOrders, partsOrders: PartOrder[], closeEditor = true) {
    const response = await fetch("/api/parts-orders", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...record, partsOrders }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save part orders.");
    setTrackingOrders(current => [...current.filter(item => item.trackingNumber !== record.trackingNumber), result]);
    if (!closeEditor) return;
    setTrackingDraft(null);
    setAddingParts(false);
    setTab("all");
    setQuery("");
  }

  async function deletePart({ report, part, index, legacy, trackingOrder }: (typeof allSavedParts)[number]) {
    if (deletingPart) return;
    const confirmation = legacy
      ? `Remove the previous order note for tracking #${report.trackingNumber} from Parts on Order?`
      : `Delete “${part.description}” from tracking #${report.trackingNumber}?`;
    if (!window.confirm(confirmation)) return;
    setDeletingPart(true);
    setPartDeleteFeedback(null);
    try {
      const remaining = (trackingOrder?.partsOrders ?? report.partsOrders ?? []).filter((_, position) => position !== index);
      if (trackingOrder) await saveTrackingOrder(trackingOrder, remaining, false);
      else await savePartOrders(report, remaining);
      setPartDeleteFeedback({ message: legacy ? "Order note removed from Parts on Order." : "Part deleted.", error: false });
    } catch (cause) {
      setPartDeleteFeedback({ message: cause instanceof Error ? cause.message : "Could not delete this part.", error: true });
    } finally { setDeletingPart(false); }
  }

  function partOrderEditor(report: Report) {
    return <PartsOrderEditor key={report.id} orders={report.partsOrders ?? []} legacyNote={report.partsOrders == null ? report.partsNotes : undefined} onSave={orders => savePartOrders(report, orders)} />;
  }

  async function downloadTuggerHistory() {
    if (loadingReports || downloadingHistory || !tuggerHistory.length) return;
    setDownloadingHistory(true);
    try {
      const { createTuggerHistoryPdf } = await import("@/lib/tuggerHistoryPdf");
      const now = new Date();
      const bytes = await createTuggerHistoryPdf(tuggerHistory.map(({ item, report }) => ({
        date: item.reportDate || report.reportDate || "",
        technician: report.technician || "",
        location: [item.facilityId || report.facilityId, item.location || report.facilityAddress].filter(Boolean).join("\n"),
        tracking: item.trackingNumber || report.trackingNumber || "",
        tugger: item.tuggerId || (item.legacy ? "See original PDF" : ""),
        manufacturer: item.manufacturer || (item.legacy ? "See original PDF" : ""),
        serial: item.serialNumber || (item.legacy ? "See original PDF" : ""),
        description: item.description || "",
      })), {
        status: searchingAcrossStatuses ? "All statuses" : STATUS_TABS.find(status => status.key === statusTab)?.label || statusTab,
        query: query.trim(),
        generatedAt: now.toLocaleString(),
      });
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `Frontline_Tugger_Work_History_${searchingAcrossStatuses ? "all-statuses" : statusTab}_${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(`Could not download tugger work history: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setDownloadingHistory(false);
    }
  }

  function openReportPdf(report: Report) {
    setError("");
    const url = `/api/pm-reports?id=${encodeURIComponent(report.id)}`;
    // Some mobile browsers deliberately return null when `noopener` is passed
    // as a window feature even though the new tab opened successfully. Open
    // synchronously from the tap, then sever the opener when a WindowProxy is
    // available so a successful mobile open is not reported as a failure.
    const pdfWindow = window.open(url, "_blank");
    if (pdfWindow) pdfWindow.opener = null;
    if (!pdfWindow) setError("Could not open PDF. Please allow pop-ups for this site and try again.");
  }

  async function consolidateReportSections(history: JobHistory) {
    if (!confirm(`Combine ${history.reports.length} legacy sections into groups of five tasks? The current report pages and attachments will be preserved.`)) return;
    setConsolidatingKey(history.key);
    setError("");
    try {
      const response = await fetch("/api/pm-reports/consolidate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: history.reports.map((report) => report.id) }),
      });
      if (!response.ok) throw new Error(await response.text());
      await loadReports();
    } catch (cause) {
      setError(`Could not combine report sections: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setConsolidatingKey("");
    }
  }

  useEffect(() => {
    if (loadingReports || consolidatingKey) return;
    const legacyHistory = allJobHistories.find((history) => {
      if (attemptedLegacyConsolidations.current.has(history.key)) return false;
      if (!history.reports.some((report) => categoryOf(report) === "pm")) return false;
      const isTargetCcraReport = history.reports.some((report) =>
        report.facilityId === "CCRA" &&
        report.reportDate === "2026-10-19" &&
        String(report.baseTrackingNumber || report.trackingNumber || "").replace(/\s+-\s+[A-Z]+$/i, "").trim() === "366744570"
      );
      if (!isTargetCcraReport) return false;
      const totalItems = Math.max(...history.reports.map((report) => Number(report.totalItemCount || report.itemCount || 0)));
      const desiredSections = Math.max(1, Math.ceil(totalItems / 5));
      return totalItems > 0 && history.reports.length > desiredSections;
    });
    if (!legacyHistory) return;
    attemptedLegacyConsolidations.current.add(legacyHistory.key);
    const repair = async () => {
      setConsolidatingKey(legacyHistory.key);
      setError("");
      try {
        const response = await fetch("/api/pm-reports/consolidate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ids: legacyHistory.reports
              .filter((report) => report.facilityId === "CCRA" && report.reportDate === "2026-10-19")
              .map((report) => report.id),
          }),
        });
        if (!response.ok) throw new Error(await response.text());
        await loadReports();
      } catch (cause) {
        setError(`Could not automatically combine old report sections: ${cause instanceof Error ? cause.message : String(cause)}`);
      } finally {
        setConsolidatingKey("");
      }
    };
    void repair();
  }, [allJobHistories, loadReports, loadingReports]);

  async function deleteReport(report: Report) {
    const label = report.trackingNumber || report.facilityId || "this report";
    if (!confirm(`Permanently delete ${label}? This cannot be undone.`)) return;
    const password = prompt("Enter the management password to delete this completed report:");
    if (!password) return;
    setDeletingId(report.id);
    setError("");
    try {
      const response = await fetch(
        `/api/pm-reports?id=${encodeURIComponent(report.id)}`,
        { method: "DELETE", headers: { "x-management-password": password } },
      );
      if (!response.ok) throw new Error(await response.text());
      setReports((current) => current.filter((item) => item.id !== report.id));
    } catch (cause) {
      setError(
        `Could not delete report: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    } finally {
      setDeletingId("");
    }
  }

  async function deletePdfPages(report: Report) {
    const entered = prompt("Enter the PDF page number(s) to delete. Use commas or a range, for example: 2,4 or 2-4");
    if (!entered) return;
    const pages = new Set<number>();
    for (const token of entered.split(/[\s,]+/).filter(Boolean)) {
      const range = token.match(/^(\d+)-(\d+)$/);
      if (range) {
        const start = Number(range[1]);
        const end = Number(range[2]);
        if (start < 1 || end < start || end - start > 100) {
          setError("Enter valid page numbers, such as 2,4 or 2-4.");
          return;
        }
        for (let page = start; page <= end; page += 1) pages.add(page);
      } else if (/^\d+$/.test(token) && Number(token) > 0) {
        pages.add(Number(token));
      } else {
        setError("Enter valid page numbers, such as 2,4 or 2-4.");
        return;
      }
    }
    const selectedPages = Array.from(pages).sort((a, b) => a - b);
    if (!selectedPages.length) return;
    if (!confirm(`Delete PDF page${selectedPages.length === 1 ? "" : "s"} ${selectedPages.join(", ")} from ${report.trackingNumber || "this report"}? This cannot be undone.`)) return;
    const password = prompt("Enter the management password to edit this completed PDF:");
    if (!password) return;
    setEditingPdfId(report.id);
    setError("");
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-management-password": password },
        body: JSON.stringify({ id: report.id, deletePdfPages: selectedPages }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Could not edit PDF");
      alert(`PDF updated. ${result.pdfPageCount} page${result.pdfPageCount === 1 ? " remains" : "s remain"}.`);
    } catch (cause) {
      setError(`Could not delete PDF page: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setEditingPdfId("");
    }
  }

  function startAttachmentUpload() {
    const entered = prompt("Enter the completed report tracking number:");
    if (!entered) return;
    const normalize = (value: unknown) => String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const report = reports.find((item) => normalize(item.trackingNumber) === normalize(entered));
    if (!report) {
      setError(`No saved completed report was found for tracking number ${entered}.`);
      return;
    }
    setError("");
    setAttachmentDescription("");
    setPendingUpload({ report, trackingNumber: entered });
  }

  async function prepareUploadFile(file: File) {
    if (!file.type.startsWith("image/") || file.size <= 2_500_000) return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    bitmap.close();
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  }

  async function uploadAttachment(file: File) {
    if (!pendingUpload) return;
    if (file.type.startsWith("image/") && categoryOf(pendingUpload.report) === "pm" && !attachmentDescription.trim()) {
      setError("Describe or identify the picture before uploading it to a Preventive Maintenance report.");
      return;
    }
    setUploading(true);
    setError("");
    try {
      const prepared = await prepareUploadFile(file);
      const form = new FormData();
      form.set("reportId", pendingUpload.report.id);
      form.set("trackingNumber", pendingUpload.trackingNumber);
      form.set("file", prepared);
      form.set("description", attachmentDescription.trim());
      const response = await fetch("/api/pm-report-attachments", { method: "POST", body: form });
      if (!response.ok) throw new Error(await response.text());
      const attachment = await response.json();
      setAttachments((current) => [attachment, ...current]);
    } catch (cause) {
      setError(`Could not upload attachment: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setUploading(false);
      setPendingUpload(null);
      setAttachmentDescription("");
    }
  }

  async function updateWorkflowStatus(report: Report, workflowStatus: WorkflowStatus) {
    if (statusOf(report) === workflowStatus) return;
    const previousStatus = statusOf(report);
    setUpdatingId(report.id);
    setError("");
    setReports((current) => current.map((item) => item.id === report.id ? { ...item, workflowStatus } : item));
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, workflowStatus }),
      });
      if (!response.ok) throw new Error(await response.text());
    } catch (cause) {
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, workflowStatus: previousStatus } : item));
      setError(`Could not update report status: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setUpdatingId("");
    }
  }

  async function savePartsNotes(report: Report) {
    const partsNotes = (partsNoteDrafts[report.id] ?? report.partsNotes ?? "").trim();
    setSavingNoteId(report.id);
    setError("");
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, partsNotes }),
      });
      if (!response.ok) throw new Error(await response.text());
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, partsNotes } : item));
      setPartsNoteDrafts((current) => ({ ...current, [report.id]: partsNotes }));
    } catch (cause) {
      setError(`Could not save parts notes: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setSavingNoteId("");
    }
  }

  const correctiveActionsFor = (report: Report) =>
    correctiveActionDrafts[report.id] ?? report.correctiveActions ?? [];
  const correctiveActionReportFor = (history: JobHistory) =>
    history.reports.find((report) => report.correctiveActions !== undefined) ?? history.latest;

  function addCorrectiveAction(report: Report) {
    const next: CorrectiveAction = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
      assetTag: "",
      repairNeeded: "",
      urgency: "This week",
      serviceChannelWo: "",
      sourceReportId: report.id,
    };
    setCorrectiveActionDrafts((current) => ({
      ...current,
      [report.id]: [...(current[report.id] ?? report.correctiveActions ?? []), next],
    }));
  }

  function updateCorrectiveAction(report: Report, actionId: string, field: keyof Omit<CorrectiveAction, "id">, value: string) {
    setCorrectiveActionDrafts((current) => ({
      ...current,
      [report.id]: (current[report.id] ?? report.correctiveActions ?? []).map((action) =>
        action.id === actionId ? { ...action, [field]: value } : action
      ),
    }));
  }

  function removeCorrectiveAction(report: Report, actionId: string) {
    setCorrectiveActionDrafts((current) => ({
      ...current,
      [report.id]: (current[report.id] ?? report.correctiveActions ?? []).filter((action) => action.id !== actionId),
    }));
  }

  async function saveCorrectiveActions(report: Report) {
    const correctiveActions = correctiveActionsFor(report).map((action) => ({
      ...action,
      assetTag: action.assetTag.trim(),
      repairNeeded: action.repairNeeded.trim(),
      urgency: action.urgency.trim(),
      serviceChannelWo: action.serviceChannelWo.trim(),
    }));
    setSavingActionsId(report.id);
    setError("");
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, correctiveActions }),
      });
      if (!response.ok) throw new Error(await response.text());
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, correctiveActions } : item));
      setCorrectiveActionDrafts((current) => ({ ...current, [report.id]: correctiveActions }));
    } catch (cause) {
      setError(`Could not save corrective actions: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setSavingActionsId("");
    }
  }

  const splitDuration = (value: string | undefined) => {
    const match = String(value || "").match(/^(\d+):([0-5]\d)$/);
    return { hours: match?.[1] || "", minutes: match ? String(Number(match[2])) : "" };
  };

  function editReportTime(report: Report) {
    const job = splitDuration(report.hoursOnJob);
    const travel = splitDuration(report.travelHours);
    setTimeDrafts((current) => ({ ...current, [report.id]: { jobHours: job.hours, jobMinutes: job.minutes, travelHours: travel.hours, travelMinutes: travel.minutes } }));
    setEditingTimeId(report.id);
  }

  async function saveReportTime(report: Report) {
    const draft = timeDrafts[report.id];
    if (!draft) return;
    const format = (hoursValue: string, minutesValue: string) => {
      const hours = Number(hoursValue);
      const minutes = Number(minutesValue);
      if (!Number.isInteger(hours) || hours < 0 || !Number.isInteger(minutes) || minutes < 0 || minutes > 59 || hours * 60 + minutes <= 0) return "";
      return `${hours}:${String(minutes).padStart(2, "0")}`;
    };
    const hoursOnJob = format(draft.jobHours, draft.jobMinutes);
    const travelHours = format(draft.travelHours, draft.travelMinutes);
    if (!hoursOnJob || !travelHours) {
      setError("Hours on Job and Travel Hours must each be greater than 0:00.");
      return;
    }
    setSavingTimeId(report.id);
    setError("");
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, hoursOnJob, travelHours }),
      });
      if (!response.ok) throw new Error(await response.text());
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, hoursOnJob, travelHours } : item));
      setEditingTimeId("");
    } catch (cause) {
      setError(`Could not save report time: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setSavingTimeId("");
    }
  }

  async function editFedExTrackingNumber(report: Report) {
    if (report.fedexJob === false) return;
    const trackingNumber = prompt("Enter the correct FedEx tracking number:", report.trackingNumber || "")?.trim();
    if (!trackingNumber || trackingNumber === report.trackingNumber) return;
    setUpdatingId(report.id);
    setError("");
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, trackingNumber }),
      });
      if (!response.ok) throw new Error(await response.text());
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, trackingNumber } : item));
    } catch (cause) {
      setError(`Could not update the FedEx tracking number: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setUpdatingId("");
    }
  }

  function editCustomer(report: Report) {
    setCustomerDrafts((current) => ({
      ...current,
      [report.id]: { fedexJob: report.fedexJob !== false, customerName: report.customerName || "" },
    }));
    setEditingCustomerId(report.id);
  }

  async function saveCustomer(report: Report) {
    const draft = customerDrafts[report.id] || { fedexJob: report.fedexJob !== false, customerName: report.customerName || "" };
    const customerName = draft.fedexJob ? "" : draft.customerName.trim();
    if (!draft.fedexJob && !customerName) {
      setError("Enter a customer name before saving a non-FedEx report.");
      return;
    }
    setSavingCustomerId(report.id);
    setError("");
    try {
      const response = await fetch("/api/pm-reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: report.id, fedexJob: draft.fedexJob, customerName }),
      });
      if (!response.ok) throw new Error(await response.text());
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, fedexJob: draft.fedexJob, customerName } : item));
      setEditingCustomerId("");
    } catch (cause) {
      setError(`Could not update the report customer: ${cause instanceof Error ? cause.message : String(cause)}`);
    } finally {
      setSavingCustomerId("");
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p>FRONTLINE PRO SERVICES</p>
          <h1>Completed Reports</h1>
        </div>
        <div className={styles.actions}>
          <a href="/pm-reports/import">Import Completed PDF</a>
          <a href="/corrective-actions">Corrective Actions</a>
          <button type="button" onClick={() => void openTechAccess()}>Manage Tech Access</button>
          <button type="button" onClick={() => void openPmTaskManager()}>Update PM Tasks</button>
          <button type="button" onClick={startAttachmentUpload} disabled={uploading}>
            {uploading ? "Uploading…" : "Upload PDF or File to Report"}
          </button>
          <button type="button" onClick={() => { setTab("all"); setQuery(""); setEditingPartsReportId(""); setAddingParts(false); setTrackingDraft(null); setShowReceivedParts(false); setShowPartsOnOrder(true); }}>Parts on Order</button>
          <a href="/pm-report">New Report</a>
          <a href="/fedex-tracker">Back to Tracker</a>
        </div>
      </header>
      <section className={styles.content}>
        {showPmTaskManager && (
          <section className={styles.pmTaskManager}>
            <div className={styles.techManagerHeader}>
              <div>
                <h2>PM Task Workbook</h2>
                <p>Upload the newest Excel PM inspection workbook. Tabs from SLIDER BED through GDU BYPASS will replace the task buttons technicians see.</p>
              </div>
              <button type="button" onClick={() => setShowPmTaskManager(false)}>Close</button>
            </div>
            <div className={styles.pmTaskStatus}>
              <strong>{pmCatalogStatus?.filename || "Loading current task workbook…"}</strong>
              {pmCatalogStatus && <span>{pmCatalogStatus.groupCount} PM sections · {pmCatalogStatus.taskCount} checklist items{pmCatalogStatus.uploadedAt ? ` · Updated ${new Date(pmCatalogStatus.uploadedAt).toLocaleString()}` : ""}</span>}
            </div>
            <label className={styles.pmWorkbookButton}>
              {uploadingPmCatalog ? "Checking and updating tasks…" : "Choose New PM Workbook"}
              <input
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={uploadingPmCatalog}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadPmCatalog(file);
                  event.currentTarget.value = "";
                }}
              />
            </label>
            <p className={styles.pmTaskNote}>The existing technician tasks stay active unless the new workbook is successfully validated and saved. Technicians receive the updated task list the next time they open a PM report.</p>
          </section>
        )}
        {pendingUpload && (
          <section className={styles.uploadPanel}>
            <div>
              <h2>Add to completed report</h2>
              <p>
                Tracking #{pendingUpload.report.trackingNumber || pendingUpload.trackingNumber}
                {pendingUpload.report.facilityId ? ` · ${pendingUpload.report.facilityId}` : ""}
              </p>
            </div>
            <div className={styles.uploadPanelActions}>
              <input value={attachmentDescription} onChange={(event) => setAttachmentDescription(event.target.value)} placeholder={`Describe or identify picture${categoryOf(pendingUpload.report) === "pm" ? " (required for PM)" : " (optional)"}`} />
              <label className={styles.chooseFileButton}>
                {uploading ? "Uploading…" : "Choose PDF, Photo, or File"}
                <input
                  type="file"
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
                  disabled={uploading}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void uploadAttachment(file);
                    event.currentTarget.value = "";
                  }}
                />
              </label>
              <button type="button" disabled={uploading} onClick={() => { setPendingUpload(null); setAttachmentDescription(""); }}>Cancel</button>
            </div>
          </section>
        )}
        {showTechAccess && (
          <section className={styles.techManager}>
            <div className={styles.techManagerHeader}>
              <div><h2>Technician Report Access</h2><p>Add a technician and assign a unique four-digit code.</p></div>
              <button type="button" onClick={() => setShowTechAccess(false)}>Close</button>
            </div>
            <form onSubmit={addTechnician}>
              <input aria-label="Technician name" placeholder="Technician full name" value={techName} onChange={(event) => setTechName(event.target.value)} required />
              <input aria-label="Four-digit code" placeholder="4-digit code" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} value={techPin} onChange={(event) => setTechPin(event.target.value.replace(/\D/g, ""))} required />
              <button disabled={savingTech}>{savingTech ? "Adding…" : "Add Technician"}</button>
            </form>
            <div className={styles.techList}>
              {technicians.map((tech) => (
                <div key={tech.id}>
                  <strong>{tech.name}</strong>
                  <label><input type="checkbox" checked={tech.active} onChange={(event) => void setTechnicianActive(tech, event.target.checked)} /> Access active</label>
                  <button type="button" onClick={() => void deleteTechnician(tech)}>Delete</button>
                </div>
              ))}
              {!technicians.length && <p>No technician access codes have been added yet.</p>}
            </div>
          </section>
        )}
        <div className={styles.tabs}>
          {TABS.map((item) => (
            <button
              key={item.key}
              className={tab === item.key ? styles.activeTab : ""}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              <span>
                {item.key === "all"
                  ? allJobHistories.length
                  : allJobHistories.filter((history) =>
                    history.reports.some((report) => categoryOf(report) === item.key)
                  ).length}
              </span>
            </button>
          ))}
        </div>

        <div className={styles.statusTabs} aria-label="Report workflow status">
          {STATUS_TABS.map((item) => {
            const count = jobHistories.filter((history) => history.status === item.key).length;
            return <button key={item.key} className={!showingParts && !searchingAcrossStatuses && statusTab === item.key ? styles.activeStatusTab : ""} onClick={() => { setShowPartsOnOrder(false); setShowReceivedParts(false); setAddingParts(false); setTrackingDraft(null); setStatusTab(item.key); }}>{item.label}<span>{count}</span></button>;
          })}
          <button type="button" aria-pressed={showPartsOnOrder} className={showPartsOnOrder ? styles.activeStatusTab : ""} onClick={() => { setEditingPartsReportId(""); setAddingParts(false); setTrackingDraft(null); setShowReceivedParts(false); setShowPartsOnOrder(true); }}>Parts on Order<span>{outstandingParts.length}</span></button>
          <button type="button" aria-pressed={showReceivedParts} className={showReceivedParts ? styles.activeStatusTab : ""} onClick={() => { setEditingPartsReportId(""); setAddingParts(false); setTrackingDraft(null); setShowPartsOnOrder(false); setShowReceivedParts(true); }}>Received Parts<span>{receivedParts.length}</span></button>
        </div>

        {!showingParts && tab === "tugger" && (
          <div className={styles.subtabs}>
            <button
              className={tuggerView === "reports" ? styles.activeSubtab : ""}
              onClick={() => setTuggerView("reports")}
            >
              Completed Tugger Reports
            </button>
            <button
              className={tuggerView === "history" ? styles.activeSubtab : ""}
              onClick={() => setTuggerView("history")}
            >
              Tugger Work History
            </button>
          </div>
        )}
        {!showingParts && tab === "gas" && (
          <div className={styles.subtabs}>
            <button className={gasView === "reports" ? styles.activeSubtab : ""} onClick={() => setGasView("reports")}>
              Completed Gas Sensor Reports
            </button>
            <button className={gasView === "history" ? styles.activeSubtab : ""} onClick={() => setGasView("history")}>
              Gas Sensor Work History
            </button>
          </div>
        )}

        <div className={styles.summary}>
          <div>
            <strong>{showingParts ? visibleParts.length : tuggerHistoryMode ? tuggerHistory.length : gasHistoryMode ? gasHistory.length : shown.length}</strong>
            <span>
              {showReceivedParts ? "received parts" : showPartsOnOrder ? "parts on order" : tuggerHistoryMode
                ? "tuggers worked on"
                : gasHistoryMode
                  ? "sensor service records"
                : tab === "all"
                  ? "completed jobs"
                  : TABS.find((item) => item.key === tab)?.label}
            </span>
          </div>
          <input
            aria-label="Search reports"
            placeholder={
              showingParts ? "Search location, tracking number, or part…" : tuggerHistoryMode
                ? "Search technician, tracking, tugger, serial…"
                : gasHistoryMode
                  ? "Search location ID, sensor tag, serial…"
                : "Search technician or tracking number…"
            }
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {tuggerHistoryMode && (
          <div className={styles.historyDownload}>
            <button type="button" className={styles.pdfLinkButton} disabled={loadingReports || downloadingHistory || !tuggerHistory.length} onClick={() => void downloadTuggerHistory()}>
              {downloadingHistory ? "Preparing PDF…" : "Download History PDF"}
            </button>
            <span>{searchingAcrossStatuses ? "Downloads matching work-history rows across all statuses." : "Downloads the work-history rows matching the selected status."}</span>
          </div>
        )}
        {!showingParts && searchingAcrossStatuses && (
          <p className={styles.searchScope}>{query.trim() ? "Searching" : "Showing"} Job Complete, Need Parts, and Need to Return</p>
        )}

        {loadingReports && (
          <div className={styles.fileProgress} role="status" aria-live="polite">
            <strong>
              {loadProgress.total
                ? `Loading completed reports — ${loadProgress.loaded} of ${loadProgress.total}`
                : "Finding saved completed reports…"}
            </strong>
            {loadProgress.total
              ? <progress max={loadProgress.total} value={loadProgress.loaded} />
              : <progress />}
          </div>
        )}
        {!loadingReports && error && (
          <p className={styles.error}>
            {error} <button type="button" onClick={() => void loadReports()}>Try again</button>
          </p>
        )}

        {showingParts ? (
          <section aria-label={showReceivedParts ? "Received Parts" : "Parts on Order"}>
            {showPartsOnOrder && <p className={styles.partsOrderHint}>
              <button type="button" className={styles.pdfLinkButton} aria-expanded={addingParts} aria-controls="add-part-order" disabled={loadingTrackingOrders || partLookupBusy || deletingPart} onClick={() => { setPartTrackingInput(""); setPartLookupError(""); setTrackingDraft(null); setEditingPartsReportId(""); setAddingParts(true); }}>Add Part on Order</button>
            </p>}
            {loadingTrackingOrders && <p role="status">Loading parts saved by tracking number…</p>}
            {trackingOrdersError && <p role="alert" className={styles.error}>{trackingOrdersError}</p>}
            {partDeleteFeedback && <p role={partDeleteFeedback.error ? "alert" : "status"} className={partDeleteFeedback.error ? styles.error : styles.partsOrderHint}>{partDeleteFeedback.message}</p>}
            {(addingParts || trackingDraft) && <section id="add-part-order" ref={partsEditorRef} tabIndex={-1} className={`${styles.partsNotesEditor} ${styles.partJobPicker}`}>
              {addingParts && !trackingDraft && <form className={styles.partOrderEditor} onSubmit={openTrackingOrder}>
                <label htmlFor="part-tracking">Tracking number</label>
                <input id="part-tracking" maxLength={64} required value={partTrackingInput} disabled={partLookupBusy} onChange={event => setPartTrackingInput(event.target.value)} />
                <p>You can enter a tracking number before a visit or report exists.</p>
                <button type="submit" disabled={partLookupBusy}>{partLookupBusy ? "Opening…" : "Continue"}</button>
                {partLookupError && <p role="alert">{partLookupError}</p>}
              </form>}
              {trackingDraft && <>
                <strong>Tracking #{trackingDraft.trackingNumber}</strong>
                <label htmlFor="part-location">Location (if known)</label>
                <input id="part-location" maxLength={250} value={partLocation} onChange={event => setPartLocation(event.target.value)} />
                <PartsOrderEditor key={`${trackingDraft.trackingNumber}-${addingParts ? "add" : "edit"}`} orders={trackingDraft.partsOrders} startWithPart={addingParts} detailsChanged={partLocation !== trackingDraft.location} onSave={orders => saveTrackingOrder({ ...trackingDraft, location: partLocation }, orders)} />
              </>}
              <button type="button" disabled={partLookupBusy} onClick={() => { setAddingParts(false); setTrackingDraft(null); }}>Close order form</button>
            </section>}
            {visibleParts.length > 0 && <div className={styles.historyWrap}>
              <table className={styles.partOrdersTable}>
                <thead><tr><th>Location</th><th>Tracking #</th><th>Part description</th><th>Price</th><th>Ordered date</th><th>Expected delivery</th><th>Order details</th></tr></thead>
                <tbody>{visibleParts.map(row => {
                  const { report, part, index, legacy, trackingOrder } = row;
                  return <tr key={`${report.id}-${index}`}>
                  <td><strong>{report.customerName || report.facilityId || "Not recorded"}</strong>{report.facilityAddress && <small>{report.facilityAddress}</small>}</td>
                  <td>{report.trackingNumber || "Not recorded"}</td>
                  <td>{legacy && <small>Previous order note</small>}{part.description}{supplierWebsiteUrl(part.supplierWebsite) && <small><a href={supplierWebsiteUrl(part.supplierWebsite)} target="_blank" rel="noopener noreferrer">Supplier website</a></small>}</td>
                  <td>{part.price ? Number(part.price).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "Not recorded"}</td>
                  <td>{part.orderedOn || "Not recorded"}</td>
                  <td>{part.expectedOn || "Not recorded"}</td>
                  <td><div className={styles.partOrderButtons}><button type="button" className={styles.pdfLinkButton} disabled={deletingPart || partLookupBusy || (Boolean(trackingOrder) && loadingTrackingOrders)} onClick={() => {
                    setAddingParts(false);
                    setTrackingDraft(trackingOrder);
                    setPartLocation(trackingOrder?.location || "");
                    setEditingPartsReportId(trackingOrder ? "" : report.id);
                  }}>Update order</button>
                    <button type="button" className={styles.deletePartButton} disabled={deletingPart || addingParts || Boolean(trackingDraft) || Boolean(editingPartsReportId) || (trackingOrder ? loadingTrackingOrders : loadingReports)} onClick={() => void deletePart(row)}>Delete part</button>
                  </div></td>
                </tr>;
                })}</tbody>
              </table>
            </div>}
            {!addingParts && editingPartsReport && <section ref={partsEditorRef} tabIndex={-1} className={styles.partsNotesEditor}>
              <strong>{editingPartsReport.customerName || editingPartsReport.facilityId} · Tracking #{editingPartsReport.trackingNumber}</strong>
              {partOrderEditor(editingPartsReport)}
              <button type="button" onClick={() => setEditingPartsReportId("")}>Close order details</button>
            </section>}
            {!loadingReports && !loadingTrackingOrders && !trackingOrdersError && !visibleParts.length && <p className={styles.empty}>No {showReceivedParts ? "received parts" : "parts on order"} match this view.</p>}
          </section>
        ) : gasHistoryMode ? (
          <div className={styles.gasHistoryWrap}>
            <table className={styles.gasHistoryTable}>
              <thead><tr><th>Date</th><th>Location ID</th><th>Address</th><th>Sensor Location / Tag</th><th>Manufacturer</th><th>Model</th><th>Serial #</th><th>Target Gas</th><th>Gas Standard</th><th>Technician</th><th>Tracking #</th><th>Notes</th><th>Report</th><th>New Report</th></tr></thead>
              <tbody>
                {gasHistory.map(({ sheet, report, index }) => (
                  <tr key={`${report.id}-sensor-${index}`}>
                    <td>{report.reportDate || "—"}</td>
                    <td><strong>{report.facilityId || report.customerName || "—"}</strong></td>
                    <td>{report.facilityAddress || "—"}</td>
                    <td>{sheet.tag || report.sensorTag || "See PDF"}</td>
                    <td>{sheet.manufacturer || report.manufacturer || "See PDF"}</td>
                    <td>{sheet.model || report.model || "See PDF"}</td>
                    <td>{sheet.serial || report.serialNumber || "See PDF"}</td>
                    <td>{sheet.gas || report.sensorType || "See PDF"}</td>
                    <td>{sheet.gasStandard || "See PDF"}</td>
                    <td>{report.technician || "—"}</td>
                    <td>{report.trackingNumber || "—"}</td>
                    <td className={styles.description}>{sheet.notes || "—"}</td>
                    <td><button type="button" className={styles.pdfLinkButton} onClick={() => void openReportPdf(report)}>View PDF</button></td>
                    <td><a href={`/gas-sensor-report?copy=${encodeURIComponent(report.id)}`}>Use for New Report</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tuggerHistoryMode ? (
          <div className={styles.historyWrap}>
            <table className={styles.historyTable}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Technician</th>
                  <th>Location</th>
                  <th>Tracking #</th>
                  <th>Tugger #</th>
                  <th>Manufacturer</th>
                  <th>Serial #</th>
                  <th>Description of Work</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody>
                {tuggerHistory.map(({ item, report }, index) => (
                  <tr key={`${report.id}-${item.itemNumber || index}`}>
                    <td>{item.reportDate || report.reportDate || "—"}</td>
                    <td>{report.technician || "—"}</td>
                    <td>
                      <strong>{item.facilityId || report.facilityId || "—"}</strong>
                      <span>{item.location || report.facilityAddress || ""}</span>
                    </td>
                    <td>{item.trackingNumber || report.trackingNumber || "—"}</td>
                    <td>{item.tuggerId || (item.legacy ? "See PDF" : "—")}</td>
                    <td>{item.manufacturer || (item.legacy ? "See PDF" : "—")}</td>
                    <td>{item.serialNumber || (item.legacy ? "See PDF" : "—")}</td>
                    <td className={styles.description}>{item.description || "—"}</td>
                    <td>
                      <button type="button" className={styles.pdfLinkButton} onClick={() => void openReportPdf(report)}>View PDF</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={styles.list}>
            {technicianGroups.map(([technicianKey, group], groupIndex) => (
              <details className={styles.technicianGroup} key={technicianKey} open={query.trim() ? true : groupIndex === 0}>
                <summary>
                  <span>{group.label}</span>
                  <strong>{group.histories.length} {group.histories.length === 1 ? "job" : "jobs"} · {group.reportCount} {group.reportCount === 1 ? "report" : "reports"}</strong>
                </summary>
                <div className={styles.technicianReports}>
                  {group.histories.map((history, historyIndex) => (
                    <details className={styles.jobHistory} key={history.key} open={query.trim() ? true : groupIndex === 0 && historyIndex === 0}>
                      <summary>
                        <span>
                          <strong>{history.latest.customerName || history.latest.facilityId || "Customer"}</strong>
                          <small>Tracking #{history.latest.trackingNumber || "not entered"}</small>
                        </span>
                        <b>{history.reports.length} {history.reports.length === 1 ? "report" : "reports"}</b>
                      </summary>
                      {categoryOf(history.latest) === "pm" && history.reports.length > Math.max(1, Math.ceil(Math.max(...history.reports.map((report) => Number(report.totalItemCount || report.itemCount || 0))) / 5)) && (
                        <button type="button" className={styles.editPdfButton} disabled={consolidatingKey === history.key} onClick={() => void consolidateReportSections(history)}>
                          {consolidatingKey === history.key ? "Combining sections…" : "Fix sections — 5 tasks each"}
                        </button>
                      )}
                      {(history.status === "parts" || history.status === "return" || history.reports.some(report => report.partsOrders?.length)) && (
                        <section className={styles.partsNotesEditor}>
                          <label htmlFor={`parts-notes-${history.latest.id}`}>Parts Notes</label>
                          <p>Record parts ordered, order dates, expected arrival, and follow-up details.</p>
                          <textarea
                            id={`parts-notes-${history.latest.id}`}
                            maxLength={5000}
                            placeholder="Example: Ordered replacement control board on 9/1. Expected delivery 9/6."
                            value={partsNoteDrafts[history.latest.id] ?? history.latest.partsNotes ?? ""}
                            onChange={(event) => setPartsNoteDrafts((current) => ({ ...current, [history.latest.id]: event.target.value }))}
                          />
                          <button type="button" disabled={savingNoteId === history.latest.id} onClick={() => void savePartsNotes(history.latest)}>
                            {savingNoteId === history.latest.id ? "Saving…" : "Save Parts Notes"}
                          </button>
                          {partOrderEditor(history.latest)}
                          {history.reports.filter(report => report.id !== history.latest.id && (report.partsOrders?.length || legacyPartOrder(report.partsNotes))).map(report => <details key={report.id}>
                            <summary>Part orders from {report.reportDate || "earlier report"}</summary>
                            {partOrderEditor(report)}
                          </details>)}
                        </section>
                      )}
                      <details className={styles.correctiveActions}>
                        <summary>
                          <span>Corrective Actions Needed</span>
                          <strong>{correctiveActionsFor(correctiveActionReportFor(history)).length}</strong>
                        </summary>
                        <div className={styles.correctiveActionsBody}>
                          <div className={styles.correctiveActionsTableWrap}>
                            <table>
                              <thead>
                                <tr><th>Asset / Tag</th><th>Repair Needed</th><th>Urgency</th><th>SC WO #</th><th>Report</th><th><span className={styles.srOnly}>Delete</span></th></tr>
                              </thead>
                              <tbody>
                                {correctiveActionsFor(correctiveActionReportFor(history)).map((action) => (
                                  <tr key={action.id}>
                                    <td><input aria-label="Asset or tag number" value={action.assetTag} onChange={(event) => updateCorrectiveAction(correctiveActionReportFor(history), action.id, "assetTag", event.target.value)} /></td>
                                    <td><textarea aria-label="Repair needed" value={action.repairNeeded} onChange={(event) => updateCorrectiveAction(correctiveActionReportFor(history), action.id, "repairNeeded", event.target.value)} /></td>
                                    <td>
                                      <select aria-label="Urgency" value={action.urgency} onChange={(event) => updateCorrectiveAction(correctiveActionReportFor(history), action.id, "urgency", event.target.value)}>
                                        <option>Immediate</option><option>24–72 hours</option><option>This week</option><option>1–2 weeks</option><option>Planned</option>
                                      </select>
                                    </td>
                                    <td><input aria-label="ServiceChannel work order number" value={action.serviceChannelWo} onChange={(event) => updateCorrectiveAction(correctiveActionReportFor(history), action.id, "serviceChannelWo", event.target.value)} /></td>
                                    <td><button type="button" className={styles.viewActionReportButton} onClick={() => void openReportPdf(history.reports.find((item) => item.id === action.sourceReportId) || correctiveActionReportFor(history))}>View PDF</button></td>
                                    <td><button type="button" className={styles.deleteActionButton} onClick={() => removeCorrectiveAction(correctiveActionReportFor(history), action.id)}>Delete</button></td>
                                  </tr>
                                ))}
                                {!correctiveActionsFor(correctiveActionReportFor(history)).length && <tr><td colSpan={6} className={styles.noCorrectiveActions}>No corrective actions entered for this job.</td></tr>}
                              </tbody>
                            </table>
                          </div>
                          <div className={styles.correctiveActionsButtons}>
                            <button type="button" onClick={() => addCorrectiveAction(correctiveActionReportFor(history))}>+ Add Line</button>
                            <button type="button" className={styles.saveActionsButton} disabled={savingActionsId === correctiveActionReportFor(history).id} onClick={() => void saveCorrectiveActions(correctiveActionReportFor(history))}>{savingActionsId === correctiveActionReportFor(history).id ? "Saving…" : "Save Corrective Actions"}</button>
                          </div>
                        </div>
                      </details>
                      <div className={styles.jobHistoryReports}>
                  {history.reports.map((report, reportIndex) => (
                    <article key={report.id}>
                      <div>
                        <p className={styles.eyebrow}>
                          {report.reportTypeLabel || "Preventive Maintenance Report"}
                        </p>
                        <h2>
                          {report.customerName || report.facilityId || "Customer"} ·{" "}
                          {report.trackingNumber || "No tracking number"}
                        </h2>
                        <p>{report.facilityAddress || "Address not entered"}</p>
                        <p>
                          {report.technician || "Technician not entered"} ·{" "}
                          {report.reportDate || "No date"} · {report.itemCount || 0} items
                        </p>
                        {report.workArrangement && <p>{report.workArrangement === "team" ? `With team: ${report.teamMembers || "Names not entered"}` : "Worked alone"}</p>}
                        {(report.hoursOnJob || report.travelHours) && <p><strong>Hours on Job:</strong> {report.hoursOnJob || "—"} · <strong>Travel Hours:</strong> {report.travelHours || "—"}</p>}
                        {editingTimeId === report.id && <section className={styles.timeEditor}>
                          <div><strong>Hours on Job</strong><span><input aria-label="Hours on job hours" type="number" min="0" step="1" value={timeDrafts[report.id]?.jobHours ?? ""} onChange={(event) => setTimeDrafts((current) => ({ ...current, [report.id]: { ...current[report.id], jobHours: event.target.value } }))} /><b>:</b><input aria-label="Hours on job minutes" type="number" min="0" max="59" step="1" value={timeDrafts[report.id]?.jobMinutes ?? ""} onChange={(event) => setTimeDrafts((current) => ({ ...current, [report.id]: { ...current[report.id], jobMinutes: event.target.value } }))} /></span></div>
                          <div><strong>Travel Hours</strong><span><input aria-label="Travel hours hours" type="number" min="0" step="1" value={timeDrafts[report.id]?.travelHours ?? ""} onChange={(event) => setTimeDrafts((current) => ({ ...current, [report.id]: { ...current[report.id], travelHours: event.target.value } }))} /><b>:</b><input aria-label="Travel hours minutes" type="number" min="0" max="59" step="1" value={timeDrafts[report.id]?.travelMinutes ?? ""} onChange={(event) => setTimeDrafts((current) => ({ ...current, [report.id]: { ...current[report.id], travelMinutes: event.target.value } }))} /></span></div>
                          <p>Hours : Minutes — each time must be greater than 0:00.</p>
                          <div className={styles.timeEditorButtons}><button type="button" disabled={savingTimeId === report.id} onClick={() => void saveReportTime(report)}>{savingTimeId === report.id ? "Saving…" : "Save Time"}</button><button type="button" onClick={() => setEditingTimeId("")}>Cancel</button></div>
                        </section>}
                        {editingCustomerId === report.id && <section className={styles.customerEditor}>
                          <label className={styles.fedexJobCheck}><input type="checkbox" checked={(customerDrafts[report.id]?.fedexJob ?? report.fedexJob) !== false} onChange={(event) => setCustomerDrafts((current) => ({ ...current, [report.id]: { fedexJob: event.target.checked, customerName: current[report.id]?.customerName ?? report.customerName ?? "" } }))} /><span>FedEx Job</span></label>
                          {(customerDrafts[report.id]?.fedexJob ?? report.fedexJob) === false && <label>Customer name<input autoFocus maxLength={250} value={customerDrafts[report.id]?.customerName ?? report.customerName ?? ""} onChange={(event) => setCustomerDrafts((current) => ({ ...current, [report.id]: { fedexJob: false, customerName: event.target.value } }))} placeholder="Enter customer name" /></label>}
                          <div><button type="button" disabled={savingCustomerId === report.id} onClick={() => void saveCustomer(report)}>{savingCustomerId === report.id ? "Saving…" : "Save Customer"}</button><button type="button" className={styles.cancelCustomerButton} onClick={() => setEditingCustomerId("")}>Cancel</button></div>
                        </section>}
                        {reportIndex > 0 && <p className={styles.priorReport}>Prior visit · {STATUS_TABS.find((item) => item.key === statusOf(report))?.label}</p>}
                        {report.partsNotes && <div className={styles.savedPartsNotes}><strong>Parts Notes</strong><span>{report.partsNotes}</span></div>}
                        {attachments.some((attachment) => attachment.reportId === report.id) && (
                          <div className={styles.attachments}>
                            <strong>Attachments</strong>
                            {attachments.filter((attachment) => attachment.reportId === report.id).map((attachment) => (
                              <a key={attachment.id} target="_blank" rel="noreferrer" href={`/api/pm-report-attachments?id=${encodeURIComponent(attachment.id)}`}>
                                {attachment.description || attachment.filename || "Open attachment"}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className={styles.reportActions}>
                        <div className={styles.statusChecks} aria-label="Report status">
                          {STATUS_TABS.map((item) => (
                            <label key={item.key}>
                              <input
                                type="checkbox"
                                checked={statusOf(report) === item.key}
                                disabled={updatingId === report.id}
                                onChange={() => updateWorkflowStatus(report, item.key)}
                              />
                              <span>{item.label}</span>
                            </label>
                          ))}
                        </div>
                        <button type="button" className={styles.pdfLinkButton} onClick={() => void openReportPdf(report)}>View PDF</button>
                        <button type="button" className={styles.editCustomerButton} disabled={uploading} onClick={() => { setError(""); setAttachmentDescription(""); setPendingUpload({ report, trackingNumber: report.trackingNumber || "" }); }}>
                          Add File
                        </button>
                        <button type="button" className={styles.editPdfButton} disabled={editingPdfId === report.id} onClick={() => void deletePdfPages(report)}>
                          {editingPdfId === report.id ? "Updating PDF…" : "Delete PDF Page"}
                        </button>
                        {report.fedexJob !== false && (
                          <button type="button" className={styles.editCustomerButton} disabled={updatingId === report.id} onClick={() => void editFedExTrackingNumber(report)}>
                            Edit Tracking #
                          </button>
                        )}
                        <button type="button" className={styles.editCustomerButton} onClick={() => editCustomer(report)}>Edit Customer</button>
                        {(technicianIdentity(report.technician).startsWith("leo") || report.hoursOnJob || report.travelHours) && <button type="button" className={styles.editCustomerButton} onClick={() => editReportTime(report)}>Edit Time</button>}
                        <button
                          type="button"
                          onClick={() => deleteReport(report)}
                          disabled={deletingId === report.id}
                        >
                          {deletingId === report.id ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </article>
                  ))}
                      </div>
                    </details>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}

        {!showingParts && !loadingReports && !error && (tuggerHistoryMode ? tuggerHistory.length === 0 : gasHistoryMode ? gasHistory.length === 0 : shown.length === 0) && (
          <p className={styles.empty}>
            {tuggerHistoryMode
              ? "No Tugger work-history records yet. New completed Tugger reports will be added automatically."
              : gasHistoryMode
                ? "No Gas Sensor work-history records found for this location or search."
              : "No completed reports found in this category."}
          </p>
        )}
      </section>
    </main>
  );
}
