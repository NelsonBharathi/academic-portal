"use client";

import { Topbar } from "@/components/topbar";
import { motion } from "framer-motion";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import {
  BookOpen,
  ClipboardList,
  FileCheck2,
  FolderKanban,
  PlusCircle,
} from "lucide-react";

const items = [
  {
    title: "Notes",
    href: "/notes",
    icon: BookOpen,
    desc: "Upload, search, filter and manage notes.",
  },
  {
    title: "Homework",
    href: "/homework",
    icon: ClipboardList,
    desc: "Deadlines, submissions, verification.",
  },
  {
    title: "Assignments",
    href: "/assignments",
    icon: FileCheck2,
    desc: "Marks, feedback, and verified status.",
  },
  {
    title: "Projects",
    href: "/projects",
    icon: FolderKanban,
    desc: "Zip + report + demo video and grading.",
  },
  {
    title: "Modules",
    href: "/modules",
    icon: PlusCircle,
    desc: "Teacher can create future custom icons.",
  },
];

export default function DashboardPage() {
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
          <h1 className="text-3xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">
            Your academic workspace with premium tools.
          </p>
        </motion.div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it, idx) => {
            const Icon = it.icon;
            return (
              <motion.div
                key={it.title}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: idx * 0.05 }}
              >
                <Link href={it.href}>
                  <Card className="group relative overflow-hidden border bg-card/60 backdrop-blur transition hover:shadow-lg">
                    <div className="absolute -right-24 -top-24 h-56 w-56 rounded-full bg-gradient-to-br from-violet-500/20 to-cyan-500/20 blur-2xl transition group-hover:scale-110" />
                    <CardContent className="relative p-5">
                      <div className="mb-3 flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border bg-background/60">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="text-lg font-semibold">
                            {it.title}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {it.desc}
                          </div>
                        </div>
                      </div>
                      <div className="text-sm font-medium underline underline-offset-4 opacity-70 group-hover:opacity-100">
                        Open
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
