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
  Search,
  Filter,
  ArrowDownUp,
  Star,
  UserX,
} from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
};

type AssignmentRow = {
  id: string;
  title: string;
  description: string | null;
  due_at: string;
  created_by: string;
  created_at: string;
};

type AssignmentSubmissionRow = {
  id: string;
  assignment_id: string;
  student_id: string;

  file_path: string;
  file_name: string;
  size_bytes: number | null;
  submitted_at: string;

  verified: boolean;
  verified_at: string | null;
  verified_by: string | null;

  marks: number | null;
  feedback: string | null;

  student?: { name: string; roll_number: string | null } | null;
};

type MissingStudent = { id: string; name: string; roll: string | null };

const BUCKET = "assignment_files";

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

type SortKey =
  | "submitted_desc"
  | "roll_asc"
  | "roll_desc"
  | "name_asc"
  | "marks_desc";

export default function AssignmentsPage() {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const [loading, setLoading] = React.useState(true);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const isTeacher = profile?.role === "teacher";

  const [assignments, setAssignments] = React.useState<AssignmentRow[]>([]);
  const [mySubs, setMySubs] = React.useState<
    Record<string, AssignmentSubmissionRow>
  >({});

  // create dialog (teacher)
  const [openCreate, setOpenCreate] = React.useState(false);
  const [aTitle, setATitle] = React.useState("");
  const [aDesc, setADesc] = React.useState("");
  const [aDue, setADue] = React.useState("");

  // submit dialog (student)
  const [openSubmit, setOpenSubmit] = React.useState(false);
  const [activeAssignment, setActiveAssignment] =
    React.useState<AssignmentRow | null>(null);
  const [submitFile, setSubmitFile] = React.useState<File | null>(null);
  const [uploading, setUploading] = React.useState(false);

  // teacher submissions dialog
  const [openSubs, setOpenSubs] = React.useState(false);
  const [subsAssignment, setSubsAssignment] =
    React.useState<AssignmentRow | null>(null);
  const [subsLoading, setSubsLoading] = React.useState(false);
  const [submissions, setSubmissions] = React.useState<
    AssignmentSubmissionRow[]
  >([]);
  const [missing, setMissing] = React.useState<MissingStudent[]>([]);

  // teacher filters/search
  const [teacherSearch, setTeacherSearch] = React.useState("");
  const [rollFilter, setRollFilter] = React.useState<string>("ALL");
  const [groupByRoll, setGroupByRoll] = React.useState<boolean>(true);
  const [sortKey, setSortKey] = React.useState<SortKey>("submitted_desc");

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

  async function loadAssignments() {
    const { data, error } = await supabase
      .from("assignments")
      .select("id, title, description, due_at, created_by, created_at")
      .order("due_at", { ascending: true });
    if (error) throw error;
    setAssignments((data ?? []) as AssignmentRow[]);
  }

  async function loadMySubmissions(uid: string) {
    const { data, error } = await supabase
      .from("assignment_submissions")
      .select(
        "id, assignment_id, student_id, file_path, file_name, size_bytes, submitted_at, verified, verified_at, verified_by, marks, feedback",
      )
      .eq("student_id", uid);

    if (error) throw error;

    const map: Record<string, AssignmentSubmissionRow> = {};
    (data ?? []).forEach((s: any) => (map[s.assignment_id] = s));
    setMySubs(map);
  }

  async function openFile(path: string) {
    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, 300);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      return;
    } catch {}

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

        await loadAssignments();
        await loadMySubmissions(uid);
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load assignments");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------- Teacher: create assignment --------
  async function createAssignment() {
    if (!userId) return toast.error("Not logged in");
    if (!aTitle.trim()) return toast.error("Title required");
    if (!aDue) return toast.error("Deadline required");

    try {
      const dueAt = new Date(aDue).toISOString();
      const { error } = await supabase.from("assignments").insert({
        title: aTitle.trim(),
        description: aDesc.trim() ? aDesc.trim() : null,
        due_at: dueAt,
        created_by: userId,
      });
      if (error) throw error;

      toast.success("Assignment created");
      setATitle("");
      setADesc("");
      setADue("");
      setOpenCreate(false);
      await loadAssignments();
    } catch (e: any) {
      toast.error(e?.message ?? "Create failed");
    }
  }

  // -------- Student: submit / replace --------
  function openSubmitDialog(a: AssignmentRow) {
    setActiveAssignment(a);
    setSubmitFile(null);
    setOpenSubmit(true);
  }

  async function submitAssignment() {
    if (!userId) return toast.error("Not logged in");
    if (!activeAssignment) return;
    if (isPastDue(activeAssignment.due_at))
      return toast.error("Deadline passed. Submission closed.");
    if (!submitFile) return toast.error("Choose a file");

    const f = submitFile;
    const allowed = f.type === "application/pdf" || f.type.startsWith("image/");
    if (!allowed) return toast.error("Only PDF or Images allowed.");

    setUploading(true);
    try {
      const existing = mySubs[activeAssignment.id];
      if (existing) {
        const { error: rmErr } = await supabase.storage
          .from(BUCKET)
          .remove([existing.file_path]);
        if (rmErr && !rmErr.message?.toLowerCase().includes("not found"))
          throw rmErr;

        const { error: delErr } = await supabase
          .from("assignment_submissions")
          .delete()
          .eq("id", existing.id);
        if (delErr) throw delErr;
      }

      const { data: sub, error: insErr } = await supabase
        .from("assignment_submissions")
        .insert({
          assignment_id: activeAssignment.id,
          student_id: userId,
          file_path: "__temp__",
          file_name: f.name,
          size_bytes: f.size,
          submitted_at: new Date().toISOString(),
          verified: false,
          verified_at: null,
          verified_by: null,
          marks: null,
          feedback: null,
        })
        .select("id")
        .single();
      if (insErr) throw insErr;

      const submissionId = sub.id as string;
      const safeName = f.name.replaceAll(" ", "_");
      const storagePath = `assignments/${userId}/${activeAssignment.id}/${submissionId}/${safeName}`;

      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, f, {
          upsert: true,
          contentType: f.type || undefined,
        });
      if (upErr) {
        await supabase
          .from("assignment_submissions")
          .delete()
          .eq("id", submissionId);
        throw upErr;
      }

      const { error: updErr } = await supabase
        .from("assignment_submissions")
        .update({
          file_path: storagePath,
          file_name: f.name,
          size_bytes: f.size,
        })
        .eq("id", submissionId);
      if (updErr) throw updErr;

      toast.success("Submitted");
      setOpenSubmit(false);
      setActiveAssignment(null);
      await loadMySubmissions(userId);
    } catch (e: any) {
      toast.error(e?.message ?? "Submit failed");
    } finally {
      setUploading(false);
    }
  }

  async function deleteMySubmission(a: AssignmentRow) {
    if (!userId) return toast.error("Not logged in");
    const sub = mySubs[a.id];
    if (!sub) return;

    if (isPastDue(a.due_at))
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
        .from("assignment_submissions")
        .delete()
        .eq("id", sub.id);
      if (delErr) throw delErr;

      toast.success("Deleted");
      await loadMySubmissions(userId);
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    } finally {
      setUploading(false);
    }
  }

  // -------- Teacher: submissions + grading + missing list --------
  async function openTeacherSubmissions(a: AssignmentRow) {
    setSubsAssignment(a);
    setOpenSubs(true);
    setSubsLoading(true);

    setTeacherSearch("");
    setRollFilter("ALL");
    setSortKey("submitted_desc");
    setGroupByRoll(true);

    setSubmissions([]);
    setMissing([]);

    try {
      const { data, error } = await supabase
        .from("assignment_submissions")
        .select(
          `
          id, assignment_id, student_id,
          file_path, file_name, size_bytes, submitted_at,
          verified, verified_at, verified_by,
          marks, feedback,
          student:profiles!assignment_submissions_student_id_fkey(name, roll_number)
        `,
        )
        .eq("assignment_id", a.id)
        .order("submitted_at", { ascending: false });

      if (error) throw error;

      const rows = (data ?? []) as unknown as AssignmentSubmissionRow[];
      setSubmissions(rows);

      // missing list (students who didn't submit)
      const { data: students, error: stuErr } = await supabase
        .from("profiles")
        .select("id, name, roll_number")
        .eq("role", "student");

      if (stuErr) throw stuErr;

      const submittedIds = new Set(rows.map((r) => r.student_id));
      const miss: MissingStudent[] = (students ?? [])
        .filter((s: any) => !submittedIds.has(s.id))
        .map((s: any) => ({ id: s.id, name: s.name, roll: s.roll_number }));

      // sort missing by roll (numeric friendly)
      miss.sort((a, b) =>
        (a.roll ?? "ZZZ").localeCompare(b.roll ?? "ZZZ", undefined, {
          numeric: true,
        }),
      );

      setMissing(miss);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to load submissions");
    } finally {
      setSubsLoading(false);
    }
  }

  async function toggleVerify(sub: AssignmentSubmissionRow) {
    if (!isTeacher) return;
    try {
      const newVal = !sub.verified;

      const { error } = await supabase
        .from("assignment_submissions")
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
                verified_by: newVal ? (userId ?? null) : null,
              }
            : x,
        ),
      );
    } catch (e: any) {
      toast.error(e?.message ?? "Update failed");
    }
  }

  async function saveGrade(
    subId: string,
    marks: number | null,
    feedback: string | null,
  ) {
    if (!isTeacher) return;
    try {
      const { error } = await supabase
        .from("assignment_submissions")
        .update({
          marks,
          feedback: feedback?.trim() ? feedback.trim() : null,
        })
        .eq("id", subId);

      if (error) throw error;

      setSubmissions((prev) =>
        prev.map((x) => (x.id === subId ? { ...x, marks, feedback } : x)),
      );

      toast.success("Saved");
    } catch (e: any) {
      toast.error(e?.message ?? "Save failed");
    }
  }

  async function viewSubmission(sub: AssignmentSubmissionRow) {
    try {
      if (!sub.file_path || sub.file_path === "__temp__") {
        return toast.error("File path not ready. Ask student to re-submit.");
      }
      await openFile(sub.file_path);
    } catch {
      toast.error("File missing / deleted in Storage.");
    }
  }

  // ---------- Student sections ----------
  const activeAssignments = assignments.filter((a) => !isPastDue(a.due_at));
  const pastAssignments = assignments.filter((a) => isPastDue(a.due_at));
  const submittedAssignments = assignments.filter((a) => !!mySubs[a.id]);
  const missedAssignments = assignments.filter(
    (a) => isPastDue(a.due_at) && !mySubs[a.id],
  );

  // ---------- Teacher filtering ----------
  const rollOptions = React.useMemo(() => {
    const set = new Set<string>();
    submissions.forEach((s) => {
      const r = s.student?.roll_number?.trim();
      if (r) set.add(r);
    });
    return Array.from(set).sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [submissions]);

  const filteredSubs = React.useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();

    let arr = submissions.filter((s) => {
      const name = (s.student?.name ?? "").toLowerCase();
      const roll = (s.student?.roll_number ?? "").toLowerCase();
      const file = (s.file_name ?? "").toLowerCase();

      const matchesSearch =
        !q || name.includes(q) || roll.includes(q) || file.includes(q);

      const matchesRoll =
        rollFilter === "ALL" || (s.student?.roll_number ?? "") === rollFilter;

      return matchesSearch && matchesRoll;
    });

    const rollVal = (s: AssignmentSubmissionRow) =>
      s.student?.roll_number ?? "";
    const nameVal = (s: AssignmentSubmissionRow) =>
      (s.student?.name ?? "").toLowerCase();

    arr = arr.sort((a, b) => {
      if (sortKey === "submitted_desc") {
        return (
          new Date(b.submitted_at).getTime() -
          new Date(a.submitted_at).getTime()
        );
      }
      if (sortKey === "roll_asc") {
        return rollVal(a).localeCompare(rollVal(b), undefined, {
          numeric: true,
        });
      }
      if (sortKey === "roll_desc") {
        return rollVal(b).localeCompare(rollVal(a), undefined, {
          numeric: true,
        });
      }
      if (sortKey === "name_asc") {
        return nameVal(a).localeCompare(nameVal(b));
      }
      if (sortKey === "marks_desc") {
        return (b.marks ?? -1) - (a.marks ?? -1);
      }
      return 0;
    });

    return arr;
  }, [submissions, teacherSearch, rollFilter, sortKey]);

  const groupedByRoll = React.useMemo(() => {
    const map = new Map<string, AssignmentSubmissionRow[]>();
    filteredSubs.forEach((s) => {
      const roll = s.student?.roll_number?.trim() || "NO_ROLL";
      if (!map.has(roll)) map.set(roll, []);
      map.get(roll)!.push(s);
    });

    const keys = Array.from(map.keys()).sort((a, b) =>
      a === "NO_ROLL"
        ? 1
        : b === "NO_ROLL"
          ? -1
          : a.localeCompare(b, undefined, { numeric: true }),
    );

    return keys.map((k) => ({ roll: k, items: map.get(k)! }));
  }, [filteredSubs]);

  const stats = React.useMemo(() => {
    const total = submissions.length;
    const shown = filteredSubs.length;
    const verified = submissions.filter((s) => s.verified).length;
    const graded = submissions.filter(
      (s) => typeof s.marks === "number",
    ).length;
    return { total, shown, verified, graded };
  }, [submissions, filteredSubs]);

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
                Assignments
              </h1>
              <p className="text-muted-foreground">
                Submit before due date • Teacher can grade with marks + feedback
              </p>
            </div>

            {isTeacher ? (
              <Dialog open={openCreate} onOpenChange={setOpenCreate}>
                <DialogTrigger asChild>
                  <Button className="gap-2">
                    <Plus className="h-4 w-4" /> Create Assignment
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Create Assignment</DialogTitle>
                  </DialogHeader>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Title</Label>
                      <Input
                        value={aTitle}
                        onChange={(e) => setATitle(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Description (optional)</Label>
                      <Textarea
                        value={aDesc}
                        onChange={(e) => setADesc(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Deadline</Label>
                      <Input
                        type="datetime-local"
                        value={aDue}
                        onChange={(e) => setADue(e.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        Students cannot submit after due date. Past items go to
                        “Missed”.
                      </p>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => setOpenCreate(false)}
                      >
                        Cancel
                      </Button>
                      <Button onClick={createAssignment}>Create</Button>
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

              {!isTeacher ? (
                <TabsTrigger value="missed" className="gap-2">
                  <XCircle className="h-4 w-4" /> Missed
                </TabsTrigger>
              ) : (
                <TabsTrigger value="all" className="gap-2">
                  <Users className="h-4 w-4" /> All
                </TabsTrigger>
              )}
            </TabsList>

            <TabsContent value="active" className="pt-4">
              <AssignmentList
                loading={loading}
                items={activeAssignments}
                isTeacher={!!isTeacher}
                mySubs={mySubs}
                onSubmit={(a) => openSubmitDialog(a)}
                onDeleteSubmission={(a) => deleteMySubmission(a)}
                onOpenTeacherSubmissions={(a) => openTeacherSubmissions(a)}
              />
            </TabsContent>

            {isTeacher ? (
              <TabsContent value="past" className="pt-4">
                <AssignmentList
                  loading={loading}
                  items={pastAssignments}
                  isTeacher={true}
                  mySubs={mySubs}
                  onSubmit={() => {}}
                  onDeleteSubmission={() => {}}
                  onOpenTeacherSubmissions={(a) => openTeacherSubmissions(a)}
                />
              </TabsContent>
            ) : null}

            {!isTeacher ? (
              <TabsContent value="submitted" className="pt-4">
                <AssignmentList
                  loading={loading}
                  items={submittedAssignments}
                  isTeacher={false}
                  mySubs={mySubs}
                  onSubmit={(a) => openSubmitDialog(a)}
                  onDeleteSubmission={(a) => deleteMySubmission(a)}
                  onOpenTeacherSubmissions={() => {}}
                />
              </TabsContent>
            ) : null}

            {!isTeacher ? (
              <TabsContent value="missed" className="pt-4">
                <AssignmentList
                  loading={loading}
                  items={missedAssignments}
                  isTeacher={false}
                  mySubs={mySubs}
                  onSubmit={() => {}}
                  onDeleteSubmission={() => {}}
                  onOpenTeacherSubmissions={() => {}}
                />
              </TabsContent>
            ) : null}

            {isTeacher ? (
              <TabsContent value="all" className="pt-4">
                <AssignmentList
                  loading={loading}
                  items={assignments}
                  isTeacher={true}
                  mySubs={mySubs}
                  onSubmit={() => {}}
                  onDeleteSubmission={() => {}}
                  onOpenTeacherSubmissions={(a) => openTeacherSubmissions(a)}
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
            <DialogTitle>Submit Assignment</DialogTitle>
          </DialogHeader>

          {!activeAssignment ? (
            <div className="text-sm text-muted-foreground">
              No assignment selected.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/20 p-3">
                <div className="font-semibold">{activeAssignment.title}</div>
                <div className="text-sm text-muted-foreground">
                  Due: {formatDate(activeAssignment.due_at)}
                </div>
                {isPastDue(activeAssignment.due_at) ? (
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
                  disabled={uploading || isPastDue(activeAssignment.due_at)}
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
                  onClick={submitAssignment}
                  disabled={uploading || isPastDue(activeAssignment.due_at)}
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

      {/* Teacher submissions dialog (ALIGNED) + search/filter/group + NOT SUBMITTED */}
      <Dialog open={openSubs} onOpenChange={setOpenSubs}>
        <DialogContent className="w-[min(92vw,1100px)] max-w-none">
          <DialogHeader>
            <DialogTitle>
              Submissions{subsAssignment ? ` — ${subsAssignment.title}` : ""}
            </DialogTitle>
          </DialogHeader>

          {subsLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </div>
          ) : (
            <div className="grid gap-4">
              {/* PERFECTLY ALIGNED FILTER BAR (grid) */}
              <div className="rounded-xl border bg-muted/10 p-3">
                <div className="grid grid-cols-12 gap-2 items-center">
                  {/* stats */}
                  <div className="col-span-12 md:col-span-4">
                    <Badge
                      variant="secondary"
                      className="w-full justify-center gap-2"
                    >
                      <Star className="h-3.5 w-3.5" />
                      Total: {stats.total} • Showing: {stats.shown} • Verified:{" "}
                      {stats.verified} • Graded: {stats.graded}
                    </Badge>
                  </div>

                  {/* search */}
                  <div className="col-span-12 md:col-span-4">
                    <div className="relative w-full">
                      <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                      <Input
                        className="pl-8"
                        placeholder="Search name / roll / filename…"
                        value={teacherSearch}
                        onChange={(e) => setTeacherSearch(e.target.value)}
                      />
                    </div>
                  </div>

                  {/* roll filter */}
                  <div className="col-span-6 md:col-span-2">
                    <div className="flex items-center gap-2">
                      <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
                      <select
                        className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                        value={rollFilter}
                        onChange={(e) => setRollFilter(e.target.value)}
                        aria-label="Roll filter"
                      >
                        <option value="ALL">All rolls</option>
                        {rollOptions.map((r) => (
                          <option key={r} value={r}>
                            Roll {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* sort */}
                  <div className="col-span-6 md:col-span-2">
                    <div className="flex items-center gap-2">
                      <ArrowDownUp className="h-4 w-4 text-muted-foreground shrink-0" />
                      <select
                        className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                        value={sortKey}
                        onChange={(e) => setSortKey(e.target.value as SortKey)}
                        aria-label="Sort"
                      >
                        <option value="submitted_desc">Latest</option>
                        <option value="roll_asc">Roll ↑</option>
                        <option value="roll_desc">Roll ↓</option>
                        <option value="name_asc">Name A→Z</option>
                        <option value="marks_desc">Marks high→low</option>
                      </select>
                    </div>
                  </div>

                  {/* group toggle full width on mobile, right on desktop */}
                  <div className="col-span-12 md:col-span-12 flex justify-end">
                    <Button
                      variant={groupByRoll ? "secondary" : "outline"}
                      className="gap-2"
                      onClick={() => setGroupByRoll((v) => !v)}
                      title="Group submissions by roll number"
                    >
                      <Users className="h-4 w-4" />
                      {groupByRoll ? "Grouped" : "Flat"}
                    </Button>
                  </div>
                </div>
              </div>

              {/* Submitted */}
              <div className="rounded-xl border bg-muted/10">
                <div className="px-4 py-3 font-semibold">
                  Submitted ({filteredSubs.length})
                </div>
                <Separator />
                <ScrollArea className="h-[420px]">
                  <div className="p-4 grid gap-4">
                    {filteredSubs.length === 0 ? (
                      <div className="text-sm text-muted-foreground">
                        No matches.
                      </div>
                    ) : groupByRoll ? (
                      groupedByRoll.map((group) => (
                        <div
                          key={group.roll}
                          className="rounded-xl border bg-background/30"
                        >
                          <div className="flex items-center justify-between px-4 py-3">
                            <div className="font-semibold">
                              {group.roll === "NO_ROLL"
                                ? "No roll number"
                                : `Roll ${group.roll}`}
                              <span className="text-muted-foreground font-normal">
                                {" "}
                                • {group.items.length} file(s)
                              </span>
                            </div>
                            <Badge variant="secondary">Grouped</Badge>
                          </div>
                          <Separator />
                          <div className="p-3 grid gap-3">
                            {group.items.map((s) => (
                              <TeacherSubmissionCard
                                key={s.id}
                                s={s}
                                onView={() => viewSubmission(s)}
                                onToggleVerify={() => toggleVerify(s)}
                                onSaveGrade={(marks, feedback) =>
                                  saveGrade(s.id, marks, feedback)
                                }
                              />
                            ))}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="grid gap-3">
                        {filteredSubs.map((s) => (
                          <TeacherSubmissionCard
                            key={s.id}
                            s={s}
                            onView={() => viewSubmission(s)}
                            onToggleVerify={() => toggleVerify(s)}
                            onSaveGrade={(marks, feedback) =>
                              saveGrade(s.id, marks, feedback)
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </ScrollArea>
              </div>

              {/* Not submitted */}
              <div className="rounded-xl border bg-muted/10">
                <div className="px-4 py-3 font-semibold flex items-center gap-2">
                  <UserX className="h-4 w-4" />
                  Not Submitted ({missing.length})
                </div>
                <Separator />
                <ScrollArea className="h-[180px]">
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

function TeacherSubmissionCard(props: {
  s: AssignmentSubmissionRow;
  onView: () => void;
  onToggleVerify: () => void;
  onSaveGrade: (marks: number | null, feedback: string | null) => void;
}) {
  const { s, onView, onToggleVerify, onSaveGrade } = props;

  const [marksText, setMarksText] = React.useState<string>(
    typeof s.marks === "number" ? String(s.marks) : "",
  );
  const [feedbackText, setFeedbackText] = React.useState<string>(
    s.feedback ?? "",
  );
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setMarksText(typeof s.marks === "number" ? String(s.marks) : "");
    setFeedbackText(s.feedback ?? "");
  }, [s.marks, s.feedback]);

  async function save() {
    setSaving(true);
    try {
      const parsed =
        marksText.trim() === ""
          ? null
          : Number.isFinite(Number(marksText))
            ? Number(marksText)
            : NaN;

      if (Number.isNaN(parsed)) {
        toast.error("Marks must be a number (or empty)");
        return;
      }

      await onSaveGrade(parsed, feedbackText);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="w-full rounded-xl border bg-background/40 p-3">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <div className="font-semibold truncate">
              {s.student?.name ?? "Unknown"}
              {s.student?.roll_number ? (
                <span className="text-muted-foreground text-sm">
                  {" "}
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
            <Button variant="secondary" className="gap-2" onClick={onView}>
              <Eye className="h-4 w-4" /> View
            </Button>
            <Button variant="outline" className="gap-2" onClick={onView}>
              <Download className="h-4 w-4" /> Download
            </Button>
            <Button
              className="gap-2"
              variant={s.verified ? "secondary" : "default"}
              onClick={onToggleVerify}
            >
              <CheckCircle2 className="h-4 w-4" />
              {s.verified ? "Verified" : "Verify"}
            </Button>

            {typeof s.marks === "number" ? (
              <Badge className="gap-1">
                <Star className="h-3.5 w-3.5" /> {s.marks}
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-1 space-y-2">
            <Label>Marks (optional)</Label>
            <Input
              value={marksText}
              onChange={(e) => setMarksText(e.target.value)}
              placeholder="e.g. 85"
            />
          </div>

          <div className="md:col-span-2 space-y-2">
            <Label>Feedback (optional)</Label>
            <Textarea
              value={feedbackText}
              onChange={(e) => setFeedbackText(e.target.value)}
              placeholder="Write feedback for student…"
              className="min-h-[82px]"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => {
              setMarksText(typeof s.marks === "number" ? String(s.marks) : "");
              setFeedbackText(s.feedback ?? "");
            }}
          >
            Reset
          </Button>
          <Button disabled={saving} onClick={save} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

function AssignmentList(props: {
  loading: boolean;
  items: AssignmentRow[];
  isTeacher: boolean;
  mySubs: Record<string, AssignmentSubmissionRow>;
  onSubmit: (a: AssignmentRow) => void;
  onDeleteSubmission: (a: AssignmentRow) => void;
  onOpenTeacherSubmissions: (a: AssignmentRow) => void;
}) {
  const {
    loading,
    items,
    isTeacher,
    mySubs,
    onSubmit,
    onDeleteSubmission,
    onOpenTeacherSubmissions,
  } = props;

  if (loading)
    return <div className="text-sm text-muted-foreground">Loading…</div>;

  if (items.length === 0) {
    return (
      <div className="rounded-xl border bg-muted/20 p-6 text-center">
        <div className="text-lg font-semibold">Nothing here</div>
        <div className="text-sm text-muted-foreground">
          No assignments in this section.
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {items.map((a) => {
        const past = isPastDue(a.due_at);
        const sub = mySubs[a.id];

        return (
          <div
            key={a.id}
            className="rounded-xl border bg-background/40 p-4 transition hover:shadow-md"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <div className="truncate text-lg font-semibold">
                    {a.title}
                  </div>
                  {past ? (
                    <Badge variant="destructive">Past Due</Badge>
                  ) : (
                    <Badge variant="secondary">Active</Badge>
                  )}
                  {sub?.verified ? <Badge>Verified</Badge> : null}
                  {typeof sub?.marks === "number" ? (
                    <Badge className="gap-1">
                      <Star className="h-3.5 w-3.5" /> {sub.marks}
                    </Badge>
                  ) : null}
                </div>

                {a.description ? (
                  <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">
                    {a.description}
                  </div>
                ) : null}

                <div className="mt-2 text-sm text-muted-foreground">
                  Due:{" "}
                  <span className="text-foreground">
                    {formatDate(a.due_at)}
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
                  <Button
                    className="gap-2"
                    onClick={() => onOpenTeacherSubmissions(a)}
                  >
                    <Users className="h-4 w-4" /> Submissions
                  </Button>
                ) : (
                  <>
                    <Button
                      className="gap-2"
                      onClick={() => onSubmit(a)}
                      disabled={past}
                    >
                      <FileUp className="h-4 w-4" />
                      {sub ? "Re-submit" : "Submit"}
                    </Button>

                    {sub ? (
                      <Button
                        variant="outline"
                        className="gap-2"
                        onClick={() => onDeleteSubmission(a)}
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
