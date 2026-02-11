"use client";

import * as React from "react";
import { Topbar } from "@/components/topbar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { motion } from "framer-motion";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileUp,
  Loader2,
  Plus,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
  email?: string | null; // Part 5.2
};

type HomeworkRow = {
  id: string;
  title: string;
  description: string | null;
  due_at: string;
  created_by: string;
  created_at: string;
};

type SubmissionRow = {
  id: string;
  homework_id: string;
  student_id: string;
  file_path: string;
  file_name: string;
  size_bytes: number | null;
  submitted_at: string;
  verified: boolean;
  verified_at: string | null;
  verified_by: string | null;
  student?: { name: string; roll_number: string | null } | null;
};

const BUCKET = "homework_files";

function formatDate(iso: string) {
  return new Date(iso).toLocaleString();
}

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

function isPastDue(dueIso: string) {
  return new Date(dueIso).getTime() < Date.now();
}

export default function HomeworkPage() {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const [loading, setLoading] = React.useState(true);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);

  const isTeacher = profile?.role === "teacher";

  const [homeworks, setHomeworks] = React.useState<HomeworkRow[]>([]);
  const [mySubs, setMySubs] = React.useState<Record<string, SubmissionRow>>({});

  const [openCreate, setOpenCreate] = React.useState(false);

  // teacher create form
  const [hwTitle, setHwTitle] = React.useState("");
  const [hwDesc, setHwDesc] = React.useState("");
  const [hwDue, setHwDue] = React.useState("");

  // student submit dialog
  const [openSubmit, setOpenSubmit] = React.useState(false);
  const [activeHomework, setActiveHomework] =
    React.useState<HomeworkRow | null>(null);
  const [submitFile, setSubmitFile] = React.useState<File | null>(null);

  // teacher submissions dialog
  const [openSubmissions, setOpenSubmissions] = React.useState(false);
  const [subsHomework, setSubsHomework] = React.useState<HomeworkRow | null>(
    null,
  );
  const [subsLoading, setSubsLoading] = React.useState(false);
  const [submissions, setSubmissions] = React.useState<SubmissionRow[]>([]);
  const [missing, setMissing] = React.useState<
    { id: string; name: string; roll: string | null }[]
  >([]);

  const [uploading, setUploading] = React.useState(false);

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
      .select("id, role, name, roll_number, email")
      .eq("id", uid)
      .single();
    if (error) throw error;
    return data as Profile;
  }

  async function loadHomeworks() {
    const { data, error } = await supabase
      .from("homeworks")
      .select("id, title, description, due_at, created_by, created_at")
      .order("due_at", { ascending: true });

    if (error) throw error;
    setHomeworks((data ?? []) as HomeworkRow[]);
  }

  async function loadMySubmissions(uid: string) {
    const { data, error } = await supabase
      .from("homework_submissions")
      .select(
        "id, homework_id, student_id, file_path, file_name, size_bytes, submitted_at, verified, verified_at, verified_by",
      )
      .eq("student_id", uid);

    if (error) throw error;

    const map: Record<string, SubmissionRow> = {};
    (data ?? []).forEach((s: any) => (map[s.homework_id] = s));
    setMySubs(map);
  }

  // ✅ Strong open method:
  // 1) signed URL
  // 2) if signed url fails, try download() and open blob
  async function openFile(path: string) {
    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, 300);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      return;
    } catch {
      // fallback download
    }

    const { data: file, error: dErr } = await supabase.storage
      .from(BUCKET)
      .download(path);
    if (dErr) throw dErr;

    const blobUrl = URL.createObjectURL(file);
    window.open(blobUrl, "_blank", "noopener,noreferrer");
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

        await loadHomeworks();
        await loadMySubmissions(uid);
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load homework");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- Teacher: Create homework ----------
  async function createHomework() {
    if (!userId) return toast.error("Not logged in");
    if (!hwTitle.trim()) return toast.error("Title required");
    if (!hwDue) return toast.error("Deadline required");

    const dueAt = new Date(hwDue).toISOString();

    try {
      const { data, error } = await supabase
        .from("homeworks")
        .insert({
          title: hwTitle.trim(),
          description: hwDesc.trim() ? hwDesc.trim() : null,
          due_at: dueAt,
          created_by: userId,
        })
        .select("id")
        .single();

      if (error) throw error;

      // (Email notification removed as requested)
      // No edge function call here.

      toast.success("Homework created");
      setHwTitle("");
      setHwDesc("");
      setHwDue("");
      setOpenCreate(false);

      await loadHomeworks();
    } catch (e: any) {
      toast.error(e?.message ?? "Create failed");
    }
  }

  // ✅ NEW: Teacher delete homework (and all submissions + files)
  async function deleteHomework(hw: HomeworkRow) {
    if (!userId) return toast.error("Not logged in");
    if (!isTeacher) return toast.error("Only teacher can delete homework");

    const ok = confirm(
      `Delete "${hw.title}"?\n\nThis will also delete ALL student submissions and uploaded files for this homework.`,
    );
    if (!ok) return;

    setUploading(true);
    try {
      // 1) Get all submission file paths for this homework
      const { data: subs, error: sErr } = await supabase
        .from("homework_submissions")
        .select("id, file_path")
        .eq("homework_id", hw.id);

      if (sErr) throw sErr;

      const paths = (subs ?? [])
        .map((s: any) => s.file_path as string)
        .filter((p) => p && p !== "__temp__");

      // 2) Delete files from storage (ignore not found)
      if (paths.length > 0) {
        const { error: rmErr } = await supabase.storage
          .from(BUCKET)
          .remove(paths);

        if (rmErr && !rmErr.message?.toLowerCase().includes("not found")) {
          throw rmErr;
        }
      }

      // 3) Delete all submissions rows
      const { error: delSubsErr } = await supabase
        .from("homework_submissions")
        .delete()
        .eq("homework_id", hw.id);

      if (delSubsErr) throw delSubsErr;

      // 4) Delete homework row
      const { error: delHwErr } = await supabase
        .from("homeworks")
        .delete()
        .eq("id", hw.id);

      if (delHwErr) throw delHwErr;

      toast.success("Homework deleted");

      // refresh UI
      await loadHomeworks();
      if (userId) await loadMySubmissions(userId);

      // if teacher was viewing this homework submissions, close dialog
      if (subsHomework?.id === hw.id) {
        setOpenSubmissions(false);
        setSubsHomework(null);
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to delete homework");
    } finally {
      setUploading(false);
    }
  }

  // ---------- Student: submit / replace submission ----------
  function openSubmitDialog(hw: HomeworkRow) {
    setActiveHomework(hw);
    setSubmitFile(null);
    setOpenSubmit(true);
  }

  async function submitHomework() {
    if (!userId) return toast.error("Not logged in");
    if (!activeHomework) return;
    if (isPastDue(activeHomework.due_at))
      return toast.error("Deadline passed. Submission closed.");
    if (!submitFile) return toast.error("Choose a file");

    const f = submitFile;
    const allowed = f.type === "application/pdf" || f.type.startsWith("image/");
    if (!allowed) return toast.error("Only PDF or Images are allowed.");

    setUploading(true);
    try {
      // If already submitted: delete old storage + row (replace flow)
      const existing = mySubs[activeHomework.id];
      if (existing) {
        const { error: rmErr } = await supabase.storage
          .from(BUCKET)
          .remove([existing.file_path]);
        // if file already missing, ignore and continue delete row
        if (rmErr && !rmErr.message?.toLowerCase().includes("not found"))
          throw rmErr;

        const { error: delErr } = await supabase
          .from("homework_submissions")
          .delete()
          .eq("id", existing.id);
        if (delErr) throw delErr;
      }

      // ✅ create deterministic new submission id first in DB (for path),
      // but we DO NOT set pending file_path now.
      const { data: sub, error: insErr } = await supabase
        .from("homework_submissions")
        .insert({
          homework_id: activeHomework.id,
          student_id: userId,
          file_path: "__temp__", // will update immediately after upload succeeds
          file_name: f.name,
          size_bytes: f.size,
          submitted_at: new Date().toISOString(),
          verified: false,
          verified_at: null,
          verified_by: null,
        })
        .select("id")
        .single();

      if (insErr) throw insErr;

      const submissionId = sub.id as string;
      const safeName = f.name.replaceAll(" ", "_");
      const storagePath = `homework/${userId}/${activeHomework.id}/${submissionId}/${safeName}`;

      // Upload
      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, f, {
          upsert: true,
          contentType: f.type || undefined,
        });
      if (upErr) {
        // cleanup the temp row if upload fails
        await supabase
          .from("homework_submissions")
          .delete()
          .eq("id", submissionId);
        throw upErr;
      }

      // Update row with real path
      const { error: updErr } = await supabase
        .from("homework_submissions")
        .update({
          file_path: storagePath,
          file_name: f.name,
          size_bytes: f.size,
        })
        .eq("id", submissionId);

      if (updErr) throw updErr;

      toast.success("Submitted");
      setOpenSubmit(false);
      setActiveHomework(null);
      await loadMySubmissions(userId);
    } catch (e: any) {
      toast.error(e?.message ?? "Submit failed");
    } finally {
      setUploading(false);
    }
  }

  async function deleteMySubmission(hw: HomeworkRow) {
    if (!userId) return toast.error("Not logged in");
    const sub = mySubs[hw.id];
    if (!sub) return;
    if (isPastDue(hw.due_at))
      return toast.error("Deadline passed. You cannot delete now.");

    const ok = confirm(
      "Delete your submission? You can re-upload before deadline.",
    );
    if (!ok) return;

    setUploading(true);
    try {
      const { error: rmErr } = await supabase.storage
        .from(BUCKET)
        .remove([sub.file_path]);
      if (rmErr && !rmErr.message?.toLowerCase().includes("not found"))
        throw rmErr;

      const { error: delErr } = await supabase
        .from("homework_submissions")
        .delete()
        .eq("id", sub.id);
      if (delErr) throw delErr;

      toast.success("Deleted submission");
      await loadMySubmissions(userId);
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    } finally {
      setUploading(false);
    }
  }

  // ---------- Teacher: view submissions + missing list ----------
  async function openTeacherSubmissions(hw: HomeworkRow) {
    setSubsHomework(hw);
    setOpenSubmissions(true);
    setSubsLoading(true);
    setSubmissions([]);
    setMissing([]);

    try {
      const { data, error } = await supabase
        .from("homework_submissions")
        .select(
          `
          id, homework_id, student_id, file_path, file_name, size_bytes, submitted_at,
          verified, verified_at, verified_by,
          student:profiles!homework_submissions_student_id_fkey(name, roll_number)
        `,
        )
        .eq("homework_id", hw.id)
        .order("submitted_at", { ascending: false });

      if (error) throw error;

      const rows = (data ?? []) as unknown as SubmissionRow[];
      setSubmissions(rows);

      const { data: students, error: stuErr } = await supabase
        .from("profiles")
        .select("id, name, roll_number")
        .eq("role", "student");

      if (stuErr) throw stuErr;

      const submittedIds = new Set(rows.map((r) => r.student_id));
      const miss = (students ?? [])
        .filter((s: any) => !submittedIds.has(s.id))
        .map((s: any) => ({
          id: s.id,
          name: s.name,
          roll: s.roll_number ?? null,
        }));

      setMissing(miss);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to load submissions");
    } finally {
      setSubsLoading(false);
    }
  }

  async function toggleVerify(sub: SubmissionRow) {
    if (!isTeacher) return;
    try {
      const newVal = !sub.verified;

      const { error } = await supabase
        .from("homework_submissions")
        .update({
          verified: newVal,
          verified_at: newVal ? new Date().toISOString() : null,
          verified_by: newVal ? userId : null,
        })
        .eq("id", sub.id);

      if (error) throw error;

      setSubmissions((prev) =>
        prev.map((x) =>
          x.id === sub.id
            ? {
                ...x,
                verified: newVal,
                verified_at: newVal ? new Date().toISOString() : null,
              }
            : x,
        ),
      );

      toast.success(newVal ? "Verified" : "Unverified");
    } catch (e: any) {
      toast.error(e?.message ?? "Update failed");
    }
  }

  async function viewSubmission(sub: SubmissionRow) {
    try {
      if (!sub.file_path || sub.file_path === "__temp__") {
        return toast.error("File path not ready. Ask student to re-submit.");
      }
      await openFile(sub.file_path);
    } catch (e: any) {
      toast.error(
        "Object not found. This usually means the file was not uploaded or was deleted.",
      );
    }
  }

  const activeHomeworks = homeworks.filter((h) => !isPastDue(h.due_at));
  const pastDueHomeworks = homeworks.filter((h) => isPastDue(h.due_at));

  const submittedHomeworks = homeworks.filter((h) => !!mySubs[h.id]);
  const missedHomeworks = homeworks.filter(
    (h) => isPastDue(h.due_at) && !mySubs[h.id],
  );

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
              <h1 className="text-3xl font-semibold tracking-tight">
                Homework
              </h1>
              <p className="text-muted-foreground">
                Deadlines, submissions, verification, and missed tracking — with
                premium UI.
              </p>
            </div>

            {isTeacher ? (
              <Dialog open={openCreate} onOpenChange={setOpenCreate}>
                <DialogTrigger asChild>
                  <Button className="gap-2">
                    <Plus className="h-4 w-4" /> Create Homework
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Create Homework</DialogTitle>
                  </DialogHeader>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Title</Label>
                      <Input
                        value={hwTitle}
                        onChange={(e) => setHwTitle(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Description (optional)</Label>
                      <Textarea
                        value={hwDesc}
                        onChange={(e) => setHwDesc(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Deadline</Label>
                      <Input
                        type="datetime-local"
                        value={hwDue}
                        onChange={(e) => setHwDue(e.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        Deadline is enforced automatically. Students cannot
                        submit after due date.
                      </p>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => setOpenCreate(false)}
                      >
                        Cancel
                      </Button>
                      <Button onClick={createHomework}>Create</Button>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            ) : (
              <Badge variant="secondary" className="w-fit">
                Student mode
              </Badge>
            )}
          </div>
        </motion.div>

        <div className="rounded-xl border bg-card/60 backdrop-blur">
          <div className="px-4 py-3">
            <Badge variant={isTeacher ? "default" : "secondary"}>
              {isTeacher ? "Teacher" : "Student"}
            </Badge>
          </div>
          <Separator />

          <Tabs defaultValue="active" className="p-4">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="active" className="gap-2">
                <Clock className="h-4 w-4" /> Active
              </TabsTrigger>

              {isTeacher ? (
                <TabsTrigger value="past" className="gap-2">
                  <XCircle className="h-4 w-4" /> Past Due
                </TabsTrigger>
              ) : (
                <TabsTrigger value="submitted" className="gap-2">
                  <CheckCircle2 className="h-4 w-4" /> Submitted
                </TabsTrigger>
              )}

              {isTeacher ? (
                <TabsTrigger value="all" className="gap-2">
                  <Users className="h-4 w-4" /> All
                </TabsTrigger>
              ) : (
                <TabsTrigger value="missed" className="gap-2">
                  <XCircle className="h-4 w-4" /> Missed
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="active" className="pt-4">
              <HomeworkList
                loading={loading}
                items={activeHomeworks}
                isTeacher={!!isTeacher}
                mySubs={mySubs}
                onSubmit={(hw) => openSubmitDialog(hw)}
                onDeleteSubmission={(hw) => deleteMySubmission(hw)}
                onOpenTeacherSubmissions={(hw) => openTeacherSubmissions(hw)}
                onDeleteHomework={(hw) => deleteHomework(hw)}
              />
            </TabsContent>

            {isTeacher ? (
              <TabsContent value="past" className="pt-4">
                <HomeworkList
                  loading={loading}
                  items={pastDueHomeworks}
                  isTeacher={true}
                  mySubs={mySubs}
                  onSubmit={() => {}}
                  onDeleteSubmission={() => {}}
                  onOpenTeacherSubmissions={(hw) => openTeacherSubmissions(hw)}
                  onDeleteHomework={(hw) => deleteHomework(hw)}
                />
              </TabsContent>
            ) : null}

            {!isTeacher ? (
              <TabsContent value="submitted" className="pt-4">
                <HomeworkList
                  loading={loading}
                  items={submittedHomeworks}
                  isTeacher={false}
                  mySubs={mySubs}
                  onSubmit={(hw) => openSubmitDialog(hw)}
                  onDeleteSubmission={(hw) => deleteMySubmission(hw)}
                  onOpenTeacherSubmissions={() => {}}
                  onDeleteHomework={() => {}}
                />
              </TabsContent>
            ) : null}

            {isTeacher ? (
              <TabsContent value="all" className="pt-4">
                <HomeworkList
                  loading={loading}
                  items={homeworks}
                  isTeacher={true}
                  mySubs={mySubs}
                  onSubmit={() => {}}
                  onDeleteSubmission={() => {}}
                  onOpenTeacherSubmissions={(hw) => openTeacherSubmissions(hw)}
                  onDeleteHomework={(hw) => deleteHomework(hw)}
                />
              </TabsContent>
            ) : null}

            {!isTeacher ? (
              <TabsContent value="missed" className="pt-4">
                <HomeworkList
                  loading={loading}
                  items={missedHomeworks}
                  isTeacher={false}
                  mySubs={mySubs}
                  onSubmit={() => {}}
                  onDeleteSubmission={() => {}}
                  onOpenTeacherSubmissions={() => {}}
                  onDeleteHomework={() => {}}
                />
              </TabsContent>
            ) : null}
          </Tabs>
        </div>
      </div>

      {/* Student submit dialog */}
      <Dialog open={openSubmit} onOpenChange={setOpenSubmit}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Submit Homework</DialogTitle>
          </DialogHeader>

          {!activeHomework ? (
            <div className="text-sm text-muted-foreground">
              No homework selected.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/20 p-3">
                <div className="font-semibold">{activeHomework.title}</div>
                <div className="text-sm text-muted-foreground">
                  Due: {formatDate(activeHomework.due_at)}
                </div>
                {isPastDue(activeHomework.due_at) ? (
                  <Badge variant="destructive" className="mt-2">
                    Past Due — submission closed
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="mt-2">
                    Active
                  </Badge>
                )}
              </div>

              <div className="space-y-2">
                <Label>Upload PDF/Image</Label>
                <Input
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setSubmitFile(e.target.files?.[0] ?? null)}
                  disabled={uploading || isPastDue(activeHomework.due_at)}
                />
                <p className="text-xs text-muted-foreground">
                  You can re-upload before deadline by deleting your previous
                  submission.
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  variant="ghost"
                  onClick={() => setOpenSubmit(false)}
                  disabled={uploading}
                >
                  Cancel
                </Button>
                <Button
                  onClick={submitHomework}
                  disabled={uploading || isPastDue(activeHomework.due_at)}
                >
                  {uploading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Uploading…
                    </>
                  ) : (
                    <>
                      <FileUp className="mr-2 h-4 w-4" />
                      Submit
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Teacher submissions dialog */}
      <Dialog open={openSubmissions} onOpenChange={setOpenSubmissions}>
        <DialogContent className="w-[min(92vw,960px)] max-w-none">
          <DialogHeader>
            <DialogTitle>
              Submissions{subsHomework ? ` — ${subsHomework.title}` : ""}
            </DialogTitle>
          </DialogHeader>

          {subsLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : (
            <div className="grid gap-4">
              <div className="w-full rounded-xl border bg-muted/10">
                <div className="px-4 py-3 font-semibold">
                  Submitted ({submissions.length})
                </div>
                <Separator />
                <ScrollArea className="h-[320px]">
                  <div className="p-4 grid gap-3">
                    {submissions.length === 0 ? (
                      <div className="text-sm text-muted-foreground">
                        No submissions yet.
                      </div>
                    ) : (
                      submissions.map((s) => (
                        <div
                          key={s.id}
                          className="w-full rounded-xl border bg-background/40 p-3"
                        >
                          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                {s.student?.name ?? "Unknown"}{" "}
                                {s.student?.roll_number ? (
                                  <span className="text-muted-foreground text-sm">
                                    • Roll {s.student.roll_number}
                                  </span>
                                ) : null}
                              </div>
                              <div className="text-sm text-muted-foreground">
                                {s.file_name} • {formatBytes(s.size_bytes)} •{" "}
                                {formatDate(s.submitted_at)}
                              </div>
                            </div>

                            <div className="flex w-full flex-wrap justify-start gap-2 md:w-auto md:justify-end">
                              <Button
                                variant="secondary"
                                className="gap-2"
                                onClick={() => viewSubmission(s)}
                              >
                                <Eye className="h-4 w-4" /> View
                              </Button>
                              <Button
                                variant="outline"
                                className="gap-2"
                                onClick={() => viewSubmission(s)}
                              >
                                <Download className="h-4 w-4" /> Download
                              </Button>
                              <Button
                                className="gap-2"
                                variant={s.verified ? "secondary" : "default"}
                                onClick={() => toggleVerify(s)}
                              >
                                <CheckCircle2 className="h-4 w-4" />
                                {s.verified ? "Verified" : "Verify"}
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </ScrollArea>
              </div>

              <div className="w-full rounded-xl border bg-muted/10">
                <div className="px-4 py-3 font-semibold">
                  Not Submitted ({missing.length})
                </div>
                <Separator />
                <ScrollArea className="h-[160px]">
                  <div className="p-4">
                    {missing.length === 0 ? (
                      <div className="text-sm text-muted-foreground">
                        Everyone submitted.
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        {missing.map((m) => (
                          <div
                            key={m.id}
                            className="w-full flex items-center justify-between rounded-lg border bg-background/40 p-3"
                          >
                            <div className="font-medium truncate">
                              {m.name}{" "}
                              {m.roll ? (
                                <span className="text-muted-foreground">
                                  • Roll {m.roll}
                                </span>
                              ) : null}
                            </div>
                            <Badge variant="destructive">Missing</Badge>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function HomeworkList(props: {
  loading: boolean;
  items: HomeworkRow[];
  isTeacher: boolean;
  mySubs: Record<string, SubmissionRow>;
  onSubmit: (hw: HomeworkRow) => void;
  onDeleteSubmission: (hw: HomeworkRow) => void;
  onOpenTeacherSubmissions: (hw: HomeworkRow) => void;
  onDeleteHomework: (hw: HomeworkRow) => void;
}) {
  const {
    loading,
    items,
    isTeacher,
    mySubs,
    onSubmit,
    onDeleteSubmission,
    onOpenTeacherSubmissions,
    onDeleteHomework,
  } = props;

  if (loading)
    return <div className="text-sm text-muted-foreground">Loading…</div>;

  if (items.length === 0) {
    return (
      <div className="rounded-xl border bg-muted/20 p-6 text-center">
        <div className="text-lg font-semibold">Nothing here</div>
        <div className="text-sm text-muted-foreground">
          No homework items in this section.
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {items.map((hw) => {
        const past = isPastDue(hw.due_at);
        const sub = mySubs[hw.id];

        return (
          <div
            key={hw.id}
            className="rounded-xl border bg-background/40 p-4 transition hover:shadow-md"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <div className="truncate text-lg font-semibold">
                    {hw.title}
                  </div>
                  {past ? (
                    <Badge variant="destructive">Past Due</Badge>
                  ) : (
                    <Badge variant="secondary">Active</Badge>
                  )}
                  {sub?.verified ? <Badge>Verified</Badge> : null}
                </div>

                {hw.description ? (
                  <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">
                    {hw.description}
                  </div>
                ) : null}

                <div className="mt-2 text-sm text-muted-foreground">
                  Due:{" "}
                  <span className="text-foreground">
                    {formatDate(hw.due_at)}
                  </span>
                </div>

                {!isTeacher ? (
                  <div className="mt-2 text-sm">
                    Status:{" "}
                    {sub ? (
                      <span className="font-medium">
                        Submitted {sub.verified ? "(Verified)" : "(Pending)"}
                      </span>
                    ) : past ? (
                      <span className="font-medium text-red-500">Missed</span>
                    ) : (
                      <span className="font-medium">Not submitted</span>
                    )}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isTeacher ? (
                  <>
                    <Button
                      className="gap-2"
                      onClick={() => onOpenTeacherSubmissions(hw)}
                    >
                      <Users className="h-4 w-4" /> Submissions
                    </Button>

                    <Button
                      variant="destructive"
                      className="gap-2"
                      onClick={() => onDeleteHomework(hw)}
                    >
                      <Trash2 className="h-4 w-4" /> Delete Homework
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      className="gap-2"
                      onClick={() => onSubmit(hw)}
                      disabled={past}
                    >
                      <FileUp className="h-4 w-4" />
                      {sub ? "Re-submit" : "Submit"}
                    </Button>

                    {sub ? (
                      <Button
                        variant="outline"
                        className="gap-2"
                        onClick={() => onDeleteSubmission(hw)}
                        disabled={past}
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
