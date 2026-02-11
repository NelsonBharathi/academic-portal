"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { ModeToggle } from "@/components/mode-toggle";
import { LogOut, Settings, User } from "lucide-react";

type Profile = {
  id: string;
  role: "student" | "teacher";
  name: string;
  roll_number: string | null;
};

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const a = parts[0]?.[0] ?? "U";
  const b = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (a + b).toUpperCase();
}

export function Topbar() {
  const pathname = usePathname();
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);

  const [loading, setLoading] = React.useState(true);
  const [profile, setProfile] = React.useState<Profile | null>(null);

  const nav = [
    { href: "/notes", label: "Notes" },
    { href: "/homework", label: "Homework" },
    { href: "/assignments", label: "Assignments" },
    { href: "/projects", label: "Projects" },
    { href: "/modules", label: "Add Module" },
  ];

  React.useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const uid = data.session?.user?.id;
        if (!uid) {
          setProfile(null);
          return;
        }
        const { data: p, error } = await supabase
          .from("profiles")
          .select("id, role, name, roll_number")
          .eq("id", uid)
          .single();
        if (error) throw error;
        setProfile(p as Profile);
      } catch (e: any) {
        // don’t block UI for profile load issues
        console.warn(e?.message ?? e);
      } finally {
        setLoading(false);
      }
    })();
  }, [supabase]);

  async function logout() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.href = "/login";
    } catch (e: any) {
      toast.error(e?.message ?? "Logout failed");
    }
  }

  return (
    <div className="sticky top-0 z-50 border-b bg-background/70 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        {/* Left: Logo */}
        <div className="flex items-center gap-3">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500" />
            <div className="leading-tight">
              <div className="font-semibold tracking-tight">
                Academic Portal
              </div>
              <div className="text-xs text-muted-foreground">
                {profile?.role === "teacher"
                  ? "Teacher"
                  : profile?.role === "student"
                    ? "Student"
                    : "—"}
              </div>
            </div>
          </Link>
        </div>

        {/* Center: Nav */}
        <div className="hidden items-center gap-2 md:flex">
          {nav.map((n) => {
            const active = pathname?.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href}>
                <Button
                  variant={active ? "secondary" : "ghost"}
                  className="h-9"
                >
                  {n.label}
                </Button>
              </Link>
            );
          })}
        </div>

        {/* Right: Theme + Profile */}
        <div className="flex items-center gap-2">
          <ModeToggle />

          <Separator orientation="vertical" className="h-7" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" className="h-10 px-2">
                <Avatar className="h-9 w-9">
                  <AvatarFallback>
                    {profile?.name ? initials(profile.name) : "U"}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel className="space-y-1">
                <div className="font-semibold">
                  {profile?.name ?? (loading ? "Loading..." : "User")}
                </div>
                <div className="text-xs text-muted-foreground">
                  {profile?.role === "student" && profile?.roll_number
                    ? `Roll: ${profile.roll_number}`
                    : profile?.role === "teacher"
                      ? "Teacher account"
                      : ""}
                </div>
                {profile?.role ? (
                  <Badge variant="secondary" className="mt-2 w-fit">
                    {profile.role}
                  </Badge>
                ) : null}
              </DropdownMenuLabel>

              <DropdownMenuSeparator />

              <DropdownMenuItem asChild>
                <Link href="/profile" className="flex items-center gap-2">
                  <User className="h-4 w-4" /> Profile
                </Link>
              </DropdownMenuItem>

              <DropdownMenuItem asChild>
                <Link
                  href="/profile?tab=settings"
                  className="flex items-center gap-2"
                >
                  <Settings className="h-4 w-4" /> Settings
                </Link>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                className="text-red-500 focus:text-red-500"
                onClick={logout}
              >
                <LogOut className="mr-2 h-4 w-4" /> Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Mobile nav */}
      <div className="mx-auto max-w-6xl px-4 pb-3 md:hidden">
        <div className="flex flex-wrap gap-2">
          {nav.map((n) => {
            const active = pathname?.startsWith(n.href);
            return (
              <Link key={n.href} href={n.href}>
                <Button
                  size="sm"
                  variant={active ? "secondary" : "outline"}
                  className="h-8"
                >
                  {n.label}
                </Button>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
