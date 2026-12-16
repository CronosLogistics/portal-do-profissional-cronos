import { createFileRoute, Link, Outlet, useLocation } from "@tanstack/react-router";

import { TREINAMENTOS_EM_DEMONSTRACAO } from "@/components/treinamentos/AvisoDemonstracao";
import { CabecalhoTreinamentos } from "@/components/treinamentos/CabecalhoTreinamentos";
import { External } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useAuth";
import { useConteudoTreinamentos } from "@/hooks/useConteudoTreinamentos";
import { guardaSecaoTreinamento, usePerfilTreinamento } from "@/hooks/useTreinamentosPerfil";
import { ehTelaDeAba } from "@/lib/treinamentos-navegacao";
import { podeCadastrarEAgendar } from "@/lib/treinamentos.rules";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar")({
  beforeLoad: guardaSecaoTreinamento("gerenciar"),
  component: GerenciarLayout,
});

/** As abas mostram o cabeçalho da seção; as telas de ação (cadastrar, agendar, lista) trazem o próprio. */
function GerenciarLayout() {
  const { pathname } = useLocation();
  const me = useCurrentUser();
  const perfil = usePerfilTreinamento(me.data?.id).data;
  const { conteudo } = useConteudoTreinamentos();
  const comAbas = ehTelaDeAba(pathname);
  const podeCadastrar = !!perfil && podeCadastrarEAgendar(perfil);
  const podeAgendar = !!perfil && (podeCadastrar || perfil.responsavelEmAlgum);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8">
      {comAbas ? (
        <>
          <CabecalhoTreinamentos
            secao="gerenciar"
            acoes={
              <>
                {podeCadastrar ? <Button asChild><Link to="/treinamentos/gerenciar/cadastrar">Cadastrar treinamento</Link></Button> : null}
                {podeAgendar ? <Button asChild variant="outline"><Link to="/treinamentos/gerenciar/agendar">Agendar existente</Link></Button> : null}
              </>
            }
          />
          {TREINAMENTOS_EM_DEMONSTRACAO ? (
            <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
              Cadastros, agendamentos e listas feitos aqui valem só para a demonstração e não chegam à Gestão de Pessoas. Para registrar de verdade, use os formulários atuais:{" "}
              <External href={conteudo.links.cadastroTreinamento} className="font-bold underline">cadastrar treinamento</External> e{" "}
              <External href={conteudo.links.agendamentoDireto} className="font-bold underline">agendar existente</External>.
            </p>
          ) : null}
        </>
      ) : null}
      <Outlet />
    </div>
  );
}
