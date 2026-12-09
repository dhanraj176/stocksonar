import { AppShell } from "@/components/ui/app-shell";

export default function Layout({ children }: LayoutProps<"/dashboard">) {
  return <AppShell active="dashboard">{children}</AppShell>;
}
