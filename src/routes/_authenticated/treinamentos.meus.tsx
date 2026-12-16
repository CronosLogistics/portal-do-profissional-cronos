import { createFileRoute, Outlet } from "@tanstack/react-router";

import { CabecalhoTreinamentos } from "@/components/treinamentos/CabecalhoTreinamentos";
import { External } from "@/components/treinamentos/comuns";
import { EditarPaginaTreinamentos } from "@/components/treinamentos/EditarPaginaTreinamentos";
import { Button } from "@/components/ui/button";
import { useConteudoTreinamentos } from "@/hooks/useConteudoTreinamentos";

export const Route = createFileRoute("/_authenticated/treinamentos/meus")({
  component: MeusTreinamentosLayout,
});

function MeusTreinamentosLayout() {
  const { conteudo } = useConteudoTreinamentos();
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      <CabecalhoTreinamentos
        secao="meus"
        acoes={
          <>
            <EditarPaginaTreinamentos />
            <Button asChild><External href={conteudo.links.diplomasCertificados}>Cadastrar diploma ou certificado</External></Button>
          </>
        }
      />
      <Outlet />
    </div>
  );
}
