import { useState, type ChangeEvent } from "react";
import {
  analyzeDocuments,
  getFriendlyErrorMessage,
  uploadDocument,
  type AnalyzeDocumentsResponse,
  type ChecklistStatus,
  type DocumentType,
  type LanguageCode,
  type NameCheckStatus,
  type ServiceItem,
} from "../services/api.ts";

const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

interface UploadedFileEntry {
  localId: string;
  name: string;
  sizeBytes: number;
  fileType: string;
  documentId?: string;
  status: "uploading" | "uploaded" | "error";
  error?: string;
}

interface DocumentsPanelProps {
  language: LanguageCode;
  services: ServiceItem[];
  servicesLoaded: boolean;
  defaultApplicantName?: string;
}

const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  aadhaar: "Aadhaar",
  voter_id: "Voter ID",
  family_card: "Family / Ration card",
  salary_certificate: "Salary certificate",
  income_certificate: "Income certificate",
  self_declaration: "Self-declaration",
  unknown: "Unrecognized document",
};

const CHECKLIST_LABELS: Record<ChecklistStatus, string> = {
  found: "Found",
  missing: "Missing",
  check_manually: "Check manually",
};

const NAME_STATUS_LABELS: Record<NameCheckStatus, string> = {
  match: "Looks consistent",
  minor_difference: "Minor difference",
  possible_mismatch: "Please check",
  cannot_compare: "Can’t compare",
};

