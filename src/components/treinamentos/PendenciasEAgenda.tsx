import { Link } from "@tanstack/react-router";
import { ClipboardCheck, MonitorPlay } from "lucide-react";

import { Aviso, External, Selo, TituloSecao } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { useVisaoMeus } from "@/hooks/useTreinamentosColaborador";
import type { ItemAgenda, PendenciaTreinamento } from "@/lib/treinamentos-colaborador.rules";

function CartaoPendencia({ pendencia }: { pendencia: PendenciaTreinamento }) {
  const video = pendencia.tipo === "VIDEO_AULA";
  const Icone = video ? MonitorPlay : ClipboardCheck;
  return (
    <article className="glass-card flex flex-col gap-3 rounded-lg p-6">
      <div className="flex items-center justify-between gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
          <Icone className="h-5 w-5" aria-hidden />
        </span>
        <Selo tom={pendencia.urgente ? "alerta" : "neutro"}>{pendencia.rotulo}</Selo>
      </div>
      <h3 className="font-display text-lg font-bold">{pendencia.titulo}</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">{pendencia.texto}</p>
      {video ? (
        <Button asChild variant="outline" className="self-start">
          <Link to="/treinamentos/video/$turmaId" params={{ turmaId: pendencia.turmaId }}>Assistir vídeo</Link>
        </Button>
      ) : (
        <Button asChild className="self-start">
          <Link to="/treinamentos/presenca/$turmaId" params={{ turmaId: pendencia.turmaId }}>Confirmar presença</Link>
        </Button>
      )}
    </article>
  );
}

function LinhaAgenda({ item }: { item: ItemAgenda }) {
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-5 md:px-6">
      <div className="w-14 rounded-lg bg-primary/10 py-2 text-center text-secondary">
        <div className="text-xl font-black leading-none">{item.dia}</div>
        <div className="mt-1 text-[11px] font-bold">{item.mes}</div>
      </div>
      <div className="min-w-[200px] flex-1 space-y-1">
        <h3 className="font-display text-base font-bold">{item.titulo}</h3>
        <p className="text-[13px] text-muted-foreground">
          {item.horario} · {item.local} · Instrutor: {item.instrutor}
        </p>
      </div>
      {item.linkTeams ? (
        <External href={item.linkTeams} className="text-sm font-bold text-secondary underline-offset-4 hover:underline">
          Entrar na reunião
        </External>
      ) : (
        <Selo>{item.formato}</Selo>
      )}
    </li>
  );
}

/** T1 · Meus treinamentos: o que fazer, a agenda, os pontos do semestre e a avaliação a responder. */
export function PendenciasEAgenda() {
  const me = useCurrentUser();
  const consulta = useVisaoMeus(me.data?.id);
  const visao = consulta.data;

  if (consulta.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Carregando seus treinamentos">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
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
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-8">
        <section className="space-y-4">
          <TituloSecao rotulo="Pendências">
            O que você <span className="text-gradient">precisa fazer</span>
          </TituloSecao>
          {visao.pendencias.length ? (
            <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
              {visao.pendencias.map((pendencia) => <CartaoPendencia key={`${pendencia.tipo}-${pendencia.turmaId}`} pendencia={pendencia} />)}
            </div>
          ) : (
            <Aviso>Você não tem nenhuma pendência de treinamento. Está tudo em dia.</Aviso>
          )}
        </section>

        <section className="space-y-4">
          <TituloSecao rotulo="Próximos treinamentos">
            Sua <span className="text-gradient">agenda</span>
          </TituloSecao>
          {visao.agenda.length ? (
            <ul className="glass-card divide-y divide-border rounded-lg">
              {visao.agenda.map((item) => <LinhaAgenda key={item.turmaId} item={item} />)}
            </ul>
          ) : (
            <Aviso>Você ainda não tem treinamentos agendados.</Aviso>
          )}
        </section>
      </div>

      <aside className="flex min-w-[260px] flex-[1_1_280px] flex-col gap-4">
        <div className="glass-card space-y-2 rounded-lg p-6">
          <p className="uppercase-tracked text-primary">Gamificação</p>
          <p className="text-sm text-muted-foreground">Seus pontos no {visao.pontos.semestre}</p>
          <p className="font-display text-4xl font-black">{visao.pontos.total} pts</p>
          <Link to="/treinamentos/meus/historico" className="text-sm font-bold text-secondary underline-offset-4 hover:underline">
            Ver histórico e pontos
          </Link>
        </div>
        {visao.avaliacoes.map((avaliacao) => (
          <div key={avaliacao.turmaId} className="glass-card space-y-2.5 rounded-lg p-6">
            <h3 className="font-display text-base font-bold">Avalie o treinamento</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{avaliacao.texto}</p>
            <Button asChild variant="outline" className="self-start">
              <Link to="/treinamentos/avaliacao/$turmaId" params={{ turmaId: avaliacao.turmaId }}>Responder avaliação</Link>
            </Button>
          </div>
        ))}
      </aside>
    </div>
  );
}
