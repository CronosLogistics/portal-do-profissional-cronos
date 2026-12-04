import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { Aviso } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { useCentralAvisos, useMarcarAvisosLidos } from "@/hooks/useTreinamentosColaborador";
import type { DestinoAviso } from "@/lib/treinamentos-avisos.rules";
import { cn } from "@/lib/utils";

const CLASSE_LINK = "self-center whitespace-nowrap text-sm font-bold text-secondary underline-offset-4 hover:underline";

/** Link para a tela da ação do aviso, com rotas tipadas; o destino já vem validado pelas regras. */
function LinkAviso({ destino, onClick, children }: { destino: DestinoAviso; onClick: () => void; children: ReactNode }) {
  switch (destino.tipo) {
    case "presenca":
      return <Link to="/treinamentos/presenca/$turmaId" params={{ turmaId: destino.turmaId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "video":
      return <Link to="/treinamentos/video/$turmaId" params={{ turmaId: destino.turmaId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "avaliacao":
      return <Link to="/treinamentos/avaliacao/$turmaId" params={{ turmaId: destino.turmaId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "lista":
      return <Link to="/treinamentos/gerenciar/lista/$turmaId" params={{ turmaId: destino.turmaId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "agendamento":
      return <Link to="/treinamentos/gerenciar/agendamento/$agendamentoId" params={{ agendamentoId: destino.agendamentoId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "cadastro":
      return <Link to="/treinamentos/gerenciar/cadastro/$treinamentoId" params={{ treinamentoId: destino.treinamentoId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "agendar":
      return <Link to="/treinamentos/gerenciar/agendar" search={{ treinamento: destino.treinamentoId }} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
    case "rota":
      return <Link to={destino.to} onClick={onClick} className={CLASSE_LINK}>{children}</Link>;
  }
}

/** T12 · Central de avisos de Treinamentos: cada aviso leva direto à tela da ação. */
export function AvisosTreinamento() {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useCentralAvisos(userId);
  const marcar = useMarcarAvisosLidos(userId ?? "");
  const [soNaoLidos, setSoNaoLidos] = useState(false);
  const central = consulta.data;

  if (consulta.isPending) {
    return <div className="space-y-4" aria-busy="true" aria-label="Carregando seus avisos"><Skeleton className="h-10 w-64" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (!central) {
    return (
      <Aviso tom="alerta" titulo="Não foi possível carregar seus avisos">
        Tente novamente em instantes.{" "}
        <button type="button" className="font-bold underline" onClick={() => void consulta.refetch()}>Recarregar</button>
      </Aviso>
    );
  }

  const itens = soNaoLidos ? central.itens.filter((item) => item.naoLido) : central.itens;
  const aba = (ativa: boolean) =>
    cn(
      "h-9 rounded-full border px-4 text-sm transition-colors",
      ativa ? "border-secondary bg-secondary text-white" : "border-border bg-card text-secondary hover:border-secondary/50",
    );

  return (
    <div className="max-w-4xl space-y-5">
      <p className="text-sm text-muted-foreground">Cada aviso leva direto à tela da ação. Avisos lidos ficam aqui por 90 dias.</p>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Filtro dos avisos" className="flex gap-2">
          <button type="button" role="tab" aria-selected={!soNaoLidos} className={aba(!soNaoLidos)} onClick={() => setSoNaoLidos(false)}>Todos</button>
          <button type="button" role="tab" aria-selected={soNaoLidos} className={aba(soNaoLidos)} onClick={() => setSoNaoLidos(true)}>Não lidos ({central.naoLidos})</button>
        </div>
        {central.naoLidos > 0 ? (
          <Button variant="outline" size="sm" disabled={marcar.isPending} onClick={() => marcar.mutate("todos")}>Marcar todos como lidos</Button>
        ) : null}
      </div>

      <section className="glass-card rounded-lg" aria-label="Avisos de treinamentos">
        {itens.length ? (
          <ul>
            {itens.map((item) => (
              <li key={item.id} className={cn("flex gap-4 border-t border-border px-6 py-4 first:border-t-0", item.naoLido && "bg-primary/5")}>
                <span aria-hidden="true" className={cn("mt-2 size-2 shrink-0 rounded-full", item.naoLido ? "bg-primary" : "bg-transparent")} />
                <article className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-[220px] flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[11px] font-bold tracking-wider text-primary">{item.tag}</span>
                      <span className="text-xs text-muted-foreground">{item.quando}</span>
                      {item.naoLido ? <span className="sr-only">Não lido</span> : null}
                    </div>
                    <h2 className={cn("text-[15px]", item.naoLido ? "font-bold" : "font-normal")}>{item.titulo}</h2>
                    <p className="text-sm text-muted-foreground">{item.texto}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    {item.naoLido ? (
                      <button type="button" disabled={marcar.isPending} onClick={() => marcar.mutate([item.id])} className="text-xs text-muted-foreground underline-offset-4 hover:underline">
                        Marcar como lido
                      </button>
                    ) : null}
                    <LinkAviso destino={item.destino} onClick={() => { if (item.naoLido) marcar.mutate([item.id]); }}>{item.cta}</LinkAviso>
                  </div>
                </article>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-6 py-10 text-center text-sm text-muted-foreground">
            {soNaoLidos ? "Você não tem avisos não lidos." : "Você ainda não recebeu avisos de treinamentos."}
          </p>
        )}
      </section>
    </div>
  );
}
