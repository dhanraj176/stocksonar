import { AppShell } from "@/components/ui/app-shell";

// Joining a club is part of clubs, so the nav highlights Clubs.
export default function Layout({ children }: LayoutProps<"/join">) {
  return <AppShell active="clubs">{children}</AppShell>;
}
