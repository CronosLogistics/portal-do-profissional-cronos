import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/treinamentos/")({
  beforeLoad: () => {
    throw redirect({ to: "/treinamentos/meus" });
  },
});
