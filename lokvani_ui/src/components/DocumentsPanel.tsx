import { useState, type ChangeEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Loader2,
  ScanLine,
  Upload,
  X,
} from "lucide-react";
import { isTextKey, useText, type TextKey } from "../i18n.ts";
import {
  analyzeDocuments,
  errorText,
  uploadDocument,
  type AnalyzeDocumentsResponse,
  type LanguageCode,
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
  error?: TextKey;
}

interface DocumentsPanelProps {
  language: LanguageCode;
  services: ServiceItem[];
  servicesLoaded: boolean;
  defaultApplicantName?: string;
}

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
  const t = useText();
  const [entries, setEntries] = useState<UploadedFileEntry[]>([]);
  const [serviceId, setServiceId] = useState("income_certificate");
  const [applicantName, setApplicantName] = useState(defaultApplicantName);
  const [analyzing, setAnalyzing] = useState(false);
  const [panelError, setPanelError] = useState<TextKey | "">("");
  const [analysis, setAnalysis] = useState<AnalyzeDocumentsResponse | null>(null);

  const selectedServiceId = services.some((s) => s.id === serviceId)
    ? serviceId
    : services[0]?.id ?? "income_certificate";

  const service = services.find((s) => s.id === analysis?.service_id);

  const uploadedIds = entries
    .filter((e) => e.status === "uploaded" && e.documentId)
    .map((e) => e.documentId as string);

  const hasUploading = entries.some((e) => e.status === "uploading");

  const docNameById = new Map(
    entries.filter((e) => e.documentId).map((e) => [e.documentId as string, e.name])
  );

  function labelForEntity(id: string): string {
    if (id === "applicant") return t("applicant");
    return docNameById.get(id) ?? id.slice(0, 6);
  }

  async function handleFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const fileList = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!fileList.length) return;

    setPanelError("");
    const remainingSlots = MAX_FILES - entries.length;
    if (remainingSlots <= 0) {
      setPanelError("too_many_files");
      return;
    }

    const toProcess = fileList.slice(0, remainingSlots);
    if (fileList.length > remainingSlots) {
      setPanelError("some_files_added");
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
            error: "err_EMPTY_FILE",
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
            error: "err_FILE_TOO_LARGE",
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
            error: "err_UNSUPPORTED_FILE_TYPE",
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
        const message = errorText(err, "err_upload");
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
      setPanelError(errorText(err, "err_analyze"));
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <aside className="docs-panel" aria-label={t("my_documents")}>
      <div className="docs-header">
        <h3>{t("my_documents")}</h3>
        <span className="count-badge" title={`${t("ready")}: ${uploadedIds.length}`}>
          {entries.length}/{MAX_FILES}
        </span>
      </div>

      <div className="docs-controls">
        <label className="docs-field">
          <span>{t("service")}</span>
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
              <option value="income_certificate">
                {t("doc_income_certificate")} (REV-103)
              </option>
            )}
          </select>
        </label>

        <label className="docs-field">
          <span>{t("applicant_name")}</span>
          <input
            type="text"
            maxLength={100}
            placeholder={t("applicant_hint")}
            value={applicantName}
            onChange={(e) => setApplicantName(e.target.value)}
          />
        </label>
      </div>

      <label className="upload">
        <span className="upload-icon" aria-hidden="true">
          <Upload size={18} strokeWidth={1.9} />
        </span>
        <span className="upload-title">{t("add_file")}</span>
        <span className="upload-sub">{t("file_limits")}</span>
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
          <AnimatePresence initial={false}>
            {entries.map((entry) => (
              <motion.li
                key={entry.localId}
                layout
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, x: 14, scale: 0.96 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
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
                      {entry.status === "uploading" && t("uploading")}
                      {entry.status === "uploaded" &&
                        `${formatBytes(entry.sizeBytes)} · ${t("upload_success")}`}
                      {entry.status === "error" && t("failed")}
                    </span>
                  </div>

                  {entry.status === "uploading" && (
                    <span className="upload-status-icon uploading" aria-hidden="true">
                      <Loader2 size={14} className="spin-icon" />
                    </span>
                  )}

                  {entry.status === "uploaded" && (
                    <motion.span
                      className="upload-check-badge"
                      initial={{ scale: 0, rotate: -25 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: "spring", stiffness: 420, damping: 20 }}
                      aria-label={t("upload_success")}
                    >
                      <Check size={12} strokeWidth={3} aria-hidden="true" />
                    </motion.span>
                  )}

                  <button
                    type="button"
                    className="file-remove"
                    aria-label={`${t("remove")}: ${entry.name}`}
                    onClick={() => removeEntry(entry.localId)}
                  >
                    <X size={14} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>
                {entry.error && <p className="file-error-text">{t(entry.error)}</p>}
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="docs-empty">{t("no_files")}</p>
      )}

      {panelError && (
        <p className="docs-alert" role="alert">
          {t(panelError)}
        </p>
      )}

      <button
        type="button"
        className="btn-primary btn-analyze"
        onClick={() => void runAnalysis()}
        disabled={!uploadedIds.length || hasUploading || analyzing}
      >
        {analyzing
          ? t("analyzing")
          : hasUploading
            ? t("uploading")
            : `${t("analyze")}${uploadedIds.length ? ` (${uploadedIds.length})` : ""}`}
      </button>

      <AnimatePresence>
        {analyzing && (
          <motion.div
            className="doc-scanner-card"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
          >
            <div className="doc-scanner-header">
              <ScanLine size={15} strokeWidth={2} className="scan-icon" aria-hidden="true" />
              <span>{t("scanning_document")}</span>
            </div>
            <div className="doc-scanner-stage" aria-hidden="true">
              <div className="scan-beam" />
              <span className="scan-line w-70" />
              <span className="scan-line w-92" />
              <span className="scan-line w-82" />
              <span className="scan-line w-55" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {analysis && !analyzing && (
        <motion.div
          className="analysis-results"
          aria-live="polite"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
        >
          {analysis.checklist.length > 0 && (
            <section className="analysis-section">
              <h4>{t("checklist")}</h4>
              <ul className="checklist-list">
                {analysis.checklist.map((item) => (
                  <li key={item.id} className="checklist-row">
                    <div className="checklist-text">
                      <span>{service?.document_labels?.[item.id] ?? item.label}</span>
                      {!item.required && (
                        <span className="optional-tag">{t("optional")}</span>
                      )}
                    </div>
                    <span className={`status-pill status-${item.status}`}>
                      {t(`status_${item.status}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analysis.name_checks.length > 0 && (
            <section className="analysis-section">
              <h4>{t("name_check")}</h4>
              <p className="analysis-hint">{t("name_check_hint")}</p>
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
                        {t(`name_${check.status}`)}
                      </span>
                    </div>
                    <p className="namecheck-names">
                      “{check.first_name}” vs “{check.second_name}”
                    </p>
                    <p className="namecheck-reason">
                      {isTextKey(`reason_${check.reason}`)
                        ? t(`reason_${check.reason}` as TextKey)
                        : check.reason}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {analysis.documents.length > 0 && (
            <section className="analysis-section">
              <h4>{t("detected_documents")}</h4>
              <ul className="detected-list">
                {analysis.documents.map((doc) => (
                  <li key={doc.document_id} className="detected-card">
                    <div className="detected-top">
                      <span className="detected-title">
                        {labelForEntity(doc.document_id)}
                      </span>
                      <span className="type-pill">
                        {t(`doc_${doc.document_type}`)}
                      </span>
                    </div>
                    {doc.name && (
                      <p className="detected-name">
                        <strong>{doc.name}</strong>
                        {doc.name_role === "family_head" && (
                          <span className="role-note">
                            {" "}
                            · {t("family_head_note")}
                          </span>
                        )}
                      </p>
                    )}
                    <details className="masked-preview">
                      <summary>{t("masked_preview")}</summary>
                      <pre>{doc.text}</pre>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </motion.div>
      )}

      <p className="docs-note">
        {t("privacy_note")}
        {!servicesLoaded && ` ${t("connect_note")}`}
      </p>
    </aside>
  );
}
