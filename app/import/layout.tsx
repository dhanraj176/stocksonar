import { AppShell } from "@/components/ui/app-shell";

export default function Layout({ children }: LayoutProps<"/import">) {
  return <AppShell active="import">{children}</AppShell>;
}
