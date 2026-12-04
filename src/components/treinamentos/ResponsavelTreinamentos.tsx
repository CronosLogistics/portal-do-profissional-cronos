import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { Aviso, Selo, TituloSecao } from "@/components/treinamentos/comuns";
import { LinkDestino } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { visaoResponsavelQuery } from "@/hooks/useTreinamentosResponsavel";

/** T6 · Meus treinamentos como responsável: uma linha por agendamento, na ordem do que precisa de ação. */
export function ResponsavelTreinamentos() {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...visaoResponsavelQuery(userId ?? ""), enabled: !!userId });
  const visao = consulta.data;

  if (consulta.isPending) {
    return <div className="space-y-4" aria-busy="true" aria-label="Carregando seus treinamentos"><Skeleton className="h-14 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (!visao) {
    return (
      <Aviso tom="alerta" titulo="Não foi possível carregar seus treinamentos">
        Tente novamente em instantes.{" "}
        <button type="button" className="font-bold underline" onClick={() => void consulta.refetch()}>Recarregar</button>
      </Aviso>
    );
  }

  return (
    <div className="space-y-6">
      {visao.aguardandoVoce ? (
        <section role="status" className="flex flex-wrap items-center gap-3 rounded-lg bg-amber-100 px-5 py-3.5 text-amber-950">
          <p className="min-w-[240px] flex-1 text-sm"><strong>{visao.aguardandoVoce.titulo}</strong> {visao.aguardandoVoce.texto}</p>
          <Button asChild>
            <Link to="/treinamentos/gerenciar/lista/$turmaId" params={{ turmaId: visao.aguardandoVoce.turmaId }}>Marcar participantes</Link>
          </Button>
        </section>
      ) : null}

      <TituloSecao rotulo="Como responsável">
        Treinamentos que você <span className="text-gradient">organiza</span>
      </TituloSecao>

      <section className="glass-card overflow-x-auto rounded-lg" aria-label="Treinamentos que você organiza">
        <table className="w-full min-w-[820px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-5 py-3.5 font-semibold">Treinamento</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Turmas</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Próxima data</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Situação</th>
              <th scope="col" className="px-5 py-3.5 text-right font-semibold">Ação</th>
            </tr>
          </thead>
          <tbody>
            {visao.linhas.length ? (
              visao.linhas.map((linha) => (
                <tr key={linha.chave} className="border-t border-border">
                  <th scope="row" className="px-5 py-3.5 text-left font-bold">{linha.titulo}</th>
                  <td className="px-5 py-3.5">{linha.turmas}</td>
                  <td className="px-5 py-3.5 text-muted-foreground">{linha.proximaData}</td>
                  <td className="px-5 py-3.5"><Selo tom={linha.situacao.tom} className="whitespace-nowrap">{linha.situacao.rotulo}</Selo></td>
                  <td className="px-5 py-3.5 text-right">
                    <LinkDestino destino={linha.acao.destino} className="whitespace-nowrap font-bold text-secondary underline-offset-4 hover:underline">
                      {linha.acao.rotulo}
                    </LinkDestino>
                  </td>
                </tr>
              ))
            ) : (
              <tr className="border-t border-border">
                <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">
                  Você ainda não organiza nenhum treinamento. Use <strong>Cadastrar treinamento</strong> ou escolha um do <Link to="/treinamentos/gerenciar/catalogo" className="font-bold text-secondary underline">Catálogo</Link> para agendar.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <p className="text-[13px] text-muted-foreground">
        Editar, remarcar ou incluir participantes só antes da data da turma. Depois que a turma aconteceu, inclusões são feitas pela Gestão de Pessoas.
      </p>
    </div>
  );
}
