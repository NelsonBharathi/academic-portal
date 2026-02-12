import { Suspense } from "react";
import ProfileClient from "./profile-client";

export const dynamic = "force-dynamic";

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen">
          <div className="mx-auto max-w-6xl px-4 py-8">
            <div className="rounded-xl border bg-card/60 backdrop-blur p-6 text-sm text-muted-foreground">
              Loading profile…
            </div>
          </div>
        </div>
      }
    >
      <ProfileClient />
    </Suspense>
  );
}
