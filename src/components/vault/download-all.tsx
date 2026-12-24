"use client";

import * as React from "react";
import { FolderDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonProps } from "@/components/ui/button";
import { documentTypeLabel, type VaultDocument } from "@/components/vault/types";
import { fetcher } from "@/lib/fetcher";
import { createZip, uniquePath } from "@/lib/zip";

/**
 * Saves every vault file, opened and readable, as one ZIP with a folder per
 * document type. Files are fetched one by one, so the size of the vault is not
 * limited by what the server can send in a single answer.
 */
export function DownloadAllDocuments({ children, disabled, ...props }: ButtonProps) {
  const [progress, setProgress] = React.useState<string | null>(null);

  const onClick = async () => {
    setProgress("Preparing…");
    try {
      const documents = await fetcher<VaultDocument[]>("/api/documents");
      if (!documents.length) {
        toast.info("The vault has no files yet");
        return;
      }
      const taken = new Set<string>();
      const files: Parameters<typeof createZip>[0] = [];
      const failed: string[] = [];
      for (const [index, document] of documents.entries()) {
        setProgress(`${index + 1} of ${documents.length}`);
        const response = await fetch(`/api/documents/${document.id}/content`).catch(() => null);
        if (!response?.ok) {
          failed.push(document.title);
          continue;
        }
        const name = document.originalFilename.replace(/[\\/:*?"<>|\r\n]/g, "_");
        files.push({
          path: uniquePath(`${documentTypeLabel(document.type)}/${name}`, taken),
          data: new Uint8Array(await response.arrayBuffer()),
          modified: new Date(document.createdAt),
        });
      }
      if (files.length) {
        const url = URL.createObjectURL(new Blob([createZip(files) as BlobPart], { type: "application/zip" }));
        const link = window.document.createElement("a");
        link.href = url;
        link.download = `finarc-vault-${new Date().toISOString().slice(0, 10)}.zip`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      if (failed.length) toast.error(`${failed.length} of ${documents.length} files could not be opened: ${failed.slice(0, 3).join(", ")}`);
      else toast.success(`${files.length} ${files.length === 1 ? "file" : "files"} saved. The ZIP is not encrypted, so keep it somewhere safe.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't download the vault files");
    } finally {
      setProgress(null);
    }
  };

  return (
    <Button type="button" variant="outline" {...props} onClick={onClick} disabled={disabled || progress !== null}>
      {progress ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderDown className="h-4 w-4" />}
      {progress ? <span className="tabular max-sm:sr-only">{progress}</span> : children}
    </Button>
  );
}
