import { createFileRoute, Link } from "@tanstack/react-router";

import { CatalogoTreinamentos } from "@/components/treinamentos/CatalogoTreinamentos";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useAuth";
import { usePerfilTreinamento } from "@/hooks/useTreinamentosPerfil";
import { podeCadastrarEAgendar } from "@/lib/treinamentos.rules";

export const Route = createFileRoute("/_authenticated/treinamentos/gerenciar/catalogo")({
  component: CatalogoParaAgendar,
});

/** T5 · Catálogo com "Agendar de novo": leva ao formulário de agendamento já com o treinamento escolhido. */
function CatalogoParaAgendar() {
  const me = useCurrentUser();
  const perfil = usePerfilTreinamento(me.data?.id).data;
  // Líder, GP e admin agendam qualquer treinamento do catálogo; quem só é responsável agenda apenas os seus (tela de agendamento).
  const podeAgendar = !!perfil && podeCadastrarEAgendar(perfil);
  return (
    <CatalogoTreinamentos
      contexto="gerenciar"
      {...(podeAgendar
        ? {
            acao: (cartao) => (
              <Button asChild size="sm">
                <Link to="/treinamentos/gerenciar/agendar" search={{ treinamento: cartao.id }} aria-label={`Agendar de novo ${cartao.titulo}`}>Agendar de novo</Link>
              </Button>
            ),
          }
        : {})}
    />
  );
}
