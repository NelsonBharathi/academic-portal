"use client";

import * as React from "react";
import { Topbar } from "@/components/topbar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import {
  ArrowDownUp,
  ExternalLink,
  FileUp,
  Loader2,
  Search,
  Trash2,
} from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
};

type ModuleRow = {
  id: string;
  name: string;
  slug: string;
  icon: string;
  color: string;
  is_active: boolean;
  allow_student_upload: boolean;
  allow_student_delete_own: boolean;
};

type ModuleItemRow = {
  id: string;
  module_id: string;
  title: string;
  description: string | null;
  file_path: string | null;
  file_name: string | null;
  file_size: number | null;
  mime_type: string | null;
  link_url: string | null;
  created_by: string;
  created_at: string;
  uploader?: { name: string; roll_number: string | null } | null;
};

const BUCKET = "module_files";
type SortKey = "newest" | "name_az" | "size_desc";

function formatSize(n?: number | null) {
  if (!n || n <= 0) return "";
  const kb = n / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export default function DynamicModulePage({
  params,
}: {
  params: { slug: string };
}) {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const isTeacher = profile?.role === "teacher";

  const [moduleRow, setModuleRow] = React.useState<ModuleRow | null>(null);
  const [loading, setLoading] = React.useState(true);

  const [items, setItems] = React.useState<ModuleItemRow[]>([]);
  const [search, setSearch] = React.useState("");
  const [sortKey, setSortKey] = React.useState<SortKey>("newest");

  const [openCreate, setOpenCreate] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [desc, setDesc] = React.useState("");
  const [linkUrl, setLinkUrl] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);

  async function requireSession() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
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

  async function loadModule(slug: string) {
    const { data, error } = await supabase
      .from("modules")
      .select(
        "id, name, slug, icon, color, is_active, allow_student_upload, allow_student_delete_own",
      )
      .eq("slug", slug)
      .single();
    if (error) throw error;
    setModuleRow(data as ModuleRow);
  }

  async function loadItems(moduleId: string) {
    const { data, error } = await supabase
      .from("module_items")
      .select(
        `
        id, module_id, title, description,
        file_path, file_name, file_size, mime_type,
        link_url, created_by, created_at,
        uploader:profiles!module_items_created_by_fkey(name, roll_number)
      `,
      )
      .eq("module_id", moduleId)
      .order("created_at", { ascending: false });

    if (error) throw error;
    setItems((data ?? []) as any);
  }

  React.useEffect(() => {
    (async () => {
      try {
        const session = await requireSession();
        if (!session) return;

        const uid = session.user.id;
        setUserId(uid);
        setProfile(await loadProfile(uid));

        await loadModule(params.slug);
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load module");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.slug]);

  React.useEffect(() => {
    if (!moduleRow?.id) return;
    (async () => {
      try {
        await loadItems(moduleRow.id);
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load items");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moduleRow?.id]);

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    let arr = items.filter((x) => {
      const blob =
        `${x.title} ${x.description ?? ""} ${x.file_name ?? ""} ${x.link_url ?? ""} ${x.uploader?.name ?? ""} ${x.uploader?.roll_number ?? ""}`.toLowerCase();
      return !q || blob.includes(q);
    });

    arr = [...arr].sort((a, b) => {
      if (sortKey === "newest")
        return (
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      if (sortKey === "name_az")
        return (a.title ?? "").localeCompare(b.title ?? "");
      if (sortKey === "size_desc")
        return (b.file_size ?? -1) - (a.file_size ?? -1);
      return 0;
    });

    return arr;
  }, [items, search, sortKey]);

  async function openFile(path: string) {
    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, 300);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      return;
    } catch {}

    const { data: fileBlob, error: dErr } = await supabase.storage
      .from(BUCKET)
      .download(path);
    if (dErr) throw dErr;

    const url = URL.createObjectURL(fileBlob);
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function canCreate() {
    if (!moduleRow) return false;
    if (isTeacher) return true;
    return moduleRow.allow_student_upload;
  }

  function canDeleteItem(x: ModuleItemRow) {
    if (!moduleRow) return false;
    if (isTeacher) return true;
    return (
      moduleRow.allow_student_delete_own && !!userId && x.created_by === userId
    );
  }

  async function createItem() {
    if (!moduleRow?.id) return;
    if (!userId) return toast.error("Not logged in");
    if (!canCreate()) return toast.error("Upload disabled for students");

    if (!title.trim()) return toast.error("Title required");

    const cleanLink = linkUrl.trim();
    if (cleanLink && !/^https?:\/\//i.test(cleanLink)) {
      return toast.error("Link must start with http:// or https://");
    }

    setUploading(true);
    try {
      const { data: row, error: insErr } = await supabase
        .from("module_items")
        .insert({
          module_id: moduleRow.id,
          title: title.trim(),
          description: desc.trim() ? desc.trim() : null,
          link_url: cleanLink ? cleanLink : null,
          file_path: null,
          file_name: null,
          file_size: null,
          mime_type: null,
          created_by: userId,
        })
        .select("id")
        .single();

      if (insErr) throw insErr;
      const itemId = row.id as string;

      if (file) {
        const safe = file.name.replace(/[^\w.\-()\s]/g, "_");
        const filePath = `modules/${userId}/${moduleRow.id}/${itemId}/${safe}`;

        const up = await supabase.storage.from(BUCKET).upload(filePath, file, {
          upsert: true,
          contentType: file.type || "application/octet-stream",
        });
        if (up.error) {
          await supabase.from("module_items").delete().eq("id", itemId);
          throw up.error;
        }

        const { error: updErr } = await supabase
          .from("module_items")
          .update({
            file_path: filePath,
            file_name: file.name,
            file_size: file.size,
            mime_type: file.type || null,
          })
          .eq("id", itemId);

        if (updErr) throw updErr;
      }

      toast.success("Added");
      setOpenCreate(false);
      setTitle("");
      setDesc("");
      setLinkUrl("");
      setFile(null);

      await loadItems(moduleRow.id);
    } catch (e: any) {
      toast.error(e?.message ?? "Create failed");
    } finally {
      setUploading(false);
    }
  }

  async function deleteItem(x: ModuleItemRow) {
    if (!moduleRow?.id) return;
    if (!canDeleteItem(x)) return toast.error("Not allowed");

    const ok = confirm("Delete this item?");
    if (!ok) return;

    try {
      if (x.file_path) {
        await supabase.storage
          .from(BUCKET)
          .remove([x.file_path])
          .catch(() => {});
      }
      const { error } = await supabase
        .from("module_items")
        .delete()
        .eq("id", x.id);
      if (error) throw error;

      toast.success("Deleted");
      await loadItems(moduleRow.id);
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen">
        <Topbar />
        <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-muted-foreground">
          Loading…
        </div>
      </div>
    );
  }

  if (!moduleRow) {
    return (
      <div className="min-h-screen">
        <Topbar />
        <div className="mx-auto max-w-6xl px-4 py-10">
          <div className="rounded-xl border bg-muted/20 p-8">
            Module not found.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Topbar />

      <div className="mx-auto max-w-6xl px-4 py-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="mb-6"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight">
                {moduleRow.name}
              </h1>
              <p className="text-muted-foreground">
                Notes-style module • Files + Links • Search + Sort • Delete
                rules
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant={isTeacher ? "default" : "secondary"}>
                {isTeacher ? "Teacher" : "Student"}
              </Badge>

              <Dialog open={openCreate} onOpenChange={setOpenCreate}>
                <DialogTrigger asChild>
                  <Button className="gap-2" disabled={!canCreate()}>
                    <FileUp className="h-4 w-4" /> Add
                  </Button>
                </DialogTrigger>

                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Add item</DialogTitle>
                  </DialogHeader>

                  {!canCreate() ? (
                    <div className="text-sm text-muted-foreground">
                      Student upload is disabled for this module.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label>Title</Label>
                        <Input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Description (optional)</Label>
                        <Textarea
                          value={desc}
                          onChange={(e) => setDesc(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>Reference link (optional)</Label>
                        <Input
                          value={linkUrl}
                          onChange={(e) => setLinkUrl(e.target.value)}
                          placeholder="https://youtube.com/... or https://drive.google.com/..."
                        />
                      </div>

                      <div className="space-y-2">
                        <Label>File (optional)</Label>
                        <Input
                          type="file"
                          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button
                          variant="ghost"
                          onClick={() => setOpenCreate(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          onClick={createItem}
                          disabled={uploading}
                          className="gap-2"
                        >
                          {uploading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <FileUp className="h-4 w-4" />
                          )}
                          Create
                        </Button>
                      </div>
                    </div>
                  )}
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </motion.div>

        <div className="rounded-xl border bg-card/60 backdrop-blur">
          <div className="p-4 grid gap-3 md:grid-cols-[1fr,auto] md:items-center">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8"
                placeholder="Search title / file / link / uploader…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <ArrowDownUp className="h-4 w-4 text-muted-foreground" />
              <select
                id="module-sort"
                aria-label="Sort items"
                className="h-10 rounded-md border bg-background px-3 text-sm"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
              >
                <option value="newest">Newest</option>
                <option value="name_az">Title A-Z</option>
                <option value="size_desc">Largest file</option>
              </select>
            </div>
          </div>
          <Separator />

          {/* ✅ Smooth scrolling, top+bottom always reachable */}
          <ScrollArea className="h-[70vh]">
            <div className="p-4 grid gap-3">
              {filtered.length === 0 ? (
                <div className="rounded-xl border bg-muted/20 p-8 text-center">
                  <div className="text-lg font-semibold">No items</div>
                  <div className="text-sm text-muted-foreground">
                    Click “Add” to upload content.
                  </div>
                </div>
              ) : (
                filtered.map((x) => (
                  <div
                    key={x.id}
                    className="rounded-xl border bg-background/40 p-4"
                  >
                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                      <div className="min-w-0">
                        <div className="text-lg font-semibold truncate">
                          {x.title}
                        </div>
                        {x.description ? (
                          <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">
                            {x.description}
                          </div>
                        ) : null}

                        <div className="mt-2 text-sm text-muted-foreground">
                          By{" "}
                          <span className="text-foreground">
                            {x.uploader?.name ?? "Unknown"}
                          </span>
                          {x.uploader?.roll_number ? (
                            <span> • Roll {x.uploader.roll_number}</span>
                          ) : null}
                          <span>
                            {" "}
                            • {new Date(x.created_at).toLocaleString()}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-2">
                          {x.file_name ? (
                            <Badge variant="secondary">
                              {x.file_name}
                              {x.file_size
                                ? ` • ${formatSize(x.file_size)}`
                                : ""}
                            </Badge>
                          ) : null}
                          {x.link_url ? <Badge>Link</Badge> : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {x.file_path ? (
                          <Button
                            variant="secondary"
                            onClick={() => openFile(x.file_path!)}
                          >
                            Open file
                          </Button>
                        ) : null}

                        {x.link_url ? (
                          <Button
                            variant="outline"
                            className="gap-2"
                            onClick={() =>
                              window.open(
                                x.link_url!,
                                "_blank",
                                "noopener,noreferrer",
                              )
                            }
                          >
                            <ExternalLink className="h-4 w-4" />
                            Open link
                          </Button>
                        ) : null}

                        {canDeleteItem(x) ? (
                          <Button
                            variant="destructive"
                            className="gap-2"
                            onClick={() => deleteItem(x)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
