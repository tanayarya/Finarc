"use client";

import * as React from "react";
import useSWR, { mutate } from "swr";
import { FileCheck2, FileUp, FolderLock, Landmark, Search, ShieldCheck } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/kit/segmented";
import { useConfirm } from "@/components/confirm-provider";
import { useAccounts, type TransactionRow } from "@/hooks/use-data";
import { DownloadAllDocuments } from "@/components/vault/download-all";
import { DocumentDialog } from "@/components/vault/document-dialog";
import { documentTypeLabel, type VaultDocument, type VaultDocumentReference } from "@/components/vault/types";
import {
  DocumentCard,
  DocumentPreview,
  PaperworkCard,
  VaultSummaryCard,
  type PaperworkItem,
} from "@/components/vault/vault-overview";

interface PortfolioResponse {
  holdings: Array<{ id: string; name: string; type: string; symbol: string }>;
}
interface TransactionResponse {
  items: TransactionRow[];
}
interface Due {
  id: string;
  personName: string;
  description: string | null;
}

export default function VaultPage() {
  const confirm = useConfirm();
  const [query, setQuery] = React.useState("");
  const [debouncedQuery, setDebouncedQuery] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("ALL");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<VaultDocument | null>(null);
  const [previewing, setPreviewing] = React.useState<VaultDocument | null>(null);
  const { data: accounts } = useAccounts();
  const { data: portfolio } = useSWR<PortfolioResponse>("/api/investments");
  const { data: transactionData } = useSWR<TransactionResponse>("/api/transactions?take=150");
  const { data: dues } = useSWR<Due[]>("/api/dues");

  React.useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(query), 200);
    return () => clearTimeout(timeout);
  }, [query]);

  const params = new URLSearchParams();
  if (debouncedQuery) params.set("q", debouncedQuery);
  if (typeFilter !== "ALL") params.set("type", typeFilter);
  const documentsKey = `/api/documents${params.size ? `?${params}` : ""}`;
  const { data: documents, isLoading } = useSWR<VaultDocument[]>(documentsKey);
  // The whole vault, unfiltered, for the summary, type counts and paperwork check.
  // With no search or type filter this is the same request as the list above.
  const { data: allDocuments, isLoading: allLoading } = useSWR<VaultDocument[]>("/api/documents");

  const references = React.useMemo<VaultDocumentReference>(
    () => ({
      accounts: (accounts ?? []).map((account) => ({
        id: account.id,
        label: `${account.name} · ${account.type.toLowerCase()}`,
      })),
      holdings: (portfolio?.holdings ?? []).map((holding) => ({
        id: holding.id,
        label: `${holding.name} · ${holding.symbol}`,
      })),
      transactions: (transactionData?.items ?? []).map((transaction) => ({
        id: transaction.id,
        label: `${transaction.description || transaction.type} · ${format(new Date(transaction.occurredAt), "MMM d")}`,
      })),
      dues: (dues ?? []).map((due) => ({
        id: due.id,
        label: due.description ? `${due.personName} · ${due.description}` : due.personName,
      })),
    }),
    [accounts, portfolio, transactionData, dues],
  );

  const refreshVault = () =>
    mutate((key) => typeof key === "string" && key.startsWith("/api/documents"), undefined, { revalidate: true });

  const removeDocument = async (document: VaultDocument) => {
    const accepted = await confirm({
      title: `Delete “${document.title}”?`,
      description: "This permanently removes the encrypted file and its metadata from the vault.",
      confirmLabel: "Delete",
      tone: "destructive",
    });
    if (!accepted) return;
    try {
      const response = await fetch(`/api/documents/${document.id}`, { method: "DELETE" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body?.error?.message ?? "Unable to delete document");
      toast.success("Document deleted");
      if (previewing?.id === document.id) setPreviewing(null);
      refreshVault();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to delete document");
    }
  };

  const vault = React.useMemo(() => allDocuments ?? [], [allDocuments]);
  const filtering = Boolean(query) || typeFilter !== "ALL";

  // Types in use, most documents first; the active one stays even if it empties.
  const typeCounts = new Map<string, number>();
  for (const d of vault) typeCounts.set(d.type, (typeCounts.get(d.type) ?? 0) + 1);
  if (typeFilter !== "ALL" && !typeCounts.has(typeFilter)) typeCounts.set(typeFilter, 0);
  const typeOptions = [
    { value: "ALL", label: "All" },
    ...[...typeCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([value, count]) => ({ value, label: documentTypeLabel(value as VaultDocument["type"]), count })),
  ];

  // Deposits, bonds and loans normally come with a receipt or statement.
  const paperwork = React.useMemo(() => {
    const linkedHoldings = new Set(vault.map((d) => d.holdingId).filter(Boolean));
    const linkedAccounts = new Set(vault.map((d) => d.accountId).filter(Boolean));
    const records: Array<PaperworkItem & { has: boolean }> = [
      ...(portfolio?.holdings ?? [])
        .filter((h) => h.type === "FIXED_DEPOSIT" || h.type === "BOND")
        .map((h) => ({
          key: `holding:${h.id}`,
          name: h.name,
          type: h.type === "BOND" ? ("BOND_DOCUMENT" as const) : ("FD_RECEIPT" as const),
          has: linkedHoldings.has(h.id),
        })),
      ...(accounts ?? [])
        .filter((a) => a.type === "LOAN")
        .map((a) => ({
          key: `account:${a.id}`,
          name: a.name,
          type: "LOAN_STATEMENT" as const,
          has: linkedAccounts.has(a.id),
        })),
    ];
    return {
      missing: records.filter((r) => !r.has),
      covered: records.filter((r) => r.has).length,
      total: records.length,
    };
  }, [vault, portfolio, accounts]);

  const vaultEmpty = !allLoading && vault.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3 sm:items-end">
        {/* Phones: title and actions share one row; the description is for wider screens. */}
        <div className="min-w-0">
          <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.025em] md:text-[30px]">Document vault</h2>
          <p className="mt-1 hidden text-sm text-muted-foreground sm:block">
            Receipts, statements, and records secured alongside your financial history.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {vault.length > 0 ? (
            <DownloadAllDocuments className="gap-1.5 max-sm:h-10 max-sm:w-10 max-sm:rounded-full max-sm:px-0" aria-label="Download all files">
              <span className="max-sm:sr-only">Download all</span>
            </DownloadAllDocuments>
          ) : null}
          <Button className="gap-1.5 max-sm:h-10 max-sm:w-10 max-sm:rounded-full max-sm:px-0" onClick={() => setCreateOpen(true)} aria-label="Add document">
            <FileUp className="h-4 w-4" /> <span className="max-sm:sr-only">Add document</span>
          </Button>
        </div>
      </div>

      {allLoading ? (
        <div className="space-y-5" aria-busy="true" aria-label="Loading documents">
          <div className="grid gap-4 md:gap-5 xl:grid-cols-12">
            <div className="shimmer h-[260px] rounded-card xl:col-span-8" />
            <div className="shimmer h-[260px] rounded-card xl:col-span-4" />
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="shimmer h-[340px] rounded-card" />
            ))}
          </div>
        </div>
      ) : vaultEmpty ? (
        <EmptyState
          art="cards"
          icon={<FolderLock />}
          title="Your vault is ready"
          description="Add an FD receipt, insurance document, statement, or contract note to start your private record."
          hints={[
            { icon: <FileCheck2 />, label: "FD receipts" },
            { icon: <ShieldCheck />, label: "Insurance" },
            { icon: <Landmark />, label: "Statements" },
          ]}
          action={
            <Button className="gap-1.5" onClick={() => setCreateOpen(true)}>
              <FileUp className="h-4 w-4" /> Add first document
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
            <VaultSummaryCard documents={vault} className={paperwork.total > 0 ? "xl:col-span-8" : "xl:col-span-12"} />
            {paperwork.total > 0 ? (
              <PaperworkCard
                items={paperwork.missing}
                covered={paperwork.covered}
                onAdd={() => setCreateOpen(true)}
                className="xl:col-span-4"
              />
            ) : null}
          </div>

          <section className="space-y-3" aria-labelledby="documents-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 id="documents-title" className="text-sm font-semibold">
                Documents
                <span className="tabular ml-2 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {filtering && documents ? `${documents.length} of ${vault.length}` : vault.length}
                </span>
              </h3>
              <div className="flex w-full min-w-0 flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                <div className="min-w-0 overflow-x-auto no-scrollbar">
                  <Segmented
                    size="sm"
                    label="Document type"
                    value={typeFilter}
                    onChange={setTypeFilter}
                    options={typeOptions}
                  />
                </div>
                <div className="relative w-full sm:w-[280px]">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="h-10 w-full rounded-full pl-10"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search title, file, or linked record"
                    aria-label="Search documents"
                  />
                </div>
              </div>
            </div>

            {isLoading ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="shimmer h-[340px] rounded-card" />
                ))}
              </div>
            ) : !documents?.length ? (
              <EmptyState
                size="compact"
                art="cards"
                icon={<Search />}
                title="No documents match"
                description="Try another search or document type."
              />
            ) : (
              <ul key={`${typeFilter}:${debouncedQuery}`} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {documents.map((document, index) => (
                  <DocumentCard
                    key={document.id}
                    document={document}
                    index={index}
                    onPreview={() => setPreviewing(document)}
                    onEdit={() => setEditing(document)}
                    onDelete={() => removeDocument(document)}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      <DocumentDialog open={createOpen} onOpenChange={setCreateOpen} references={references} onSaved={refreshVault} />
      <DocumentDialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        document={editing}
        references={references}
        onSaved={refreshVault}
      />
      <DocumentPreview
        document={previewing}
        onOpenChange={(open) => {
          if (!open) setPreviewing(null);
        }}
      />
    </div>
  );
}
