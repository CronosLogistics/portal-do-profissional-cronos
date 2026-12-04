import { createFileRoute } from "@tanstack/react-router";

import { ComoFunciona } from "@/components/treinamentos/ComoFunciona";

export const Route = createFileRoute("/_authenticated/treinamentos/como-funciona")({
  component: ComoFunciona,
});
