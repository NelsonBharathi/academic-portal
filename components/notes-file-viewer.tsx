"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Download, ExternalLink } from "lucide-react";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  signedUrl: string | null;
  fileName?: string | null;
};

function isPdf(name?: string | null) {
  return !!name && name.toLowerCase().endsWith(".pdf");
}

function isImage(name?: string | null) {
  if (!name) return false;
  const n = name.toLowerCase();
  return (
    n.endsWith(".png") ||
    n.endsWith(".jpg") ||
    n.endsWith(".jpeg") ||
    n.endsWith(".webp") ||
    n.endsWith(".gif")
  );
}

export function NotesFileViewer(props: Props) {
  const { open, onOpenChange, title, signedUrl, fileName } = props;

  const canInline = !!signedUrl && (isPdf(fileName) || isImage(fileName));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-3">
            <span className="truncate">{title}</span>

            {signedUrl ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() =>
                    window.open(signedUrl, "_blank", "noopener,noreferrer")
                  }
                >
                  <ExternalLink className="h-4 w-4" />
                  Open in new tab
                </Button>
                <Button
                  className="gap-2"
                  onClick={() =>
                    window.open(signedUrl, "_blank", "noopener,noreferrer")
                  }
                >
                  <Download className="h-4 w-4" />
                  Download
                </Button>
              </div>
            ) : null}
          </DialogTitle>
        </DialogHeader>

        <div className="rounded-xl border bg-muted/20 p-3">
          {!signedUrl ? (
            <div className="text-sm text-muted-foreground">
              No preview available.
            </div>
          ) : !canInline ? (
            <div className="text-sm text-muted-foreground">
              Preview is available only for PDF/Image. Use “Open in new tab”.
            </div>
          ) : isPdf(fileName) ? (
            <iframe src={signedUrl} className="h-[70vh] w-full rounded-lg" />
          ) : (
            <div className="flex justify-center">
              <img
                src={signedUrl}
                alt={fileName ?? "preview"}
                className="max-h-[70vh] rounded-lg object-contain"
              />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
