"use client";

import * as React from "react";
import { format } from "date-fns";
import { motion } from "motion/react";
import {
  Archive,
  ArrowLeftRight,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Eye,
  FileArchive,
  FileCheck2,
  FileText,
  FileUp,
  Fingerprint,
  HandCoins,
  Landmark,
  LineChart,
  LockKeyhole,
  Pencil,
  ReceiptText,
  ScrollText,
  ShieldCheck,
  Trash2,
  Unlink2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconChip, TINTS, WidgetCard, WidgetHeader, type Tint } from "@/components/kit/widget";
import { cn } from "@/lib/utils";
import { documentTypeLabel, type VaultDocument, type VaultDocumentType } from "./types";

/* ── Shared helpers ─────────────────────────────────────────────────────── */

/** Each document type gets an icon and a tint, in step with Investments' class colours. */
export const TYPE_STYLE: Record<VaultDocumentType, { Icon: LucideIcon; tint: Tint }> = {
  BANK_STATEMENT: { Icon: Landmark, tint: "sky" },
  FD_RECEIPT: { Icon: FileCheck2, tint: "violet" },
  BOND_DOCUMENT: { Icon: ScrollText, tint: "amber" },
  INVESTMENT_STATEMENT: { Icon: Archive, tint: "teal" },
  INSURANCE: { Icon: ShieldCheck, tint: "positive" },
  LOAN_STATEMENT: { Icon: ReceiptText, tint: "coral" },
  TAX: { Icon: FileArchive, tint: "pink" },
  CONTRACT_NOTE: { Icon: FileText, tint: "brand" },
  INVOICE: { Icon: ReceiptText, tint: "lime" },
  OTHER: { Icon: FileText, tint: "neutral" },
};

export function formatBytes(bytes: number) {
  if (!bytes) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Short file kind for the badge on a document's sheet: PDF, JPG, DOC… */
function fileKind(document: VaultDocument) {
  const { mimeType, originalFilename } = document;
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType.startsWith("image/")) return (mimeType.split("/")[1] ?? "IMG").replace("jpeg", "jpg").toUpperCase();
  if (mimeType.includes("word")) return "DOC";
  if (mimeType === "text/plain") return "TXT";
  return originalFilename.split(".").pop()?.toUpperCase().slice(0, 4) ?? "FILE";
}

export function isLinked(document: VaultDocument) {
  return Boolean(document.accountId || document.holdingId || document.transactionId || document.dueId);
}

/** The record a document is linked to, with the same wording as before. */
function referenceInfo(document: VaultDocument): { Icon: LucideIcon; label: string; linked: boolean } {
  if (document.account) return { Icon: Landmark, label: `Account · ${document.account.name}`, linked: true };
  if (document.holding) return { Icon: LineChart, label: `Investment · ${document.holding.name}`, linked: true };
  if (document.transaction)
    return {
      Icon: ArrowLeftRight,
      label: `Transaction · ${document.transaction.description || document.transaction.amount}`,
      linked: true,
    };
  if (document.due) return { Icon: HandCoins, label: `Due · ${document.due.personName}`, linked: true };
  return { Icon: Unlink2, label: "Unlinked document", linked: false };
}

/* ── Summary: what is stored and how it is kept ─────────────────────────── */

const SAFEGUARDS: Array<{ Icon: LucideIcon; title: string; detail: string }> = [
  { Icon: LockKeyhole, title: "AES-256-GCM", detail: "Each file is encrypted before it is saved" },
  { Icon: Fingerprint, title: "Integrity check", detail: "A checksum and auth tag catch altered files" },
  { Icon: DatabaseBackup, title: "In your backup", detail: "Included in the JSON backup" },
];

