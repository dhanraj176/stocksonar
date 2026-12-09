import { AppShell } from "@/components/ui/app-shell";

export default function Layout({ children }: LayoutProps<"/clubs">) {
  return <AppShell active="clubs">{children}</AppShell>;
}
