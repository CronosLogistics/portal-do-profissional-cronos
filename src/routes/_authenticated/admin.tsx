import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { currentUserQuery } from "@/hooks/useAuth";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me?.isEditor) throw redirect({ to: "/" });
  },
  component: Outlet,
});