export function VaultSummaryCard({ documents, className }: { documents: VaultDocument[]; className?: string }) {
  const total = documents.length;
  const size = documents.reduce((sum, d) => sum + d.byteSize, 0);
  const linked = documents.filter(isLinked).length;
  const types = new Set(documents.map((d) => d.type)).size;
  const latest = [...documents].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  const stats: Array<{ label: string; value: string; detail: string }> = [
    { label: "Documents", value: String(total), detail: `${types} document type${types === 1 ? "" : "s"} in use` },
    { label: "Vault size", value: formatBytes(size), detail: "Up to 4 MB per file" },
    {
      label: "Linked records",
      value: `${linked}/${total}`,
      detail: linked === total ? "Every file has a record" : `${total - linked} not linked yet`,
    },
    {
      label: "Last added",
      value: latest ? format(new Date(latest.createdAt), "MMM d") : "—",
      detail: latest ? format(new Date(latest.createdAt), "yyyy") : "Nothing yet",
    },
  ];

  return (
    <WidgetCard index={0} label="Vault summary" className={className}>
      <WidgetHeader
        icon={<ShieldCheck />}
        tint="positive"
        title="Encrypted at rest"
        subtitle="Stored with your finance data"
      />
      <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 @xl:grid-cols-4">
        {stats.map((s, i) => (
          <div key={s.label} className={cn("min-w-0", i > 0 && "@xl:border-l @xl:border-border @xl:pl-4")}>
            <dt className="text-[11px] text-muted-foreground">{s.label}</dt>
            <dd className="tabular mt-0.5 truncate text-[22px] font-semibold leading-tight tracking-[-0.02em]">
              {s.value}
            </dd>
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{s.detail}</p>
          </div>
        ))}
      </dl>
      <TypeShelf documents={documents} />
      {/* Narrow cards show the safeguards as chips; wide ones add a line each. */}
      <ul className="mt-auto flex flex-wrap gap-2 pt-6 @lg:grid @lg:grid-cols-3">
        {SAFEGUARDS.map(({ Icon, title, detail }) => (
          <li
            key={title}
            className="flex items-center gap-2 rounded-full bg-muted/50 px-3 py-1.5 @lg:items-start @lg:gap-2.5 @lg:rounded-2xl @lg:py-2.5"
          >
            <Icon aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground @lg:mt-0.5 @lg:h-4 @lg:w-4" />
            <div className="min-w-0">
              <p className="text-xs font-medium leading-tight @lg:text-[13px]">{title}</p>
              <p className="mt-0.5 hidden text-[11px] leading-snug text-muted-foreground @lg:block">{detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </WidgetCard>
  );
}

/**
 * One folder per kind of document. Kinds in use come first; the rest show as empty
 * outlines on wide cards. The folders take up any spare height in the row.
 */
function TypeShelf({ documents }: { documents: VaultDocument[] }) {
  const counts = new Map<VaultDocumentType, number>();
  for (const d of documents) counts.set(d.type, (counts.get(d.type) ?? 0) + 1);
  const types = (Object.keys(TYPE_STYLE) as VaultDocumentType[]).sort(
    (a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0),
  );

  return (
    <ul
      aria-label="Documents by type"
      className="mt-6 grid flex-1 auto-rows-fr grid-cols-2 gap-2 @lg:grid-cols-3 @2xl:grid-cols-5"
    >
      {types.map((type) => {
        const { Icon, tint } = TYPE_STYLE[type];
        const count = counts.get(type) ?? 0;
        const colors = TINTS[tint];
        return (
          <li
            key={type}
            className={cn(
              "relative min-h-[76px] flex-col justify-between overflow-hidden rounded-2xl p-3",
              count > 0 ? "flex" : "hidden border border-dashed border-border @2xl:flex",
            )}
          >
            {count > 0 ? (
              <span aria-hidden className="absolute inset-0 opacity-[0.1]" style={{ background: colors.fill }} />
            ) : null}
            <span className="relative flex items-center justify-between gap-2">
              <Icon
                aria-hidden
                className={cn("h-[18px] w-[18px]", count === 0 && "text-muted-foreground/60")}
                style={count > 0 ? { color: colors.text } : undefined}
              />
              {count > 0 ? <span className="tabular text-lg font-semibold leading-none">{count}</span> : null}
            </span>
            <span
              className={cn(
                "relative truncate text-xs leading-tight",
                count > 0 ? "font-medium" : "text-muted-foreground",
              )}
            >
              {documentTypeLabel(type)}
              {count === 0 ? <span className="sr-only">: none yet</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ── Paperwork: records that usually come with a document ───────────────── */

export interface PaperworkItem {
  key: string;
  name: string;
  /** The kind of document such a record usually comes with. */
  type: VaultDocumentType;
}

export function PaperworkCard({
  items,
  covered,
  onAdd,
  className,
}: {
  items: PaperworkItem[];
  covered: number;
  onAdd: () => void;
  className?: string;
}) {
  const shown = items.slice(0, 5);
  return (
    <WidgetCard index={1} label="Paperwork to add" className={className}>
      <WidgetHeader
        icon={<FileUp />}
        tint="brand"
        title="Paperwork to add"
        subtitle={
          items.length > 0
            ? `${items.length} record${items.length === 1 ? "" : "s"} with no document linked`
            : "Nothing missing"
        }
      />
      {items.length > 0 ? (
        <>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            Deposits, bonds and loans usually come with a receipt or statement. Link one to keep it with the record.
          </p>
          <ul className="mt-3 space-y-1">
            {shown.map((item) => {
              const style = TYPE_STYLE[item.type];
              return (
                <li key={item.key} className="flex items-center gap-3 rounded-xl px-1.5 py-1.5">
                  <IconChip icon={<style.Icon />} tint={style.tint} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium">{item.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{documentTypeLabel(item.type)}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 shrink-0 rounded-full px-3 text-[11px]"
                    onClick={onAdd}
                  >
                    Add
                  </Button>
                </li>
              );
            })}
          </ul>
          {items.length > shown.length ? (
            <p className="mt-2 px-1.5 text-[11px] text-muted-foreground">+{items.length - shown.length} more</p>
          ) : null}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-6 text-center">
          <CheckCircle2 aria-hidden className="h-8 w-8 text-positive" />
          <p className="text-sm font-medium">All covered</p>
          <p className="max-w-[240px] text-xs text-muted-foreground">
            {covered === 1
              ? "Your deposit, bond or loan has a document linked."
              : `All ${covered} deposits, bonds and loans have a document linked.`}
          </p>
        </div>
      )}
    </WidgetCard>
  );
}

/* ── A document ─────────────────────────────────────────────────────────── */

export function DocumentCard({
  document,
  index,
  onPreview,
  onEdit,
  onDelete,
}: {
  document: VaultDocument;
  index: number;
  onPreview: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const style = TYPE_STYLE[document.type];
  const tint = TINTS[style.tint];
  const isImage = document.mimeType.startsWith("image/");
  const reference = referenceInfo(document);
  const delay = Math.min(index, 12) * 0.035;

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 280, damping: 30, delay }}
      className="surface group flex list-none flex-col p-3"
    >
      {/* The sheet: a picture of the file. Clicking it opens the preview, like View. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden
        onClick={onPreview}
        className="relative h-36 overflow-hidden rounded-2xl bg-muted/60 dark:bg-background/60"
      >
        <span className="absolute inset-0 opacity-[0.05]" style={{ background: tint.fill }} />
        {isImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/documents/${document.id}/content`}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <span className="absolute left-1/2 top-6 h-[132px] w-[104px] -translate-x-1/2 rounded-t-xl bg-card p-3 ring-1 ring-border/60 transition-transform duration-300 ease-out group-hover:-translate-y-1.5 dark:bg-muted">
            <span className="flex items-center gap-1.5">
              <span className="grid h-6 w-6 place-items-center rounded-full" style={{ color: tint.text }}>
                <span className="absolute h-6 w-6 rounded-full opacity-[0.14]" style={{ background: tint.fill }} />
                <style.Icon className="relative h-3.5 w-3.5" />
              </span>
              <span className="h-1.5 flex-1 rounded-full bg-foreground/10" />
            </span>
            {[82, 94, 68, 88, 56].map((w, i) => (
              <span key={i} className="mt-2 block h-1 rounded-full bg-foreground/[0.07]" style={{ width: `${w}%` }} />
            ))}
          </span>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-card/90 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-foreground backdrop-blur">
          {fileKind(document)}
        </span>
      </button>

      <div className="flex flex-1 flex-col px-2 pb-1 pt-4">
        <p className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: tint.text }}>
          <style.Icon aria-hidden className="h-3.5 w-3.5" />
          {documentTypeLabel(document.type)}
        </p>
        <p className="mt-1.5 truncate text-sm font-semibold" title={document.title}>
          {document.title}
        </p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground" title={document.originalFilename}>
          {document.originalFilename}
        </p>

        <p
          className={cn(
            "mt-3 inline-flex max-w-full items-center gap-1.5 self-start rounded-full px-2.5 py-1 text-[11px]",
            reference.linked ? "bg-muted text-foreground" : "bg-muted/50 text-muted-foreground",
          )}
        >
          <reference.Icon aria-hidden className="h-3 w-3 shrink-0" />
          <span className="truncate">{reference.label}</span>
        </p>
        {document.notes ? (
          <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{document.notes}</p>
        ) : null}

        <div className="mt-auto pt-4">
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <span className="tabular min-w-0 truncate text-[11px] text-muted-foreground">
              {format(new Date(document.createdAt), "MMM d, yyyy")} · {formatBytes(document.byteSize)}
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              <Button variant="outline" size="sm" className="mr-1 h-8 gap-1.5 rounded-full px-3" onClick={onPreview}>
                <Eye className="h-3.5 w-3.5" /> View
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                aria-label="Download document"
                onClick={() => window.open(`/api/documents/${document.id}/content?download=1`, "_blank")}
              >
                <Download className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                aria-label="Edit document"
                onClick={onEdit}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive"
                aria-label="Delete document"
                onClick={onDelete}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </motion.li>
  );
}

/* ── Preview ────────────────────────────────────────────────────────────── */

export function DocumentPreview({
  document,
  onOpenChange,
}: {
  document: VaultDocument | null;
  onOpenChange: (open: boolean) => void;
}) {
  if (!document) return null;
  const contentUrl = `/api/documents/${document.id}/content`;
  const previewable = document.mimeType === "application/pdf" || document.mimeType.startsWith("image/");
  const style = TYPE_STYLE[document.type];
  return (
    <Dialog open={Boolean(document)} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[86vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 flex-row items-center gap-3 space-y-0 border-b border-border px-5 py-4 pr-12 text-left">
          <IconChip icon={<style.Icon />} tint={style.tint} />
          <div className="min-w-0">
            <DialogTitle className="truncate">{document.title}</DialogTitle>
            <DialogDescription className="truncate">
              {document.originalFilename} · {formatBytes(document.byteSize)}
            </DialogDescription>
          </div>
        </DialogHeader>
        {previewable ? (
          <div className="min-h-0 flex-1 bg-muted/40 p-3">
            {document.mimeType === "application/pdf" ? (
              <iframe title={document.title} src={contentUrl} className="h-full w-full rounded-xl bg-background" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={contentUrl} alt={document.title} className="h-full w-full rounded-xl object-contain" />
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground">
              <FileText className="h-6 w-6" />
            </span>
            <p className="text-sm text-muted-foreground">Preview is available for PDFs and images.</p>
            <Button asChild>
              <a href={`${contentUrl}?download=1`}>
                <Download className="h-4 w-4" /> Download document
              </a>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
