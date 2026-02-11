"use client";

import * as React from "react";
import { Topbar } from "@/components/topbar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { motion } from "framer-motion";

import { NotesFileViewer } from "@/components/notes-file-viewer";
import {
  NotesFolderDialog,
  FolderFile,
} from "@/components/notes-folder-dialog";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Switch } from "@/components/ui/switch";

import {
  ArrowDownAZ,
  ArrowUpAZ,
  CalendarArrowDown,
  CalendarArrowUp,
  Download,
  Eye,
  File,
  FolderUp,
  Link2,
  Loader2,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  Weight,
} from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
};

type NoteRow = {
  id: string;
  uploader_id: string;
  title: string;
  item_type: "file" | "link";
  url: string | null;
  main_file_path: string | null;
  main_file_name: string | null;
  size_bytes: number | null;
  file_group_id: string | null;
  created_at: string;
  uploader?: { name: string; roll_number: string | null; role: string } | null;
};

const BUCKET = "notes_files";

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

function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString();
}

type SortMode =
  | "az"
  | "za"
  | "date_new"
  | "date_old"
  | "size_big"
  | "size_small";

export default function NotesPage() {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const [loading, setLoading] = React.useState(true);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);

  const [notes, setNotes] = React.useState<NoteRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [sortMode, setSortMode] = React.useState<SortMode>("date_new");

  // Only my uploads
  const [onlyMine, setOnlyMine] = React.useState(false);

  // Upload dialog state
  const [openUpload, setOpenUpload] = React.useState(false);
  const [uploadTab, setUploadTab] = React.useState<"file" | "folder" | "link">(
    "file",
  );

  // file upload
  const [title, setTitle] = React.useState("");
  const [files, setFiles] = React.useState<FileList | null>(null);

  // folder upload
  const [folderTitle, setFolderTitle] = React.useState("");
  const [folderFiles, setFolderFiles] = React.useState<FileList | null>(null);

  // link upload
  const [linkTitle, setLinkTitle] = React.useState("");
  const [linkUrl, setLinkUrl] = React.useState("");

  // Preview dialog state
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = React.useState<string>("Preview");
  const [previewFileName, setPreviewFileName] = React.useState<string | null>(
    null,
  );

  // Folder dialog state
  const [folderOpen, setFolderOpen] = React.useState(false);
  const [folderTitleUI, setFolderTitleUI] = React.useState("");
  const [folderFilesUI, setFolderFilesUI] = React.useState<FolderFile[]>([]);

  // Delete confirm dialog
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [pendingDelete, setPendingDelete] = React.useState<NoteRow | null>(
    null,
  );

  // Upload progress
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [uploadStage, setUploadStage] = React.useState<string>("");

  function resetProgress() {
    setUploadProgress(0);
    setUploadStage("");
  }

  const isTeacher = profile?.role === "teacher";

  async function requireSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      toast.error(error.message);
      window.location.href = "/login";
      return null;
    }
    if (!data.session) {
      window.location.href = "/login";
      return null;
    }
    return data.session;
  }

  async function loadProfile(uid: string) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, role, name, roll_number")
      .eq("id", uid)
      .single();

    if (error) throw error;
    return data as Profile;
  }

  async function loadNotes() {
    const { data, error } = await supabase
      .from("notes")
      .select(
        `
        id, uploader_id, title, item_type, url,
        main_file_path, main_file_name, size_bytes,
        file_group_id, created_at,
        uploader:profiles!notes_uploader_id_fkey(name, roll_number, role)
      `,
      )
      .order("created_at", { ascending: false });

    if (error) throw error;

    setNotes((data ?? []) as unknown as NoteRow[]);
  }

  React.useEffect(() => {
    (async () => {
      try {
        const session = await requireSession();
        if (!session) return;

        const uid = session.user.id;
        setUserId(uid);

        const prof = await loadProfile(uid);
        setProfile(prof);

        await loadNotes();
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load notes");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = notes;

    if (onlyMine && userId) {
      rows = rows.filter((n) => n.uploader_id === userId);
    }

    if (q) {
      rows = rows.filter((n) => {
        const uploaderName = n.uploader?.name?.toLowerCase() ?? "";
        const roll = n.uploader?.roll_number?.toLowerCase() ?? "";
        const title = n.title?.toLowerCase() ?? "";
        const fileName = n.main_file_name?.toLowerCase() ?? "";
        const url = n.url?.toLowerCase() ?? "";
        return (
          title.includes(q) ||
          uploaderName.includes(q) ||
          roll.includes(q) ||
          fileName.includes(q) ||
          url.includes(q)
        );
      });
    }

    const copy = [...rows];
    copy.sort((a, b) => {
      const aSize = a.size_bytes ?? 0;
      const bSize = b.size_bytes ?? 0;
      const aDate = new Date(a.created_at).getTime();
      const bDate = new Date(b.created_at).getTime();

      switch (sortMode) {
        case "az":
          return a.title.localeCompare(b.title);
        case "za":
          return b.title.localeCompare(a.title);
        case "date_new":
          return bDate - aDate;
        case "date_old":
          return aDate - bDate;
        case "size_big":
          return bSize - aSize;
        case "size_small":
          return aSize - bSize;
        default:
          return 0;
      }
    });

    return copy;
  }, [notes, search, sortMode, onlyMine, userId]);

  function canDelete(note: NoteRow) {
    if (!userId) return false;
    return isTeacher || note.uploader_id === userId;
  }

  async function getSignedUrl(path: string) {
    const { data, error } = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(path, 120);
    if (error) throw error;
    return data.signedUrl;
  }

  async function handleView(note: NoteRow) {
    try {
      if (note.item_type === "link") {
        if (!note.url) return toast.error("No link URL found");
        window.open(note.url, "_blank", "noopener,noreferrer");
        return;
      }

      if (!note.main_file_path) return toast.error("No file path found");
      const url = await getSignedUrl(note.main_file_path);

      setPreviewTitle(note.title);
      setPreviewUrl(url);
      setPreviewFileName(note.main_file_name);
      setPreviewOpen(true);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to open");
    }
  }

  async function handleDownload(note: NoteRow) {
    try {
      if (note.item_type === "link") {
        if (!note.url) return toast.error("No link URL found");
        window.open(note.url, "_blank", "noopener,noreferrer");
        return;
      }
      if (!note.main_file_path) return toast.error("No file path found");
      const url = await getSignedUrl(note.main_file_path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to download");
    }
  }

  function requestDelete(note: NoteRow) {
    if (!canDelete(note)) {
      toast.error("You don't have permission to delete this.");
      return;
    }
    setPendingDelete(note);
    setConfirmOpen(true);
  }

  async function handleDeleteConfirmed() {
    const note = pendingDelete;
    setConfirmOpen(false);
    if (!note) return;

    try {
      if (note.main_file_path) {
        const { error: stErr } = await supabase.storage
          .from(BUCKET)
          .remove([note.main_file_path]);
        if (stErr) throw stErr;
      }

      if (note.file_group_id) {
        const { data: nf, error: nfErr } = await supabase
          .from("note_files")
          .select("storage_path")
          .eq("note_id", note.id);

        if (nfErr) throw nfErr;

        const paths = (nf || [])
          .map((x: any) => x.storage_path)
          .filter(Boolean);
        if (paths.length) {
          const { error: rmErr } = await supabase.storage
            .from(BUCKET)
            .remove(paths);
          if (rmErr) throw rmErr;
        }
      }

      const { error } = await supabase.from("notes").delete().eq("id", note.id);
      if (error) throw error;

      toast.success("Deleted");
      setPendingDelete(null);
      await loadNotes();
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    }
  }

  // ========= Upload Handlers =========

  function resetUploadForm() {
    setTitle("");
    setFiles(null);
    setFolderTitle("");
    setFolderFiles(null);
    setLinkTitle("");
    setLinkUrl("");
  }

  async function uploadSingleFile() {
    if (!userId) return toast.error("Not logged in");
    if (!title.trim()) return toast.error("Please enter a title");
    if (!files || files.length === 0)
      return toast.error("Please choose file(s)");

    setUploading(true);
    resetProgress();

    try {
      const list = Array.from(files);

      for (const f of list) {
        const isAllowed =
          f.type === "application/pdf" ||
          f.type.startsWith("image/") ||
          f.name.toLowerCase().endsWith(".zip");

        if (!isAllowed) {
          throw new Error(`Not allowed: ${f.name}. Only PDF, images, or ZIP.`);
        }
      }

      setUploadStage("Creating records…");

      for (let i = 0; i < list.length; i++) {
        const f = list[i];

        const { data: inserted, error: insErr } = await supabase
          .from("notes")
          .insert({
            uploader_id: userId,
            title:
              list.length === 1 ? title.trim() : `${title.trim()} — ${f.name}`,
            item_type: "file",
            size_bytes: f.size,
          })
          .select("id")
          .single();

        if (insErr) throw insErr;

        const noteId = inserted.id as string;

        setUploadStage(`Uploading ${i + 1}/${list.length}…`);

        const safeName = f.name.replaceAll(" ", "_");
        const storagePath = `notes/${userId}/${noteId}/${safeName}`;

        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, f, {
            upsert: true,
            contentType: f.type || undefined,
          });

        if (upErr) throw upErr;

        const { error: updErr } = await supabase
          .from("notes")
          .update({
            main_file_path: storagePath,
            main_file_name: f.name,
            size_bytes: f.size,
          })
          .eq("id", noteId);

        if (updErr) throw updErr;

        const pct = Math.round(((i + 1) / list.length) * 100);
        setUploadProgress(pct);
      }

      toast.success(
        list.length === 1 ? "Note uploaded" : `${list.length} notes uploaded`,
      );
    } finally {
      setUploading(false);
      setUploadStage("");
    }
  }

  async function uploadFolder() {
    if (!userId) return toast.error("Not logged in");
    if (!folderTitle.trim()) return toast.error("Please enter a title");
    if (!folderFiles || folderFiles.length === 0)
      return toast.error("Please choose a folder");

    setUploading(true);
    resetProgress();

    try {
      setUploadStage("Creating folder record…");

      const { data: inserted, error: insErr } = await supabase
        .from("notes")
        .insert({
          uploader_id: userId,
          title: folderTitle.trim(),
          item_type: "file",
          file_group_id: crypto.randomUUID(),
          size_bytes: 0,
        })
        .select("id, file_group_id")
        .single();

      if (insErr) throw insErr;

      const noteId = inserted.id as string;

      let totalSize = 0;
      const rowsToInsert: any[] = [];
      const list = Array.from(folderFiles);

      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const rel = (f as any).webkitRelativePath || f.name;
        const safeRel = String(rel).replaceAll(" ", "_");
        const storagePath = `notes/${userId}/${noteId}/${safeRel}`;

        setUploadStage(`Uploading ${i + 1}/${list.length}…`);

        const { error: upErr } = await supabase.storage
          .from(BUCKET)
          .upload(storagePath, f, {
            upsert: true,
            contentType: f.type || undefined,
          });

        if (upErr) throw upErr;

        totalSize += f.size;

        rowsToInsert.push({
          note_id: noteId,
          storage_path: storagePath,
          file_name: f.name,
          relative_path: rel,
          size_bytes: f.size,
        });

        const pct = Math.round(((i + 1) / list.length) * 100);
        setUploadProgress(pct);
      }

      setUploadStage("Finalizing…");

      const { error: nfErr } = await supabase
        .from("note_files")
        .insert(rowsToInsert);
      if (nfErr) throw nfErr;

      const { error: updErr } = await supabase
        .from("notes")
        .update({ size_bytes: totalSize })
        .eq("id", noteId);

      if (updErr) throw updErr;

      toast.success("Folder uploaded");
    } finally {
      setUploading(false);
      setUploadStage("");
    }
  }

  async function uploadLink() {
    if (!userId) return toast.error("Not logged in");
    if (!linkTitle.trim()) return toast.error("Please enter a title");
    if (!linkUrl.trim()) return toast.error("Please paste a link");

    const url = linkUrl.trim();
    if (!/^https?:\/\/.+/i.test(url))
      return toast.error("Link must start with http:// or https://");

    const { error } = await supabase.from("notes").insert({
      uploader_id: userId,
      title: linkTitle.trim(),
      item_type: "link",
      url,
      size_bytes: 0,
    });

    if (error) throw error;

    toast.success("Link added");
  }

  async function handleUpload() {
    try {
      if (uploadTab === "file") await uploadSingleFile();
      if (uploadTab === "folder") await uploadFolder();
      if (uploadTab === "link") await uploadLink();

      resetUploadForm();
      setOpenUpload(false);
      await loadNotes();
      resetProgress();
    } catch (e: any) {
      toast.error(e?.message ?? "Upload failed");
    }
  }

  async function viewFolderFiles(note: NoteRow) {
    if (!note.file_group_id) return;
    try {
      const { data, error } = await supabase
        .from("note_files")
        .select("id, storage_path, file_name, relative_path, size_bytes")
        .eq("note_id", note.id)
        .order("created_at", { ascending: true });

      if (error) throw error;

      setFolderTitleUI(note.title);
      setFolderFilesUI((data || []) as unknown as FolderFile[]);
      setFolderOpen(true);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to load folder files");
    }
  }

  async function openFolderFile(f: FolderFile) {
    try {
      const url = await getSignedUrl(f.storage_path);
      setPreviewTitle(f.file_name);
      setPreviewUrl(url);
      setPreviewFileName(f.file_name);
      setPreviewOpen(true);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to open file");
    }
  }

  async function downloadFolderFile(f: FolderFile) {
    try {
      const url = await getSignedUrl(f.storage_path);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to download file");
    }
  }

  return (
    <div className="min-h-screen">
      <Topbar />

      <div className="mx-auto max-w-6xl px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="mb-6"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">Notes</h1>
              <p className="text-muted-foreground">
                Upload PDFs/images/zip or folders, add reference links, and
                manage notes with search & filters.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Dialog open={openUpload} onOpenChange={setOpenUpload}>
                <DialogTrigger asChild>
                  <Button className="gap-2" disabled={uploading}>
                    <Plus className="h-4 w-4" /> Upload
                  </Button>
                </DialogTrigger>

                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Upload Notes</DialogTitle>
                  </DialogHeader>

                  <Tabs
                    value={uploadTab}
                    onValueChange={(v) => setUploadTab(v as any)}
                  >
                    <TabsList className="grid w-full grid-cols-3">
                      <TabsTrigger value="file" className="gap-2">
                        <File className="h-4 w-4" /> File
                      </TabsTrigger>
                      <TabsTrigger value="folder" className="gap-2">
                        <FolderUp className="h-4 w-4" /> Folder
                      </TabsTrigger>
                      <TabsTrigger value="link" className="gap-2">
                        <Link2 className="h-4 w-4" /> Link
                      </TabsTrigger>
                    </TabsList>

                    <TabsContent value="file" className="space-y-4 pt-4">
                      <div className="space-y-2">
                        <Label>Title</Label>
                        <Input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="e.g., Unit 3 - Data Structures"
                          disabled={uploading}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Choose file(s) (PDF / Image / ZIP)</Label>
                        <Input
                          type="file"
                          multiple
                          accept="application/pdf,image/*,.zip"
                          onChange={(e) => setFiles(e.target.files)}
                          disabled={uploading}
                        />
                        <p className="text-xs text-muted-foreground">
                          You can select multiple files. ZIP is best for folders
                          on mobile.
                        </p>
                      </div>
                    </TabsContent>

                    <TabsContent value="folder" className="space-y-4 pt-4">
                      <div className="space-y-2">
                        <Label>Folder title</Label>
                        <Input
                          value={folderTitle}
                          onChange={(e) => setFolderTitle(e.target.value)}
                          placeholder="e.g., OS Notes - Full Folder"
                          disabled={uploading}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Select folder (uploads all files inside)</Label>
                        <Input
                          type="file"
                          multiple
                          // @ts-ignore
                          webkitdirectory="true"
                          onChange={(e) => setFolderFiles(e.target.files)}
                          disabled={uploading}
                        />
                        <p className="text-xs text-muted-foreground">
                          Works best on desktop Chrome/Edge. If it doesn’t work,
                          upload a ZIP instead.
                        </p>
                      </div>

                      {folderFiles?.length ? (
                        <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                          Selected <b>{folderFiles.length}</b> files
                        </div>
                      ) : null}
                    </TabsContent>

                    <TabsContent value="link" className="space-y-4 pt-4">
                      <div className="space-y-2">
                        <Label>Title</Label>
                        <Input
                          value={linkTitle}
                          onChange={(e) => setLinkTitle(e.target.value)}
                          placeholder="e.g., YouTube reference - Trees"
                          disabled={uploading}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Video / Reference link</Label>
                        <Input
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="https://youtube.com/..."
                          disabled={uploading}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Notes (optional)</Label>
                        <Textarea
                          placeholder="Optional description…"
                          disabled={uploading}
                        />
                      </div>
                    </TabsContent>
                  </Tabs>

                  {uploading ? (
                    <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                      <div className="flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <div className="font-medium">Uploading…</div>
                        <div className="ml-auto">{uploadProgress}%</div>
                      </div>
                      {uploadStage ? (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {uploadStage}
                        </div>
                      ) : null}
                      <div className="mt-2 h-2 w-full rounded-full bg-muted">
                        <div
                          className="h-2 rounded-full bg-foreground"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <Button
                      variant="ghost"
                      onClick={() => setOpenUpload(false)}
                      disabled={uploading}
                    >
                      Cancel
                    </Button>
                    <Button onClick={handleUpload} disabled={uploading}>
                      {uploading ? "Uploading…" : "Upload"}
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2">
                    <Weight className="h-4 w-4" />
                    Sort / Filter
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem
                    onClick={() => setSortMode("az")}
                    className="gap-2"
                  >
                    <ArrowDownAZ className="h-4 w-4" /> Title A → Z
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSortMode("za")}
                    className="gap-2"
                  >
                    <ArrowUpAZ className="h-4 w-4" /> Title Z → A
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSortMode("date_new")}
                    className="gap-2"
                  >
                    <CalendarArrowDown className="h-4 w-4" /> Newest
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSortMode("date_old")}
                    className="gap-2"
                  >
                    <CalendarArrowUp className="h-4 w-4" /> Oldest
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSortMode("size_big")}
                    className="gap-2"
                  >
                    <Weight className="h-4 w-4" /> Size High → Low
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setSortMode("size_small")}
                    className="gap-2"
                  >
                    <Weight className="h-4 w-4" /> Size Low → High
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </motion.div>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative w-full max-w-xl">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search notes by title, uploader, roll no, filename or link…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <Button
              variant="outline"
              onClick={() => {
                setSearch("");
                setSortMode("date_new");
                setOnlyMine(false);
              }}
            >
              Reset
            </Button>
          </div>

          <div className="flex items-center gap-2 rounded-lg border bg-background/40 px-3 py-2">
            <div className="text-sm">Only my uploads</div>
            <Switch checked={onlyMine} onCheckedChange={setOnlyMine} />
          </div>
        </div>

        <div className="rounded-xl border bg-card/60 backdrop-blur">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="text-sm text-muted-foreground">
              {loading ? "Loading…" : `${filtered.length} item(s)`}
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={isTeacher ? "default" : "secondary"}>
                {isTeacher ? "Teacher" : "Student"}
              </Badge>
            </div>
          </div>
          <Separator />

          <ScrollArea className="h-[520px]">
            <div className="p-4">
              {loading ? (
                <div className="text-sm text-muted-foreground">
                  Loading notes…
                </div>
              ) : filtered.length === 0 ? (
                <div className="rounded-xl border bg-muted/30 p-6 text-center">
                  <div className="text-lg font-semibold">No notes found</div>
                  <div className="text-sm text-muted-foreground">
                    Upload a PDF/image/zip, upload a folder, or add a reference
                    link.
                  </div>
                  <div className="mt-4">
                    <Button
                      onClick={() => setOpenUpload(true)}
                      className="gap-2"
                    >
                      <Plus className="h-4 w-4" /> Upload first note
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-3">
                  {filtered.map((n) => (
                    <div
                      key={n.id}
                      className="group rounded-xl border bg-background/40 p-4 transition hover:shadow-md"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <div className="truncate text-lg font-semibold">
                              {n.title}
                            </div>
                            <Badge variant="outline">
                              {n.item_type === "link"
                                ? "Link"
                                : n.file_group_id
                                  ? "Folder"
                                  : "File"}
                            </Badge>
                          </div>

                          <div className="mt-1 text-sm text-muted-foreground">
                            Uploaded by{" "}
                            <span className="font-medium text-foreground">
                              {n.uploader?.name ?? "Unknown"}
                            </span>
                            {n.uploader?.roll_number ? (
                              <span className="text-muted-foreground">
                                {" "}
                                • Roll: {n.uploader.roll_number}
                              </span>
                            ) : null}
                            <span className="text-muted-foreground">
                              {" "}
                              • {formatDate(n.created_at)} •{" "}
                              {formatBytes(n.size_bytes)}
                            </span>
                          </div>

                          {n.item_type === "link" && n.url ? (
                            <div className="mt-2 truncate text-sm">
                              <a
                                className="text-cyan-300 underline underline-offset-4"
                                href={n.url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {n.url}
                              </a>
                            </div>
                          ) : n.main_file_name ? (
                            <div className="mt-2 truncate text-sm text-muted-foreground">
                              File:{" "}
                              <span className="text-foreground">
                                {n.main_file_name}
                              </span>
                            </div>
                          ) : n.file_group_id ? (
                            <div className="mt-2 text-sm text-muted-foreground">
                              Folder upload (multiple files)
                            </div>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          {n.file_group_id ? (
                            <Button
                              variant="secondary"
                              className="gap-2"
                              onClick={() => viewFolderFiles(n)}
                            >
                              <Eye className="h-4 w-4" /> Open
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              className="gap-2"
                              onClick={() => handleView(n)}
                            >
                              <Eye className="h-4 w-4" /> View
                            </Button>
                          )}

                          <Button
                            variant="outline"
                            className="gap-2"
                            onClick={() => handleDownload(n)}
                          >
                            <Download className="h-4 w-4" /> Download
                          </Button>

                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                className="gap-2"
                                onClick={() => handleView(n)}
                              >
                                <Eye className="h-4 w-4" /> Open
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="gap-2"
                                onClick={() => handleDownload(n)}
                              >
                                <Download className="h-4 w-4" /> Download
                              </DropdownMenuItem>

                              <Separator />

                              <DropdownMenuItem
                                className="gap-2 text-red-500 focus:text-red-500"
                                onClick={() => requestDelete(n)}
                                disabled={!canDelete(n)}
                              >
                                <Trash2 className="h-4 w-4" /> Delete
                                {!canDelete(n) ? (
                                  <span className="ml-auto text-xs text-muted-foreground">
                                    no access
                                  </span>
                                ) : null}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </ScrollArea>
        </div>

        <div className="mt-3 text-xs text-muted-foreground">
          <span className="font-medium">Tip:</span> Folder upload works best on
          desktop Chrome/Edge. On mobile, upload a ZIP.
        </div>
      </div>

      <NotesFileViewer
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        title={previewTitle}
        signedUrl={previewUrl}
        fileName={previewFileName}
      />

      <NotesFolderDialog
        open={folderOpen}
        onOpenChange={setFolderOpen}
        title={folderTitleUI}
        files={folderFilesUI}
        onOpenFile={openFolderFile}
        onDownloadFile={downloadFolderFile}
      />

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete note?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the note and its stored files.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirmed}
              className="bg-red-600 hover:bg-red-700"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
