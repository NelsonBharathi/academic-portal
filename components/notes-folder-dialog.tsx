"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Download, Eye, Folder } from "lucide-react";

export type FolderFile = {
  id: string;
  storage_path: string;
  file_name: string;
  relative_path: string | null;
  size_bytes: number | null;
};

function formatBytes(bytes?: number | null) {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  files: FolderFile[];
  onOpenFile: (f: FolderFile) => void;
  onDownloadFile: (f: FolderFile) => void;
};

export function NotesFolderDialog(props: Props) {
  const { open, onOpenChange, title, files, onOpenFile, onDownloadFile } =
    props;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Folder className="h-5 w-5" />
            <span className="truncate">{title}</span>
            <span className="ml-auto text-sm font-normal text-muted-foreground">
              {files.length} file(s)
            </span>
          </DialogTitle>
        </DialogHeader>

        <ScrollArea className="h-[60vh] rounded-xl border bg-muted/10">
          <div className="p-3">
            {files.length === 0 ? (
              <div className="text-sm text-muted-foreground">
                No files found in this folder.
              </div>
            ) : (
              <div className="grid gap-2">
                {files.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-3 rounded-lg border bg-background/40 p-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{f.file_name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {f.relative_path ?? ""} • {formatBytes(f.size_bytes)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        className="gap-2"
                        onClick={() => onOpenFile(f)}
                      >
                        <Eye className="h-4 w-4" /> Open
                      </Button>
                      <Button
                        variant="outline"
                        className="gap-2"
                        onClick={() => onDownloadFile(f)}
                      >
                        <Download className="h-4 w-4" /> Download
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
