import Link from "next/link";

import { AppNav } from "@/components/app-nav";
import { SignOutButton } from "@/components/auth/sign-out-button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";

export function AppSidebar({ user }: { user: { name: string; email: string } }) {
  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-5">
        <Link
          href="/dashboard"
          className="font-heading text-base font-semibold tracking-tight"
        >
          ai-seo-marketing
        </Link>
      </SidebarHeader>
      <SidebarContent className="px-2">
        <AppNav />
      </SidebarContent>
      <SidebarFooter className="gap-1 border-t border-sidebar-border p-3">
        <div className="px-2 text-sm">
          <p className="truncate font-medium">{user.name}</p>
          <p className="truncate text-xs text-sidebar-foreground/60">{user.email}</p>
        </div>
        <SignOutButton className="w-full text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground" />
      </SidebarFooter>
    </Sidebar>
  );
}
