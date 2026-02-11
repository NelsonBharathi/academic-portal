"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import * as React from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { toast } from "sonner";

export default function SignupPage() {
  const supabase = React.useMemo(() => createSupabaseBrowserClient(), []);
  const [name, setName] = React.useState("");
  const [roll, setRoll] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    try {
      // 1) Create auth user
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            name,
            roll_number: roll,
            role: "student",
          },
        },
      });

      if (error) {
        toast.error(error.message);
        return;
      }

      // 2) Store email in profiles table too (for email reminders)
      // Works with or without your trigger.
      // - If trigger already created profile: upsert will update it.
      // - If trigger didn't create: upsert will create it.
      const userId = data.user?.id;
      if (userId) {
        const { error: profErr } = await supabase.from("profiles").upsert(
          {
            id: userId,
            name,
            roll_number: roll,
            role: "student",
            email, // ✅ 5.2.3 added
          },
          { onConflict: "id" },
        );

        // If RLS blocks upsert for some reason, we still allow signup to continue
        // but we tell you exactly what happened.
        if (profErr) {
          toast.warning(
            "Account created, but profile email couldn't be saved. Check profiles RLS/policies.",
          );
          console.error(profErr);
        }
      }

      toast.success("Account created. Please verify email if required.");

      // Important:
      // If email confirmation is ON in Supabase Auth,
      // user will not have a session until they confirm.
      // So we just redirect to login for safety.
      window.location.href = "/login";
    } catch (err: any) {
      toast.error(err?.message ?? "Signup failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-cyan-500/15 via-violet-500/10 to-transparent" />
      <div className="absolute -left-24 -bottom-24 h-80 w-80 rounded-full bg-cyan-500/20 blur-3xl" />
      <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-violet-500/20 blur-3xl" />

      <div className="mx-auto flex min-h-screen max-w-6xl items-center justify-center px-4">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="w-full max-w-md"
        >
          <Card className="border bg-background/60 backdrop-blur">
            <CardHeader>
              <CardTitle className="text-2xl">Student Sign Up</CardTitle>
              <CardDescription>
                Create your account with name and roll number.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Roll Number</Label>
                  <Input
                    value={roll}
                    onChange={(e) => setRoll(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Password</Label>
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                <Button className="w-full" type="submit" disabled={loading}>
                  {loading ? "Creating..." : "Create account"}
                </Button>

                <div className="text-center text-sm text-muted-foreground">
                  Already have an account?{" "}
                  <Link href="/login" className="underline underline-offset-4">
                    Login
                  </Link>
                </div>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
