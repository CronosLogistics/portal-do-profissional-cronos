import { createFileRoute, Outlet } from "@tanstack/react-router";

import { CabecalhoTreinamentos } from "@/components/treinamentos/CabecalhoTreinamentos";
import { guardaSecaoTreinamento } from "@/hooks/useTreinamentosPerfil";

export const Route = createFileRoute("/_authenticated/treinamentos/gestao")({
  beforeLoad: guardaSecaoTreinamento("gestao"),
  component: () => (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <CabecalhoTreinamentos secao="gestao" />
      <Outlet />
    </div>
  ),
});
