import { WorkspaceProvider } from "@/components/Workspace"

export default function LedgerLayout({ children }: { children: React.ReactNode }) {
  return <WorkspaceProvider>{children}</WorkspaceProvider>
}
