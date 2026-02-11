"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { Topbar } from "@/components/topbar";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";
import { motion } from "framer-motion";

import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

import {
  BookOpen,
  FileText,
  GraduationCap,
  LogOut,
  NotebookText,
  Save,
  ShieldCheck,
  Trophy,
} from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
};

type StatCard = {
  title: string;
  value: string;
  icon: React.ReactNode;
  hint?: string;
};

function fmtNum(n: number) {
  return new Intl.NumberFormat().format(n);
}

export default function ProfilePage() {
  const params = useSearchParams();
  const initialTab = params.get("tab") === "settings" ? "settings" : "overview";

  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const [loading, setLoading] = React.useState(true);
  const [profile, setProfile] = React.useState<Profile | null>(null);

  // editable fields
  const [name, setName] = React.useState("");
  const [roll, setRoll] = React.useState("");

  // password change
  const [newPw, setNewPw] = React.useState("");
  const [pwSaving, setPwSaving] = React.useState(false);

  // stats
  const [cards, setCards] = React.useState<StatCard[]>([]);
  const [activity, setActivity] = React.useState<
    { label: string; when: string; meta?: string }[]
  >([]);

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

  // ------------------------------------------
  // Bullet-proof helpers (handles column differences)
  // ------------------------------------------
  async function safeCountByPossibleCols(
    table: string,
    possibleCols: string[],
    uid: string,
  ) {
    for (const col of possibleCols) {
      const { count, error } = await supabase
        .from(table)
        .select("id", { count: "exact", head: true })
        .eq(col, uid);

      if (!error) return count ?? 0;

      // if the column doesn't exist, try next column
      if (
        typeof error.message === "string" &&
        error.message.toLowerCase().includes("column") &&
        error.message.toLowerCase().includes("does not exist")
      ) {
        continue;
      }

      console.warn(`Count failed for ${table}.${col}`, error.message);
      return 0;
    }
    return 0;
  }

  async function safeCountBySingleCol(table: string, col: string, val: any) {
    const { count, error } = await supabase
      .from(table)
      .select("id", { count: "exact", head: true })
      .eq(col, val);

    if (error) {
      console.warn(`Count failed for ${table}.${col}`, error.message);
      return 0;
    }
    return count ?? 0;
  }

  async function safeRecentByPossibleCols(
    table: string,
    selectCols: string,
    orderCol: string,
    possibleCols: string[],
    uid: string,
    limit = 5,
  ) {
    for (const col of possibleCols) {
      const { data, error } = await supabase
        .from(table)
        .select(selectCols)
        .eq(col, uid)
        .order(orderCol, { ascending: false })
        .limit(limit);

      if (!error) return data ?? [];

      if (
        typeof error.message === "string" &&
        error.message.toLowerCase().includes("column") &&
        error.message.toLowerCase().includes("does not exist")
      ) {
        continue;
      }

      console.warn(`Recent failed for ${table}.${col}`, error.message);
      return [];
    }
    return [];
  }

  // ------------------------------------------
  // Main loader (uses YOUR table names)
  // ------------------------------------------
  async function loadEverything(uid: string) {
    const p = await loadProfile(uid);
    setProfile(p);
    setName(p.name ?? "");
    setRoll(p.roll_number ?? "");

    // NOTES:
    // You have BOTH `notes` and `note_files`.
    // We'll count "notes uploaded" as (notes rows + note_files rows) by uploader/creator.
    const notesRows = await safeCountByPossibleCols(
      "notes",
      ["uploaded_by", "created_by", "user_id", "owner_id"],
      uid,
    );
    const noteFilesRows = await safeCountByPossibleCols(
      "note_files",
      ["uploaded_by", "created_by", "user_id", "owner_id"],
      uid,
    );
    const notesUploadedTotal = notesRows + noteFilesRows;

    if (p.role === "teacher") {
      // ✅ YOUR TABLE is `homeworks`
      const homeworksCreated = await safeCountByPossibleCols(
        "homeworks",
        ["created_by", "teacher_id", "uploaded_by", "owner_id"],
        uid,
      );

      const assignmentsCreated = await safeCountByPossibleCols(
        "assignments",
        ["created_by", "teacher_id", "uploaded_by", "owner_id"],
        uid,
      );

      const projectsCreated = await safeCountByPossibleCols(
        "projects",
        ["created_by", "teacher_id", "uploaded_by", "owner_id"],
        uid,
      );

      setCards([
        {
          title: "Notes uploaded",
          value: fmtNum(notesUploadedTotal),
          icon: <NotebookText className="h-5 w-5" />,
          hint: "notes + note_files",
        },
        {
          title: "Homeworks created",
          value: fmtNum(homeworksCreated),
          icon: <FileText className="h-5 w-5" />,
          hint: "From homeworks table",
        },
        {
          title: "Assignments created",
          value: fmtNum(assignmentsCreated),
          icon: <BookOpen className="h-5 w-5" />,
        },
        {
          title: "Projects created",
          value: fmtNum(projectsCreated),
          icon: <GraduationCap className="h-5 w-5" />,
        },
      ]);

      // recent teacher activity
      const recentProjects = await safeRecentByPossibleCols(
        "projects",
        "title, created_at, due_at",
        "created_at",
        ["created_by", "teacher_id", "uploaded_by", "owner_id"],
        uid,
        5,
      );

      const recentHomeworks = await safeRecentByPossibleCols(
        "homeworks",
        "title, created_at, due_at",
        "created_at",
        ["created_by", "teacher_id", "uploaded_by", "owner_id"],
        uid,
        5,
      );

      const recentAssignments = await safeRecentByPossibleCols(
        "assignments",
        "title, created_at, due_at",
        "created_at",
        ["created_by", "teacher_id", "uploaded_by", "owner_id"],
        uid,
        5,
      );

      const merged: { label: string; when: string; meta?: string }[] = [];

      for (const r of recentProjects as any[]) {
        merged.push({
          label: `Created project: ${r.title ?? "Untitled"}`,
          when: r.created_at ?? "",
          meta: r.due_at
            ? `Due: ${new Date(r.due_at).toLocaleString()}`
            : undefined,
        });
      }
      for (const r of recentAssignments as any[]) {
        merged.push({
          label: `Created assignment: ${r.title ?? "Untitled"}`,
          when: r.created_at ?? "",
          meta: r.due_at
            ? `Due: ${new Date(r.due_at).toLocaleString()}`
            : undefined,
        });
      }
      for (const r of recentHomeworks as any[]) {
        merged.push({
          label: `Created homework: ${r.title ?? "Untitled"}`,
          when: r.created_at ?? "",
          meta: r.due_at
            ? `Due: ${new Date(r.due_at).toLocaleString()}`
            : undefined,
        });
      }

      merged.sort(
        (a, b) => new Date(b.when).getTime() - new Date(a.when).getTime(),
      );
      setActivity(merged.slice(0, 10));
    } else {
      // student view
      const homeworkSubmitted = await safeCountBySingleCol(
        "homework_submissions",
        "student_id",
        uid,
      );

      const assignmentSubmitted = await safeCountBySingleCol(
        "assignment_submissions",
        "student_id",
        uid,
      );

      const projectsSubmitted = await safeCountBySingleCol(
        "project_submissions",
        "student_id",
        uid,
      );

      // marks summary (projects)
      const { data: projMarks, error: mErr } = await supabase
        .from("project_submissions")
        .select("marks, submitted_at, zip_name, report_name")
        .eq("student_id", uid);

      if (mErr) console.warn("Marks load failed:", mErr.message);

      const marks = (projMarks ?? [])
        .map((x: any) => (typeof x.marks === "number" ? x.marks : null))
        .filter((x: any) => typeof x === "number") as number[];

      const avg = marks.length
        ? marks.reduce((a, b) => a + b, 0) / marks.length
        : 0;
      const best = marks.length ? Math.max(...marks) : 0;

      setCards([
        {
          title: "Notes uploaded",
          value: fmtNum(notesUploadedTotal),
          icon: <NotebookText className="h-5 w-5" />,
          hint: "notes + note_files",
        },
        {
          title: "Homework submitted",
          value: fmtNum(homeworkSubmitted),
          icon: <FileText className="h-5 w-5" />,
        },
        {
          title: "Assignments submitted",
          value: fmtNum(assignmentSubmitted),
          icon: <BookOpen className="h-5 w-5" />,
        },
        {
          title: "Projects submitted",
          value: fmtNum(projectsSubmitted),
          icon: <GraduationCap className="h-5 w-5" />,
          hint: `Avg marks: ${marks.length ? avg.toFixed(1) : "—"} • Best: ${
            marks.length ? best : "—"
          }`,
        },
      ]);

      const recentProj = (projMarks ?? [])
        .slice()
        .sort(
          (a: any, b: any) =>
            new Date(b.submitted_at).getTime() -
            new Date(a.submitted_at).getTime(),
        )
        .slice(0, 10);

      const merged: { label: string; when: string; meta?: string }[] = [];
      for (const r of recentProj as any[]) {
        merged.push({
          label: `Submitted project • ZIP: ${r.zip_name ?? "-"} • Report: ${
            r.report_name ?? "-"
          }`,
          when: r.submitted_at ?? "",
          meta:
            typeof r.marks === "number"
              ? `Marks: ${r.marks}`
              : "Marks: pending",
        });
      }

      setActivity(merged);
    }
  }

  async function logout() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.href = "/login";
    } catch (e: any) {
      toast.error(e?.message ?? "Logout failed");
    }
  }

  async function saveProfile() {
    if (!profile) return;

    const cleanName = name.trim();
    if (!cleanName) return toast.error("Name is required");

    try {
      const payload: any = { name: cleanName };
      if (profile.role === "student") {
        payload.roll_number = roll.trim() ? roll.trim() : null;
      }

      const { error } = await supabase
        .from("profiles")
        .update(payload)
        .eq("id", profile.id);
      if (error) throw error;

      toast.success("Profile updated");
      await loadEverything(profile.id);
    } catch (e: any) {
      toast.error(e?.message ?? "Save failed");
    }
  }

  async function changePassword() {
    const pw = newPw.trim();
    if (pw.length < 6)
      return toast.error("Password must be at least 6 characters");

    setPwSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      toast.success("Password updated");
      setNewPw("");
    } catch (e: any) {
      toast.error(e?.message ?? "Password update failed");
    } finally {
      setPwSaving(false);
    }
  }

  React.useEffect(() => {
    (async () => {
      try {
        const session = await requireSession();
        if (!session) return;
        await loadEverything(session.user.id);
      } catch (e: any) {
        toast.error(e?.message ?? "Failed to load profile");
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
              <h1 className="text-3xl font-semibold tracking-tight">Profile</h1>
              <p className="text-muted-foreground">
                {profile?.role === "teacher"
                  ? "Teacher dashboard • manage created content"
                  : "Student dashboard • track submissions and marks"}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {profile?.role ? (
                <Card className="px-3 py-2 bg-muted/20">
                  <div className="text-sm font-medium">{profile.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {profile.role === "student"
                      ? `Roll: ${profile.roll_number ?? "—"}`
                      : "Teacher account"}
                  </div>
                </Card>
              ) : null}

              <Button variant="destructive" className="gap-2" onClick={logout}>
                <LogOut className="h-4 w-4" /> Logout
              </Button>
            </div>
          </div>
        </motion.div>

        <Card className="border bg-card/60 backdrop-blur">
          <CardContent className="p-4">
            <Tabs defaultValue={initialTab} className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
                <TabsTrigger value="settings">Settings</TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="pt-5">
                {loading ? (
                  <div className="text-sm text-muted-foreground">Loading…</div>
                ) : (
                  <div className="grid gap-4">
                    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                      {cards.map((c) => (
                        <Card key={c.title} className="bg-muted/10">
                          <CardContent className="p-4">
                            <div className="flex items-center justify-between">
                              <div className="text-sm text-muted-foreground">
                                {c.title}
                              </div>
                              {c.icon}
                            </div>
                            <div className="mt-2 text-3xl font-semibold">
                              {c.value}
                            </div>
                            {c.hint ? (
                              <div className="mt-1 text-xs text-muted-foreground">
                                {c.hint}
                              </div>
                            ) : null}
                          </CardContent>
                        </Card>
                      ))}
                    </div>

                    <Card className="bg-muted/10">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-2 font-semibold">
                          <ShieldCheck className="h-4 w-4" />
                          Quick actions
                        </div>
                        <Separator className="my-3" />
                        <div className="flex flex-wrap gap-2">
                          <Button asChild variant="secondary">
                            <a href={isTeacher ? "/modules" : "/notes"}>
                              Go to {isTeacher ? "Add Module" : "Notes"}
                            </a>
                          </Button>
                          <Button asChild variant="outline">
                            <a href="/projects">Open Projects</a>
                          </Button>
                          <Button asChild variant="outline">
                            <a href="/assignments">Open Assignments</a>
                          </Button>
                          <Button asChild variant="outline">
                            <a href="/homework">Open Homework</a>
                          </Button>
                        </div>
                      </CardContent>
                    </Card>

                    {!isTeacher ? (
                      <Card className="bg-muted/10">
                        <CardContent className="p-4">
                          <div className="flex items-center gap-2 font-semibold">
                            <Trophy className="h-4 w-4" />
                            Marks insights
                          </div>
                          <div className="mt-2 text-sm text-muted-foreground">
                            Marks are shown on each submission and summarized in
                            Projects.
                          </div>
                        </CardContent>
                      </Card>
                    ) : null}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="activity" className="pt-5">
                <Card className="bg-muted/10">
                  <CardContent className="p-4">
                    <div className="flex items-center gap-2 font-semibold">
                      <BookOpen className="h-4 w-4" />
                      Recent activity
                    </div>
                    <Separator className="my-3" />

                    {activity.length === 0 ? (
                      <div className="text-sm text-muted-foreground">
                        No recent activity found.
                      </div>
                    ) : (
                      <div className="grid gap-2">
                        {activity.map((a, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border bg-background/40 p-3"
                          >
                            <div className="font-medium">{a.label}</div>
                            <div className="text-xs text-muted-foreground">
                              {a.when ? new Date(a.when).toLocaleString() : ""}
                              {a.meta ? ` • ${a.meta}` : ""}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="settings" className="pt-5">
                <div className="grid gap-4 lg:grid-cols-2">
                  <Card className="bg-muted/10">
                    <CardContent className="p-4 space-y-4">
                      <div className="font-semibold">Personal details</div>

                      <div className="space-y-2">
                        <Label>Name</Label>
                        <Input
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </div>

                      {profile?.role === "student" ? (
                        <div className="space-y-2">
                          <Label>Roll number</Label>
                          <Input
                            value={roll}
                            onChange={(e) => setRoll(e.target.value)}
                          />
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground">
                          Teacher roll number is not required.
                        </div>
                      )}

                      <Button className="gap-2" onClick={saveProfile}>
                        <Save className="h-4 w-4" /> Save profile
                      </Button>
                    </CardContent>
                  </Card>

                  <Card className="bg-muted/10">
                    <CardContent className="p-4 space-y-4">
                      <div className="font-semibold">Security</div>

                      <div className="space-y-2">
                        <Label>Change password</Label>
                        <Input
                          type="password"
                          value={newPw}
                          onChange={(e) => setNewPw(e.target.value)}
                          placeholder="New password (min 6 chars)"
                        />
                        <div className="text-xs text-muted-foreground">
                          New password becomes active immediately.
                        </div>
                      </div>

                      <Button
                        variant="secondary"
                        className="gap-2"
                        onClick={changePassword}
                        disabled={pwSaving}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {pwSaving ? "Updating..." : "Update password"}
                      </Button>
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
