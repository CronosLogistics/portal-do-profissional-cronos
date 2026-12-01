import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { PortalShell } from "@/components/portal/PortalShell";
import { garantirAcesso } from "@/lib/auth-gate";

function CarregandoPortal() {
  return (
    <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
        <span className="size-8 animate-spin rounded-full border-2 border-muted border-t-primary" aria-hidden="true" />
        Carregando o portal…
      </div>
    </div>
  );
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const user = await garantirAcesso(context.queryClient);
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  pendingComponent: CarregandoPortal,
  component: () => <PortalShell><Outlet /></PortalShell>,
});
