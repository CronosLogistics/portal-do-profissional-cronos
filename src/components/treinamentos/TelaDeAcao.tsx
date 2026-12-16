import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { Aviso } from "@/components/treinamentos/comuns";
import { Skeleton } from "@/components/ui/skeleton";
import type { DestinoLinha } from "@/lib/treinamentos-responsavel.rules";
import { cn } from "@/lib/utils";

/** Link para uma tela do responsável a partir do destino calculado pelas regras (rotas tipadas, sem montar URL na mão). */
export function LinkDestino({ destino, children, className }: { destino: DestinoLinha; children: ReactNode; className?: string }) {
  switch (destino.tipo) {
    case "lista":
      return <Link to="/treinamentos/gerenciar/lista/$turmaId" params={{ turmaId: destino.turmaId }} className={className}>{children}</Link>;
    case "agendamento":
      return <Link to="/treinamentos/gerenciar/agendamento/$agendamentoId" params={{ agendamentoId: destino.agendamentoId }} className={className}>{children}</Link>;
    case "cadastro":
      return <Link to="/treinamentos/gerenciar/cadastro/$treinamentoId" params={{ treinamentoId: destino.treinamentoId }} className={className}>{children}</Link>;
    case "agendar":
      return <Link to="/treinamentos/gerenciar/agendar" search={{ treinamento: destino.treinamentoId }} className={className}>{children}</Link>;
  }
}

export function VoltarParaGerenciar() {
  return (
    <Link to="/treinamentos/gerenciar" className="text-sm font-bold text-secondary underline-offset-4 hover:underline">
      ‹ Voltar para Gerenciar treinamentos
    </Link>
  );
}

/** Cabeçalho das telas de ação: rótulo em caixa alta, título e texto de apoio, como nos protótipos. */
export function CabecalhoTela({ rotulo, titulo, subtitulo, direita }: { rotulo: string; titulo: string; subtitulo?: string; direita?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1.5">
        <p className="uppercase-tracked text-primary">{rotulo}</p>
        <h1 className="font-display text-3xl font-bold">{titulo}</h1>
        {subtitulo ? <p className="max-w-3xl text-sm text-muted-foreground">{subtitulo}</p> : null}
      </div>
      {direita}
    </div>
  );
}

/** Campo de formulário com rótulo visível associado ao controle (clicar no texto foca o campo). */
export function Campo({ rotulo, ajuda, erro, className, children }: { rotulo: string; ajuda?: ReactNode; erro?: string | undefined; className?: string; children: ReactNode }) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-[13px] font-bold", className)}>
      {rotulo}
      {children}
      {erro ? <span role="alert" className="text-xs font-bold text-destructive">{erro}</span> : null}
      {ajuda ? <span className="text-xs font-normal text-muted-foreground">{ajuda}</span> : null}
    </label>
  );
}

export function CarregandoTela({ rotulo }: { rotulo: string }) {
  return (
    <div className="max-w-3xl space-y-4" aria-busy="true" aria-label={rotulo}>
      <Skeleton className="h-10 w-2/3" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export function NaoEncontrado({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="max-w-3xl space-y-5">
      <VoltarParaGerenciar />
      <Aviso tom="alerta" titulo={titulo}>{children}</Aviso>
    </div>
  );
}

/** Lista de erros de validação devolvida pelo servidor. */
export function ListaDeErros({ erros }: { erros: readonly string[] }) {
  if (!erros.length) return null;
  return (
    <div role="alert" className={cn("space-y-1 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900")}>
      <p className="font-bold">{erros.length === 1 ? "Revise este ponto antes de enviar:" : "Revise estes pontos antes de enviar:"}</p>
      <ul className="list-disc pl-5">
        {erros.map((erro) => <li key={erro}>{erro}</li>)}
      </ul>
    </div>
  );
}
