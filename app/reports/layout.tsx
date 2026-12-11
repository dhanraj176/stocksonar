import { AppShell } from "@/components/ui/app-shell";

// No active section: reports aren't in the main nav yet.
export default function Layout({ children }: LayoutProps<"/reports">) {
  return <AppShell>{children}</AppShell>;
}