const NAME_REASON_LABELS: Record<string, string> = {
  same_name: "Names match across both entries.",
  initial_missing: "One entry leaves out an initial.",
  initial_expanded: "An initial appears expanded to a full name.",
  initials_differ: "Initials differ — double-check if both belong to the applicant.",
  extra_name_part: "One entry has an extra name part — worth verifying.",
  spelling_differs: "Minor spelling variation detected — worth checking.",
  names_differ: "Names look different — verify before submitting.",
  different_scripts: "Written in different scripts, so they weren’t compared.",
  name_unclear: "One of the names wasn’t clear enough to compare.",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileExtBadge(name: string, fileType?: string): "PDF" | "IMG" {
  if (fileType === "pdf" || name.toLowerCase().endsWith(".pdf")) return "PDF";
  return "IMG";
}

function isAllowedFile(file: File): boolean {
  if (ALLOWED_MIME_TYPES.has(file.type)) return true;
  return /\.(pdf|jpe?g|png)$/i.test(file.name);
}

export default function DocumentsPanel({
  language,
  services,
  servicesLoaded,
  defaultApplicantName = "",
}: DocumentsPanelProps) {
  const [entries, setEntries] = useState<UploadedFileEntry[]>([]);
  const [serviceId, setServiceId] = useState("income_certificate");
  const [applicantName, setApplicantName] = useState(defaultApplicantName);
  const [analyzing, setAnalyzing] = useState(false);
  const [panelError, setPanelError] = useState("");
  const [analysis, setAnalysis] = useState<AnalyzeDocumentsResponse | null>(null);

  const selectedServiceId = services.some((s) => s.id === serviceId)
    ? serviceId
    : services[0]?.id ?? "income_certificate";

  const uploadedIds = entries
    .filter((e) => e.status === "uploaded" && e.documentId)
    .map((e) => e.documentId as string);

  const hasUploading = entries.some((e) => e.status === "uploading");

  const docNameById = new Map(
    entries.filter((e) => e.documentId).map((e) => [e.documentId as string, e.name])
  );

  function labelForEntity(id: string): string {
    if (id === "applicant") return "Applicant";
    return docNameById.get(id) ?? id.slice(0, 6);
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const fileList = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!fileList.length) return;

    setPanelError("");
    const remainingSlots = MAX_FILES - entries.length;
    if (remainingSlots <= 0) {
      setPanelError(`You can analyze up to ${MAX_FILES} files at a time.`);
      return;
    }

    const toProcess = fileList.slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      setPanelError(`Only the first ${remainingSlots} file(s) were added (max ${MAX_FILES}).`);
    }

    for (const file of toProcess) {
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (file.size === 0) {
        setEntries((all) => [
          ...all,
          {
            localId,
            name: file.name,
            sizeBytes: file.size,
            fileType: fileExtBadge(file.name).toLowerCase(),
            status: "error",
            error: "This file is empty.",
          },
        ]);
        continue;
      }

      if (file.size > MAX_BYTES) {
        setEntries((all) => [
          ...all,
          {
            localId,
            name: file.name,
            sizeBytes: file.size,
            fileType: fileExtBadge(file.name).toLowerCase(),
            status: "error",
            error: "File exceeds 5 MB limit.",
          },
        ]);
        continue;
      }

      if (!isAllowedFile(file)) {
        setEntries((all) => [
          ...all,
          {
            localId,
            name: file.name,
            sizeBytes: file.size,
            fileType: fileExtBadge(file.name).toLowerCase(),
            status: "error",
            error: "Only PDF, JPG, and PNG are supported.",
          },
        ]);
        continue;
      }

      setEntries((all) => [
        ...all,
        {
          localId,
          name: file.name,
          sizeBytes: file.size,
          fileType: fileExtBadge(file.name).toLowerCase(),
          status: "uploading",
        },
      ]);

      try {
        const res = await uploadDocument(file);
        setEntries((all) =>
          all.map((entry) =>
            entry.localId === localId
              ? {
                  ...entry,
                  documentId: res.document_id,
                  fileType: res.file_type,
                  sizeBytes: res.size_bytes,
                  status: "uploaded",
                }
              : entry
          )
        );
        setAnalysis(null);
      } catch (err) {
        const message = getFriendlyErrorMessage(err, "Upload failed.");
        setEntries((all) =>
          all.map((entry) =>
            entry.localId === localId
              ? { ...entry, status: "error", error: message }
              : entry
          )
        );
      }
    }
  }

  function removeEntry(localId: string) {
    setEntries((all) => all.filter((e) => e.localId !== localId));
    setAnalysis(null);
    setPanelError("");
  }

  async function runAnalysis() {
    if (!uploadedIds.length || analyzing) return;
    setAnalyzing(true);
    setPanelError("");
    try {
      const result = await analyzeDocuments({
        document_ids: uploadedIds,
        service_id: selectedServiceId,
        language,
        applicant_name: applicantName.trim() || undefined,
      });
      setAnalysis(result);
    } catch (err) {
      setAnalysis(null);
      setPanelError(
        getFriendlyErrorMessage(err, "Couldn’t analyze the uploaded documents.")
      );
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <aside className="docs-panel" aria-label="My documents">
      <div className="docs-header">
        <h3>My documents</h3>
        <span className="count-badge" title={`${uploadedIds.length} ready to analyze`}>
          {entries.length}/{MAX_FILES}
        </span>
      </div>

      <div className="docs-controls">
        <label className="docs-field">
          <span>Service</span>
          <select
            value={selectedServiceId}
            onChange={(e) => {
              setServiceId(e.target.value);
              setAnalysis(null);
            }}
          >
            {services.length > 0 ? (
              services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.service_code})
                </option>
              ))
            ) : (
              <option value="income_certificate">Income Certificate (REV-103)</option>
            )}
          </select>
        </label>

        <label className="docs-field">
          <span>Applicant name (optional)</span>
          <input
            type="text"
            maxLength={100}
            placeholder="For name check"
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
          />
        </label>
      </div>

      <label className="upload">
        <span className="upload-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="17 8 12 3 7 8" />
            <line x1="12" y1="3" x2="12" y2="15" />
          </svg>
        </span>
        <span className="upload-title">Add PDF, JPG, or PNG</span>
        <span className="upload-sub">Up to 5 MB · Max 5 pages · Kept 15 min</span>
        <input
          type="file"
          accept=".pdf,image/jpeg,image/png"
          multiple
          hidden
          onChange={(e) => void handleFileSelect(e)}
        />
      </label>

      {entries.length > 0 ? (
        <ul className="file-list">
          {entries.map((entry) => (
            <li
              key={entry.localId}
              className={`file-item file-item-${entry.status}`}
            >
              <div className="file-item-main">
                <span
                  className={
                    fileExtBadge(entry.name, entry.fileType) === "PDF"
                      ? "file-badge pdf"
                      : "file-badge img"
                  }
                >
                  {fileExtBadge(entry.name, entry.fileType)}
                </span>
                <div className="file-meta">
                  <span className="file-name" title={entry.name}>
                    {entry.name}
                  </span>
                  <span className="file-sub">
                    {entry.status === "uploading" && "Uploading…"}
                    {entry.status === "uploaded" &&
                      `${formatBytes(entry.sizeBytes)} · Ready`}
                    {entry.status === "error" && "Failed"}
                  </span>
                </div>
                <button
                  type="button"
                  className="file-remove"
                  aria-label={`Remove ${entry.name}`}
                  onClick={() => removeEntry(entry.localId)}
                >
                  ×
                </button>
              </div>
              {entry.error && <p className="file-error-text">{entry.error}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="docs-empty">
          Upload sample documents with fake data to check your requirements.
        </p>
      )}

      {panelError && (
        <p className="docs-alert" role="alert">
          {panelError}
        </p>
      )}

      <button
        type="button"
        className="btn-primary btn-analyze"
        onClick={() => void runAnalysis()}
        disabled={!uploadedIds.length || hasUploading || analyzing}
      >
        {analyzing
          ? "Analyzing…"
          : hasUploading
            ? "Uploading…"
            : `Analyze documents${uploadedIds.length ? ` (${uploadedIds.length})` : ""}`}
      </button>

      {analysis && (
        <div className="analysis-results" aria-live="polite">
          {analysis.checklist.length > 0 && (
            <section className="analysis-section">
              <h4>Checklist</h4>
              <ul className="checklist-list">
                {analysis.checklist.map((item) => (
                  <li key={item.id} className="checklist-row">
                    <div className="checklist-text">
                      <span>{item.label}</span>
                      {!item.required && (
                        <span className="optional-tag">Optional</span>
                      )}
                    </div>
                    <span className={`status-pill status-${item.status}`}>
                      {CHECKLIST_LABELS[item.status]}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analysis.name_checks.length > 0 && (
            <section className="analysis-section">
              <h4>Name check</h4>
              <p className="analysis-hint">
                Flags are only reminders to double-check — never a rejection.
              </p>
              <ul className="namecheck-list">
                {analysis.name_checks.map((check, idx) => (
                  <li
                    key={`${check.first}-${check.second}-${idx}`}
                    className={`namecheck-card check-${check.status}`}
                  >
                    <div className="namecheck-top">
                      <span className="namecheck-pair">
                        {labelForEntity(check.first)} ↔ {labelForEntity(check.second)}
                      </span>
                      <span className={`status-pill status-${check.status}`}>
                        {NAME_STATUS_LABELS[check.status]}
                      </span>
                    </div>
                    <p className="namecheck-names">
                      “{check.first_name}” vs “{check.second_name}”
                    </p>
                    <p className="namecheck-reason">
                      {NAME_REASON_LABELS[check.reason] ?? check.reason}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analysis.documents.length > 0 && (
            <section className="analysis-section">
              <h4>Detected documents</h4>
              <ul className="detected-list">
                {analysis.documents.map((doc) => (
                  <li key={doc.document_id} className="detected-card">
                    <div className="detected-top">
                      <span className="detected-title">
                        {labelForEntity(doc.document_id)}
                      </span>
                      <span className="type-pill">
                        {DOC_TYPE_LABELS[doc.document_type] ?? doc.document_type}
                      </span>
                    </div>
                    {doc.name && (
                      <p className="detected-name">
                        <strong>{doc.name}</strong>
                        {doc.name_role === "family_head" && (
                          <span className="role-note">
                            {" "}
                            · Family head (not compared with applicant)
                          </span>
                        )}
                      </p>
                    )}
                    <details className="masked-preview">
                      <summary>Masked text preview</summary>
                      <pre>{doc.text}</pre>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <p className="docs-note">
        Files stay in server memory for 15 minutes and sensitive numbers are masked.
        {!servicesLoaded && " Connect backend to load all services."}
      </p>
    </aside>
  );
}
