"use client";

import * as React from "react";
import Link from "next/link";
import { Topbar } from "@/components/topbar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

import {
  Plus,
  GripVertical,
  Trash2,
  Eye,
  EyeOff,
  Sparkles,
  LayoutGrid,
  ExternalLink,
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
  sort_order: number;
  is_active: boolean;
  allow_student_upload: boolean;
  allow_student_delete_own: boolean;
  created_at: string;
};

function slugify(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

const ICONS = [
  "Folder",
  "Book",
  "FileText",
  "Video",
  "Clipboard",
  "GraduationCap",
  "Sparkles",
  "LayoutGrid",
] as const;

const COLORS = ["cyan", "violet", "emerald", "amber", "rose", "sky"] as const;

export default function ModulesAdminPage() {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const isTeacher = profile?.role === "teacher";

  const [loading, setLoading] = React.useState(true);
  const [modules, setModules] = React.useState<ModuleRow[]>([]);

  const [openCreate, setOpenCreate] = React.useState(false);
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [icon, setIcon] = React.useState<(typeof ICONS)[number]>("Folder");
  const [color, setColor] = React.useState<(typeof COLORS)[number]>("cyan");
  const [allowUpload, setAllowUpload] = React.useState(true);
  const [allowDeleteOwn, setAllowDeleteOwn] = React.useState(true);

  async function requireTeacher() {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      window.location.href = "/login";
      return;
    }
    const uid = sessionData.session.user.id;

    const { data: prof, error } = await supabase
      .from("profiles")
      .select("id, role, name, roll_number")
      .eq("id", uid)
      .single();

    if (error) {
      toast.error(error.message);
      window.location.href = "/login";
      return;
    }

    setProfile(prof as Profile);
    if ((prof as Profile).role !== "teacher") {
      toast.error("Only teacher can manage modules.");
      window.location.href = "/dashboard";
      return;
    }
  }

  async function loadModules() {
    const { data, error } = await supabase
      .from("modules")
      .select(
        "id, name, slug, icon, color, sort_order, is_active, allow_student_upload, allow_student_delete_own, created_at",
      )
      .order("sort_order", { ascending: true });

    if (error) throw error;
    setModules((data ?? []) as ModuleRow[]);
  }

  React.useEffect(() => {
    (async () => {
      try {
        await requireTeacher();
        await loadModules();
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load modules");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createModule() {
    if (!isTeacher) return;
    if (!name.trim()) return toast.error("Module name required");

    const s = slug.trim() ? slugify(slug) : slugify(name);
    if (!s) return toast.error("Slug invalid");

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user.id;
      if (!uid) return toast.error("Not logged in");

      const maxOrder = modules.length
        ? Math.max(...modules.map((m) => m.sort_order))
        : 100;

      const { error } = await supabase.from("modules").insert({
        name: name.trim(),
        slug: s,
        icon,
        color,
        sort_order: maxOrder + 10,
        is_active: true,
        allow_student_upload: allowUpload,
        allow_student_delete_own: allowDeleteOwn,
        created_by: uid,
      });

      if (error) throw error;

      toast.success("Module created");
      setOpenCreate(false);
      setName("");
      setSlug("");
      setIcon("Folder");
      setColor("cyan");
      setAllowUpload(true);
      setAllowDeleteOwn(true);

      await loadModules();
    } catch (e: any) {
      toast.error(e?.message ?? "Create failed");
    }
  }

  async function toggleActive(m: ModuleRow) {
    try {
      const { error } = await supabase
        .from("modules")
        .update({ is_active: !m.is_active })
        .eq("id", m.id);
      if (error) throw error;

      setModules((prev) =>
        prev.map((x) =>
          x.id === m.id ? { ...x, is_active: !x.is_active } : x,
        ),
      );
    } catch (e: any) {
      toast.error(e?.message ?? "Update failed");
    }
  }

  async function savePermissions(m: ModuleRow, next: Partial<ModuleRow>) {
    try {
      const { error } = await supabase
        .from("modules")
        .update(next)
        .eq("id", m.id);
      if (error) throw error;

      setModules((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, ...(next as any) } : x)),
      );
      toast.success("Saved");
    } catch (e: any) {
      toast.error(e?.message ?? "Save failed");
    }
  }

  async function deleteModule(m: ModuleRow) {
    const ok = confirm(
      `Delete module "${m.name}"?\n\nThis will remove all items inside it.`,
    );
    if (!ok) return;

    try {
      const { error } = await supabase.from("modules").delete().eq("id", m.id);
      if (error) throw error;
      toast.success("Deleted");
      await loadModules();
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    }
  }

  async function move(m: ModuleRow, dir: "up" | "down") {
    const idx = modules.findIndex((x) => x.id === m.id);
    if (idx < 0) return;
    const targetIdx = dir === "up" ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= modules.length) return;

    const a = modules[idx];
    const b = modules[targetIdx];

    try {
      const { error: e1 } = await supabase
        .from("modules")
        .update({ sort_order: b.sort_order })
        .eq("id", a.id);
      if (e1) throw e1;

      const { error: e2 } = await supabase
        .from("modules")
        .update({ sort_order: a.sort_order })
        .eq("id", b.id);
      if (e2) throw e2;

      await loadModules();
    } catch (e: any) {
      toast.error(e?.message ?? "Reorder failed");
    }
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
              <h1 className="text-3xl font-semibold tracking-tight flex items-center gap-2">
                <LayoutGrid className="h-6 w-6" /> Add Modules
              </h1>
              <p className="text-muted-foreground">
                Teacher creates new icons. Each module is a Notes-like page
                (files + links + search/sort + delete rules).
              </p>
            </div>

            <Dialog open={openCreate} onOpenChange={setOpenCreate}>
              <DialogTrigger asChild>
                <Button className="gap-2">
                  <Plus className="h-4 w-4" /> Create Module
                </Button>
              </DialogTrigger>

              <DialogContent className="max-w-xl">
                <DialogHeader>
                  <DialogTitle>Create new module</DialogTitle>
                </DialogHeader>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label>Name</Label>
                    <Input
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (!slug.trim()) setSlug(slugify(e.target.value));
                      }}
                      placeholder="e.g. Lab Notes"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Slug (URL)</Label>
                    <Input
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="e.g. lab-notes"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="module-icon">Icon</Label>
                    <select
                      id="module-icon"
                      aria-label="Module icon"
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                      value={icon}
                      onChange={(e) => setIcon(e.target.value as any)}
                    >
                      {ICONS.map((i) => (
                        <option key={i} value={i}>
                          {i}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="module-color">Accent color</Label>
                    <select
                      id="module-color"
                      aria-label="Module accent color"
                      className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                      value={color}
                      onChange={(e) => setColor(e.target.value as any)}
                    >
                      {COLORS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-xl border bg-muted/10 p-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium">Allow student upload</div>
                        <div className="text-xs text-muted-foreground">
                          If off, only teacher can add files/links.
                        </div>
                      </div>
                      <Switch
                        checked={allowUpload}
                        onCheckedChange={setAllowUpload}
                      />
                    </div>

                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-medium">
                          Allow students delete own
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Teacher can always delete everything.
                        </div>
                      </div>
                      <Switch
                        checked={allowDeleteOwn}
                        onCheckedChange={setAllowDeleteOwn}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button
                      variant="ghost"
                      onClick={() => setOpenCreate(false)}
                    >
                      Cancel
                    </Button>
                    <Button className="gap-2" onClick={createModule}>
                      <Sparkles className="h-4 w-4" />
                      Create
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </motion.div>

        <div className="rounded-xl border bg-card/60 backdrop-blur">
          <div className="px-4 py-3 flex items-center justify-between">
            <Badge variant="default">Teacher</Badge>
            <div className="text-sm text-muted-foreground">
              {loading ? "Loading…" : `${modules.length} module(s)`}
            </div>
          </div>
          <Separator />

          <div className="p-4 grid gap-3">
            {modules.length === 0 ? (
              <div className="rounded-xl border bg-muted/20 p-8 text-center">
                <div className="text-lg font-semibold">No modules yet</div>
                <div className="text-sm text-muted-foreground">
                  Click “Create Module” to add your first custom icon.
                </div>
              </div>
            ) : (
              modules.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border bg-background/40 p-4"
                >
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <GripVertical className="h-4 w-4 text-muted-foreground" />
                        <div className="truncate text-lg font-semibold">
                          {m.name}
                        </div>
                        <Badge variant="secondary">/m/{m.slug}</Badge>
                        <Badge
                          variant={m.is_active ? "secondary" : "destructive"}
                        >
                          {m.is_active ? "Active" : "Hidden"}
                        </Badge>
                      </div>

                      <div className="mt-3 grid gap-2 md:grid-cols-2">
                        <div className="flex items-center justify-between rounded-lg border bg-muted/10 px-3 py-2">
                          <div className="text-sm">
                            Student upload
                            <div className="text-xs text-muted-foreground">
                              {m.allow_student_upload ? "Enabled" : "Disabled"}
                            </div>
                          </div>
                          <Switch
                            checked={m.allow_student_upload}
                            onCheckedChange={(v) =>
                              savePermissions(m, { allow_student_upload: v })
                            }
                          />
                        </div>

                        <div className="flex items-center justify-between rounded-lg border bg-muted/10 px-3 py-2">
                          <div className="text-sm">
                            Student delete own
                            <div className="text-xs text-muted-foreground">
                              {m.allow_student_delete_own
                                ? "Enabled"
                                : "Disabled"}
                            </div>
                          </div>
                          <Switch
                            checked={m.allow_student_delete_own}
                            onCheckedChange={(v) =>
                              savePermissions(m, {
                                allow_student_delete_own: v,
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="mt-3 text-sm">
                        Open:{" "}
                        <Link
                          className="underline inline-flex items-center gap-1"
                          href={`/m/${m.slug}`}
                        >
                          /m/{m.slug} <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" onClick={() => move(m, "up")}>
                        Up
                      </Button>
                      <Button variant="outline" onClick={() => move(m, "down")}>
                        Down
                      </Button>

                      <Button
                        variant={m.is_active ? "secondary" : "outline"}
                        className="gap-2"
                        onClick={() => toggleActive(m)}
                      >
                        {m.is_active ? (
                          <>
                            <EyeOff className="h-4 w-4" /> Hide
                          </>
                        ) : (
                          <>
                            <Eye className="h-4 w-4" /> Show
                          </>
                        )}
                      </Button>

                      <Button
                        variant="destructive"
                        className="gap-2"
                        onClick={() => deleteModule(m)}
                      >
                        <Trash2 className="h-4 w-4" /> Delete
                      </Button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
