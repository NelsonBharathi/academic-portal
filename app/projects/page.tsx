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
  ArrowDownUp,
  CheckCircle2,
  Clock,
  Code,
  Download,
  Eye,
  FileUp,
  Filter,
  Loader2,
  Play,
  Plus,
  Search,
  Trash2,
  Users,
  XCircle,
  Star,
} from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
};

type ProjectRow = {
  id: string;
  title: string;
  description: string | null;
  due_at: string;
  created_by: string;
  created_at: string;
};

type ProjectSubmissionRow = {
  id: string;
  project_id: string;
  student_id: string;

  zip_path: string;
  zip_name: string;

  report_path: string;
  report_name: string;

  // IMPORTANT: your DB must have this column name exactly.
  demo_video_url: string | null;

  submitted_at: string;

  verified: boolean;
  verified_at: string | null;
  verified_by: string | null;

  marks: number | null;
  feedback: string | null;

  student?: { name: string; roll_number: string | null } | null;
};

// ✅ Your actual bucket names (from your screenshot)
const ZIP_BUCKET = "project_zips";
const REPORT_BUCKET = "project_reports";

function formatDate(iso: string) {
  return new Date(iso).toLocaleString();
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

export default function ProjectsPage() {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const [loading, setLoading] = React.useState(true);
  const [userId, setUserId] = React.useState<string | null>(null);
  const [profile, setProfile] = React.useState<Profile | null>(null);
  const isTeacher = profile?.role === "teacher";

  const [projects, setProjects] = React.useState<ProjectRow[]>([]);
  const [mySubs, setMySubs] = React.useState<
    Record<string, ProjectSubmissionRow>
  >({});

  // Teacher create project
  const [openCreate, setOpenCreate] = React.useState(false);
  const [pTitle, setPTitle] = React.useState("");
  const [pDesc, setPDesc] = React.useState("");
  const [pDue, setPDue] = React.useState("");

  // Student submit
  const [openSubmit, setOpenSubmit] = React.useState(false);
  const [activeProject, setActiveProject] = React.useState<ProjectRow | null>(
    null,
  );
  const [zipFile, setZipFile] = React.useState<File | null>(null);
  const [reportFile, setReportFile] = React.useState<File | null>(null);
  const [demoLink, setDemoLink] = React.useState<string>("");
  const [uploading, setUploading] = React.useState(false);

  // Teacher submissions
  const [openSubs, setOpenSubs] = React.useState(false);
  const [subsProject, setSubsProject] = React.useState<ProjectRow | null>(null);
  const [subsLoading, setSubsLoading] = React.useState(false);
  const [submissions, setSubmissions] = React.useState<ProjectSubmissionRow[]>(
    [],
  );
  const [missing, setMissing] = React.useState<
    { id: string; name: string; roll: string | null }[]
  >([]);

  // Teacher filters
  const [teacherSearch, setTeacherSearch] = React.useState("");
  const [rollFilter, setRollFilter] = React.useState<string>("ALL");
  const [groupByRoll, setGroupByRoll] = React.useState<boolean>(true);
  const [sortKey, setSortKey] = React.useState<SortKey>("submitted_desc");

  // ---------------- Auth / Profile ----------------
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

  // ---------------- Load Projects ----------------
  async function loadProjects() {
    const { data, error } = await supabase
      .from("projects")
      .select("id, title, description, due_at, created_by, created_at")
      .order("due_at", { ascending: true });
    if (error) throw error;
    setProjects((data ?? []) as ProjectRow[]);
  }

  async function loadMySubmissions(uid: string) {
    const { data, error } = await supabase
      .from("project_submissions")
      .select(
        "id, project_id, student_id, zip_path, zip_name, report_path, report_name, demo_video_url, submitted_at, verified, verified_at, verified_by, marks, feedback",
      )
      .eq("student_id", uid);

    if (error) throw error;

    const map: Record<string, ProjectSubmissionRow> = {};
    (data ?? []).forEach((s: any) => (map[s.project_id] = s));
    setMySubs(map);
  }

  // ---------------- Storage open helper (bucket-aware) ----------------
  async function openFile(bucket: string, path: string) {
    // signed URL first
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, 300);
      if (error) throw error;
      window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      return;
    } catch {}

    // fallback download
    const { data: file, error: dErr } = await supabase.storage
      .from(bucket)
      .download(path);
    if (dErr) throw dErr;

    const blobUrl = URL.createObjectURL(file);
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  }

  async function viewZip(s: ProjectSubmissionRow) {
    if (!s?.zip_path || s.zip_path === "__temp__") {
      toast.error("ZIP not available yet.");
      return;
    }
    try {
      await openFile(ZIP_BUCKET, s.zip_path);
    } catch {
      toast.error("ZIP missing in Storage.");
    }
  }

  async function viewReport(s: ProjectSubmissionRow) {
    if (!s?.report_path || s.report_path === "__temp__") {
      toast.error("Report not available yet.");
      return;
    }
    try {
      await openFile(REPORT_BUCKET, s.report_path);
    } catch {
      toast.error("Report missing in Storage.");
    }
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

        await loadProjects();
        await loadMySubmissions(uid);
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load projects");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------- Teacher: create project ----------------
  async function createProject() {
    if (!userId) return toast.error("Not logged in");
    if (!pTitle.trim()) return toast.error("Title required");
    if (!pDue) return toast.error("Deadline required");

    try {
      const dueAt = new Date(pDue).toISOString();
      const { error } = await supabase.from("projects").insert({
        title: pTitle.trim(),
        description: pDesc.trim() ? pDesc.trim() : null,
        due_at: dueAt,
        created_by: userId,
      });
      if (error) throw error;

      toast.success("Project created");
      setPTitle("");
      setPDesc("");
      setPDue("");
      setOpenCreate(false);
      await loadProjects();
    } catch (e: any) {
      toast.error(e?.message ?? "Create failed");
    }
  }

  async function deleteProject(p: ProjectRow) {
    if (!isTeacher) return;
    const ok = confirm(
      `Delete project "${p.title}"?\n\nThis will also delete all student submissions for this project.`,
    );
    if (!ok) return;

    try {
      const { error } = await supabase.from("projects").delete().eq("id", p.id);
      if (error) throw error;

      toast.success("Project deleted");
      await loadProjects();
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    }
  }

  // ---------------- Student: submit project ----------------
  function openSubmitDialog(p: ProjectRow) {
    setActiveProject(p);
    setZipFile(null);
    setReportFile(null);
    setDemoLink("");
    setOpenSubmit(true);
  }

  async function submitProject() {
    if (!userId) return toast.error("Not logged in");
    if (!activeProject) return;
    if (isPastDue(activeProject.due_at))
      return toast.error("Deadline passed. Submission closed.");

    if (!zipFile) return toast.error("Choose ZIP file");
    if (!reportFile) return toast.error("Choose PDF report");

    if (!zipFile.name.toLowerCase().endsWith(".zip"))
      return toast.error("Project must be a .zip file");
    if (reportFile.type !== "application/pdf")
      return toast.error("Report must be a PDF");

    const cleanDemo = demoLink.trim();
    if (cleanDemo && !/^https?:\/\//i.test(cleanDemo)) {
      return toast.error("Demo link must start with http:// or https://");
    }

    setUploading(true);

    try {
      // replace flow if already submitted
      const existing = mySubs[activeProject.id];
      if (existing) {
        await supabase.storage
          .from(ZIP_BUCKET)
          .remove([existing.zip_path])
          .catch(() => {});
        await supabase.storage
          .from(REPORT_BUCKET)
          .remove([existing.report_path])
          .catch(() => {});

        await supabase
          .from("project_submissions")
          .delete()
          .eq("id", existing.id);
      }

      // insert temp row first
      const { data: row, error: insErr } = await supabase
        .from("project_submissions")
        .insert({
          project_id: activeProject.id,
          student_id: userId,
          zip_path: "__temp__",
          zip_name: zipFile.name,
          report_path: "__temp__",
          report_name: reportFile.name,
          demo_video_url: cleanDemo ? cleanDemo : null,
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

      const submissionId = row.id as string;

      // same paths; only bucket differs
      const zipPath = `projects/${userId}/${activeProject.id}/${submissionId}/project.zip`;
      const reportPath = `projects/${userId}/${activeProject.id}/${submissionId}/report.pdf`;

      const up1 = await supabase.storage
        .from(ZIP_BUCKET)
        .upload(zipPath, zipFile, {
          upsert: true,
          contentType: "application/zip",
        });
      if (up1.error) {
        await supabase
          .from("project_submissions")
          .delete()
          .eq("id", submissionId);
        throw up1.error;
      }

      const up2 = await supabase.storage
        .from(REPORT_BUCKET)
        .upload(reportPath, reportFile, {
          upsert: true,
          contentType: "application/pdf",
        });
      if (up2.error) {
        await supabase.storage
          .from(ZIP_BUCKET)
          .remove([zipPath])
          .catch(() => {});
        await supabase
          .from("project_submissions")
          .delete()
          .eq("id", submissionId);
        throw up2.error;
      }

      // update row with final paths
      const { error: updErr } = await supabase
        .from("project_submissions")
        .update({
          zip_path: zipPath,
          zip_name: zipFile.name,
          report_path: reportPath,
          report_name: reportFile.name,
          demo_video_url: cleanDemo ? cleanDemo : null,
        })
        .eq("id", submissionId);

      if (updErr) throw updErr;

      toast.success("Project submitted");
      setOpenSubmit(false);
      setActiveProject(null);

      await loadMySubmissions(userId);
    } catch (e: any) {
      toast.error(e?.message ?? "Submit failed");
    } finally {
      setUploading(false);
    }
  }

  async function deleteMySubmission(p: ProjectRow) {
    if (!userId) return toast.error("Not logged in");
    const sub = mySubs[p.id];
    if (!sub) return;

    if (isPastDue(p.due_at))
      return toast.error("Deadline passed. You cannot delete now.");

    const ok = confirm(
      "Delete your project submission? You can re-upload before deadline.",
    );
    if (!ok) return;

    setUploading(true);
    try {
      await supabase.storage
        .from(ZIP_BUCKET)
        .remove([sub.zip_path])
        .catch(() => {});
      await supabase.storage
        .from(REPORT_BUCKET)
        .remove([sub.report_path])
        .catch(() => {});

      const { error: delErr } = await supabase
        .from("project_submissions")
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

  // ---------------- Teacher: submissions + missing list ----------------
  async function openTeacherSubmissions(p: ProjectRow) {
    setSubsProject(p);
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
        .from("project_submissions")
        .select(
          `
          id, project_id, student_id,
          zip_path, zip_name,
          report_path, report_name,
          demo_video_url,
          submitted_at,
          verified, verified_at, verified_by,
          marks, feedback,
          student:profiles!project_submissions_student_id_fkey(name, roll_number)
        `,
        )
        .eq("project_id", p.id)
        .order("submitted_at", { ascending: false });

      if (error) throw error;

      const rows = (data ?? []) as unknown as ProjectSubmissionRow[];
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

  async function toggleVerify(s: ProjectSubmissionRow) {
    if (!isTeacher) return;

    try {
      const newVal = !s.verified;
      const { error } = await supabase
        .from("project_submissions")
        .update({
          verified: newVal,
          verified_at: newVal ? new Date().toISOString() : null,
          verified_by: newVal ? userId : null,
        })
        .eq("id", s.id);

      if (error) throw error;

      setSubmissions((prev) =>
        prev.map((x) =>
          x.id === s.id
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
      toast.error(e?.message ?? "Verify update failed");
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
        .from("project_submissions")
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

  // ---------------- Derived lists ----------------
  const activeProjects = projects.filter((p) => !isPastDue(p.due_at));
  const pastProjects = projects.filter((p) => isPastDue(p.due_at));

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
      const file = `${s.zip_name} ${s.report_name}`.toLowerCase();

      const matchesSearch =
        !q || name.includes(q) || roll.includes(q) || file.includes(q);
      const matchesRoll =
        rollFilter === "ALL" || (s.student?.roll_number ?? "") === rollFilter;

      return matchesSearch && matchesRoll;
    });

    const rollVal = (s: ProjectSubmissionRow) => s.student?.roll_number ?? "";
    const nameVal = (s: ProjectSubmissionRow) =>
      (s.student?.name ?? "").toLowerCase();

    arr = arr.sort((a, b) => {
      if (sortKey === "submitted_desc") {
        return (
          new Date(b.submitted_at).getTime() -
          new Date(a.submitted_at).getTime()
        );
      }
      if (sortKey === "roll_asc")
        return rollVal(a).localeCompare(rollVal(b), undefined, {
          numeric: true,
        });
      if (sortKey === "roll_desc")
        return rollVal(b).localeCompare(rollVal(a), undefined, {
          numeric: true,
        });
      if (sortKey === "name_asc") return nameVal(a).localeCompare(nameVal(b));
      if (sortKey === "marks_desc") return (b.marks ?? -1) - (a.marks ?? -1);
      return 0;
    });

    return arr;
  }, [submissions, teacherSearch, rollFilter, sortKey]);

  const groupedByRoll = React.useMemo(() => {
    const map = new Map<string, ProjectSubmissionRow[]>();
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

  // ---------------- UI ----------------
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
                Projects
              </h1>
              <p className="text-muted-foreground">
                Submit ZIP + PDF report + demo video • Teacher can “Run” using
                online runner
              </p>
            </div>

            {isTeacher ? (
              <Dialog open={openCreate} onOpenChange={setOpenCreate}>
                <DialogTrigger asChild>
                  <Button className="gap-2">
                    <Plus className="h-4 w-4" /> Create Project
                  </Button>
                </DialogTrigger>

                <DialogContent className="max-w-xl">
                  <DialogHeader>
                    <DialogTitle>Create Project</DialogTitle>
                  </DialogHeader>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Title</Label>
                      <Input
                        value={pTitle}
                        onChange={(e) => setPTitle(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Description (optional)</Label>
                      <Textarea
                        value={pDesc}
                        onChange={(e) => setPDesc(e.target.value)}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Deadline</Label>
                      <Input
                        type="datetime-local"
                        value={pDue}
                        onChange={(e) => setPDue(e.target.value)}
                      />
                      <p className="text-xs text-muted-foreground">
                        Students cannot submit after due date.
                      </p>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => setOpenCreate(false)}
                      >
                        Cancel
                      </Button>
                      <Button onClick={createProject}>Create</Button>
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
              <TabsTrigger value="past" className="gap-2">
                <XCircle className="h-4 w-4" /> Past Due
              </TabsTrigger>
              <TabsTrigger value="all" className="gap-2">
                <Users className="h-4 w-4" /> All
              </TabsTrigger>
            </TabsList>

            <TabsContent value="active" className="pt-4">
              <ProjectList
                loading={loading}
                items={activeProjects}
                isTeacher={!!isTeacher}
                mySubs={mySubs}
                onSubmit={(p) => openSubmitDialog(p)}
                onDeleteSubmission={(p) => deleteMySubmission(p)}
                onOpenTeacherSubmissions={(p) => openTeacherSubmissions(p)}
                onDeleteProject={(p) => deleteProject(p)}
              />
            </TabsContent>

            <TabsContent value="past" className="pt-4">
              <ProjectList
                loading={loading}
                items={pastProjects}
                isTeacher={!!isTeacher}
                mySubs={mySubs}
                onSubmit={(p) => openSubmitDialog(p)}
                onDeleteSubmission={(p) => deleteMySubmission(p)}
                onOpenTeacherSubmissions={(p) => openTeacherSubmissions(p)}
                onDeleteProject={(p) => deleteProject(p)}
              />
            </TabsContent>

            <TabsContent value="all" className="pt-4">
              <ProjectList
                loading={loading}
                items={projects}
                isTeacher={!!isTeacher}
                mySubs={mySubs}
                onSubmit={(p) => openSubmitDialog(p)}
                onDeleteSubmission={(p) => deleteMySubmission(p)}
                onOpenTeacherSubmissions={(p) => openTeacherSubmissions(p)}
                onDeleteProject={(p) => deleteProject(p)}
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Student submit dialog */}
      <Dialog open={openSubmit} onOpenChange={setOpenSubmit}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Submit Project</DialogTitle>
          </DialogHeader>

          {!activeProject ? (
            <div className="text-sm text-muted-foreground">
              No project selected.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/20 p-3">
                <div className="font-semibold">{activeProject.title}</div>
                <div className="text-sm text-muted-foreground">
                  Due: {formatDate(activeProject.due_at)}
                </div>
                {isPastDue(activeProject.due_at) ? (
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
                <Label>Project ZIP</Label>
                <Input
                  type="file"
                  accept=".zip,application/zip"
                  onChange={(e) => setZipFile(e.target.files?.[0] ?? null)}
                  disabled={uploading || isPastDue(activeProject.due_at)}
                />
              </div>

              <div className="space-y-2">
                <Label>Report PDF</Label>
                <Input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setReportFile(e.target.files?.[0] ?? null)}
                  disabled={uploading || isPastDue(activeProject.due_at)}
                />
              </div>

              <div className="space-y-2">
                <Label>Demo video link (optional)</Label>
                <Input
                  value={demoLink}
                  onChange={(e) => setDemoLink(e.target.value)}
                  placeholder="https://youtube.com/... or https://drive.google.com/..."
                  disabled={uploading || isPastDue(activeProject.due_at)}
                />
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
                  onClick={submitProject}
                  disabled={uploading || isPastDue(activeProject.due_at)}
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

      {/* ✅ PREMIUM: Teacher submissions dialog with sticky header + FULL SCROLL */}
      <Dialog open={openSubs} onOpenChange={setOpenSubs}>
        <DialogContent className="w-[min(96vw,1200px)] max-w-none max-h-[90vh] p-0 overflow-hidden">
          {/* Sticky header */}
          <div className="sticky top-0 z-10 border-b bg-background/95 backdrop-blur px-6 py-4">
            <DialogHeader>
              <DialogTitle>
                Submissions{subsProject ? ` — ${subsProject.title}` : ""}
              </DialogTitle>
            </DialogHeader>
          </div>

          {/* Scrollable body */}
          <div className="max-h-[calc(90vh-76px)] overflow-y-auto px-6 py-4">
            {subsLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading…
              </div>
            ) : (
              <div className="grid gap-4">
                {/* Toolbar */}
                <div className="rounded-xl border bg-muted/10 p-3">
                  <div className="grid gap-3 lg:grid-cols-[1fr,auto] lg:items-center">
                    <Badge variant="secondary" className="w-fit gap-2">
                      <Star className="h-3.5 w-3.5" />
                      Total: {stats.total} • Showing: {stats.shown} • Verified:{" "}
                      {stats.verified} • Graded: {stats.graded}
                    </Badge>

                    <div className="grid gap-2 md:grid-cols-[1fr,auto,auto,auto] md:items-center">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input
                          className="pl-8"
                          placeholder="Search name / roll / filename…"
                          value={teacherSearch}
                          onChange={(e) => setTeacherSearch(e.target.value)}
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <Filter className="h-4 w-4 text-muted-foreground" />
                        <select
                          className="h-9 w-full rounded-md border bg-background px-3 text-sm md:w-44"
                          value={rollFilter}
                          onChange={(e) => setRollFilter(e.target.value)}
                          aria-label="Filter by roll number"
                        >
                          <option value="ALL">All rolls</option>
                          {rollOptions.map((r) => (
                            <option key={r} value={r}>
                              Roll {r}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        <ArrowDownUp className="h-4 w-4 text-muted-foreground" />
                        <select
                          className="h-9 w-full rounded-md border bg-background px-3 text-sm md:w-48"
                          value={sortKey}
                          onChange={(e) =>
                            setSortKey(e.target.value as SortKey)
                          }
                          aria-label="Sort submissions"
                        >
                          <option value="submitted_desc">Latest</option>
                          <option value="roll_asc">Roll ↑</option>
                          <option value="roll_desc">Roll ↓</option>
                          <option value="name_asc">Name A–Z</option>
                          <option value="marks_desc">Marks high→low</option>
                        </select>
                      </div>

                      <Button
                        variant={groupByRoll ? "secondary" : "outline"}
                        className="gap-2 justify-center"
                        onClick={() => setGroupByRoll((v) => !v)}
                        title="Group submissions by roll number"
                      >
                        <Users className="h-4 w-4" />
                        {groupByRoll ? "Grouped" : "Flat"}
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <Play className="h-4 w-4" />
                    Run Projects: click Run to open StackBlitz/CodeSandbox,
                    upload ZIP there, run, then come back to grade.
                  </div>

                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      className="gap-2"
                      onClick={() =>
                        window.open(
                          "https://stackblitz.com/",
                          "_blank",
                          "noopener,noreferrer",
                        )
                      }
                    >
                      <Play className="h-4 w-4" /> Open StackBlitz
                    </Button>
                    <Button
                      variant="outline"
                      className="gap-2"
                      onClick={() =>
                        window.open(
                          "https://codesandbox.io/",
                          "_blank",
                          "noopener,noreferrer",
                        )
                      }
                    >
                      <Code className="h-4 w-4" /> CodeSandbox
                    </Button>
                  </div>
                </div>

                {/* Submitted */}
                <div className="rounded-xl border bg-muted/10">
                  <div className="px-4 py-3 font-semibold">
                    Submitted ({filteredSubs.length})
                  </div>
                  <Separator />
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
                              <TeacherProjectSubmissionCard
                                key={s.id}
                                s={s}
                                onViewZip={() => void viewZip(s)}
                                onViewReport={() => void viewReport(s)}
                                onToggleVerify={() => void toggleVerify(s)}
                                onSaveGrade={(marks, feedback) =>
                                  void saveGrade(s.id, marks, feedback)
                                }
                              />
                            ))}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="grid gap-3">
                        {filteredSubs.map((s) => (
                          <TeacherProjectSubmissionCard
                            key={s.id}
                            s={s}
                            onViewZip={() => void viewZip(s)}
                            onViewReport={() => void viewReport(s)}
                            onToggleVerify={() => void toggleVerify(s)}
                            onSaveGrade={(marks, feedback) =>
                              void saveGrade(s.id, marks, feedback)
                            }
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Not submitted */}
                <div className="rounded-xl border bg-muted/10">
                  <div className="px-4 py-3 font-semibold">
                    Not Submitted ({missing.length})
                  </div>
                  <Separator />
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
                            className="flex items-center justify-between rounded-lg border bg-background/40 p-3"
                          >
                            <div className="font-medium truncate">
                              {m.name}
                              {m.roll ? (
                                <span className="text-muted-foreground">
                                  {" "}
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
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TeacherProjectSubmissionCard(props: {
  s: ProjectSubmissionRow;
  onViewZip: () => void;
  onViewReport: () => void;
  onToggleVerify: () => void;
  onSaveGrade: (marks: number | null, feedback: string | null) => void;
}) {
  const { s, onViewZip, onViewReport, onToggleVerify, onSaveGrade } = props;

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
      <div className="grid gap-3">
        <div className="grid gap-3 lg:grid-cols-[1fr,auto] lg:items-start">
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
              ZIP: {s.zip_name} • Report: {s.report_name} •{" "}
              {formatDate(s.submitted_at)}
            </div>
            {s.demo_video_url ? (
              <div className="text-sm mt-1">
                Demo:{" "}
                <a
                  href={s.demo_video_url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline text-muted-foreground hover:text-foreground"
                >
                  open link
                </a>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-start gap-2 lg:justify-end">
            <Button variant="secondary" className="gap-2" onClick={onViewZip}>
              <Eye className="h-4 w-4" /> ZIP
            </Button>
            <Button variant="outline" className="gap-2" onClick={onViewReport}>
              <Download className="h-4 w-4" /> Report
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

            <Button
              variant="secondary"
              className="gap-2"
              onClick={() =>
                window.open(
                  "https://stackblitz.com/",
                  "_blank",
                  "noopener,noreferrer",
                )
              }
              title="Open online runner, upload ZIP there, run, then come back"
            >
              <Play className="h-4 w-4" /> Run
            </Button>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-1 space-y-2">
            <Label>Marks (optional)</Label>
            <Input
              value={marksText}
              onChange={(e) => setMarksText(e.target.value)}
              placeholder="e.g. 10"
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

function ProjectList(props: {
  loading: boolean;
  items: ProjectRow[];
  isTeacher: boolean;
  mySubs: Record<string, ProjectSubmissionRow>;
  onSubmit: (p: ProjectRow) => void;
  onDeleteSubmission: (p: ProjectRow) => void;
  onOpenTeacherSubmissions: (p: ProjectRow) => void;
  onDeleteProject: (p: ProjectRow) => void;
}) {
  const {
    loading,
    items,
    isTeacher,
    mySubs,
    onSubmit,
    onDeleteSubmission,
    onOpenTeacherSubmissions,
    onDeleteProject,
  } = props;

  if (loading)
    return <div className="text-sm text-muted-foreground">Loading…</div>;

  if (items.length === 0) {
    return (
      <div className="rounded-xl border bg-muted/20 p-6 text-center">
        <div className="text-lg font-semibold">Nothing here</div>
        <div className="text-sm text-muted-foreground">
          No projects in this section.
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {items.map((p) => {
        const past = isPastDue(p.due_at);
        const sub = mySubs[p.id];

        return (
          <div
            key={p.id}
            className="rounded-xl border bg-background/40 p-4 transition hover:shadow-md"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <div className="truncate text-lg font-semibold">
                    {p.title}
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

                {p.description ? (
                  <div className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap">
                    {p.description}
                  </div>
                ) : null}

                <div className="mt-2 text-sm text-muted-foreground">
                  Due:{" "}
                  <span className="text-foreground">
                    {formatDate(p.due_at)}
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
                      onClick={() => onOpenTeacherSubmissions(p)}
                    >
                      <Users className="h-4 w-4" /> Submissions
                    </Button>
                    <Button
                      variant="destructive"
                      className="gap-2"
                      onClick={() => onDeleteProject(p)}
                    >
                      <Trash2 className="h-4 w-4" /> Delete
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      className="gap-2"
                      onClick={() => onSubmit(p)}
                      disabled={past}
                    >
                      <FileUp className="h-4 w-4" />
                      {sub ? "Re-submit" : "Submit"}
                    </Button>

                    {sub ? (
                      <Button
                        variant="outline"
                        className="gap-2"
                        onClick={() => onDeleteSubmission(p)}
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
