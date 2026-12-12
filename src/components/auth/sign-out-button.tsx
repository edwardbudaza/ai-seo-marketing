"use client";

import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();

  return (
    <Button
      variant="ghost"
      className={cn("justify-start", className)}
      onClick={() =>
        authClient.signOut({
          fetchOptions: { onSuccess: () => router.replace("/sign-in") },
        })
      }
    >
      Sign out
    </Button>
  );
}
