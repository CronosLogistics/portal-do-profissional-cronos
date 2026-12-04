import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Aviso } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { avaliacaoQuery, useEnviarAvaliacao, type RespostasAvaliacao } from "@/hooks/useTreinamentosColaborador";
import { validarAvaliacao } from "@/lib/treinamentos.rules";
import { AVALIACAO_GERAL, ESCALA_CONCORDANCIA } from "@/lib/treinamentos-types";
import { cn } from "@/lib/utils";

type Campo = "P06ConteudoRelevante" | "P07DominioInstrutor" | "P08DidaticaInstrutor" | "P09CargaHoraria" | "P11PreparadoAplicar" | "P12AvaliacaoGeral";

const PERGUNTAS: { campo: Campo; texto: string; opcoes: readonly string[] }[] = [
  { campo: "P06ConteudoRelevante", texto: "O conteúdo abordado foi relevante e aplicável ao seu trabalho?", opcoes: ESCALA_CONCORDANCIA },
  { campo: "P07DominioInstrutor", texto: "O instrutor demonstrou domínio e segurança sobre o conteúdo apresentado?", opcoes: ESCALA_CONCORDANCIA },
  { campo: "P08DidaticaInstrutor", texto: "A didática do instrutor foi clara e objetiva?", opcoes: ESCALA_CONCORDANCIA },
  { campo: "P09CargaHoraria", texto: "A duração/carga horária foi adequada para o conteúdo apresentado?", opcoes: ESCALA_CONCORDANCIA },
  { campo: "P11PreparadoAplicar", texto: "Após o treinamento, você se sente preparado(a) para aplicar o que aprendeu em sua rotina de trabalho?", opcoes: ESCALA_CONCORDANCIA },
  { campo: "P12AvaliacaoGeral", texto: "De modo geral, como você avalia o treinamento?", opcoes: AVALIACAO_GERAL },
];

const TEXTOS_LIVRES = [
  { campo: "P13MaisGostou", texto: "O que mais gostou no treinamento?" },
  { campo: "P14PoderiaMelhorar", texto: "O que poderia ser melhorado?" },
  { campo: "P15TemasFuturos", texto: "Quais temas ou conteúdos você gostaria de ver em futuros treinamentos?" },
] as const;

function Formulario({ userId, turmaId }: { userId: string; turmaId: string }) {
  const enviar = useEnviarAvaliacao(userId, turmaId);
  const [respostas, setRespostas] = useState<Partial<Record<Campo, string>>>({});
  const [textos, setTextos] = useState<Partial<Record<(typeof TEXTOS_LIVRES)[number]["campo"], string>>>({});
  const [erro, setErro] = useState<string | null>(null);

  const submeter = () => {
    const faltando = validarAvaliacao(respostas as Parameters<typeof validarAvaliacao>[0]);
    if (faltando.length) return setErro(faltando[0] ?? "Responda todas as perguntas obrigatórias.");
    setErro(null);
    const livres = Object.fromEntries(Object.entries(textos).filter(([, valor]) => valor?.trim()));
    enviar.mutate({ ...respostas, ...livres } as RespostasAvaliacao);
  };

  return (
    <form
      noValidate
      onSubmit={(evento) => { evento.preventDefault(); submeter(); }}
      className="glass-card space-y-7 rounded-lg p-6 md:p-7"
    >
      {PERGUNTAS.map((pergunta) => (
        <fieldset key={pergunta.campo} className="space-y-2.5">
          <legend className="pb-2.5 text-base font-bold leading-snug">{pergunta.texto}</legend>
          <div className="flex flex-wrap gap-2">
            {pergunta.opcoes.map((opcao) => {
              const marcada = respostas[pergunta.campo] === opcao;
              return (
                <label
                  key={opcao}
                  className={cn(
                    "min-h-10 cursor-pointer rounded-full border px-3.5 py-2 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    marcada ? "border-primary bg-primary font-bold text-primary-foreground" : "border-border bg-card hover:border-primary/60",
                  )}
                >
                  <input
                    type="radio" name={pergunta.campo} value={opcao} checked={marcada} className="sr-only"
                    onChange={() => setRespostas((atual) => ({ ...atual, [pergunta.campo]: opcao }))}
                  />
                  {opcao}
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
      {TEXTOS_LIVRES.map((livre) => (
        <label key={livre.campo} className="flex flex-col gap-2 text-base font-bold">
          {livre.texto}
          <textarea
            rows={3} maxLength={2000} value={textos[livre.campo] ?? ""}
            onChange={(evento) => setTextos((atual) => ({ ...atual, [livre.campo]: evento.target.value }))}
            className="w-full resize-y rounded-md border border-input bg-card p-2.5 text-sm font-normal"
          />
        </label>
      ))}
      {erro || enviar.isError ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {erro ?? (enviar.error instanceof Error ? enviar.error.message : "Não foi possível enviar sua avaliação.")}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={enviar.isPending}>{enviar.isPending ? "Enviando…" : "Enviar avaliação"}</Button>
    </form>
  );
}

/** T13 · Avaliação do treinamento (perguntas 6 a 15 do formulário original), liberada só depois da finalização pela GP. */
export function AvaliacaoColaborador({ turmaId }: { turmaId: string }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...avaliacaoQuery(userId ?? "", turmaId), enabled: !!userId });
  const detalhe = consulta.data;

  const voltar = (
    <Link to="/treinamentos/meus" className="text-sm font-bold text-secondary underline-offset-4 hover:underline">
      ‹ Voltar para Meus treinamentos
    </Link>
  );

  if (consulta.isPending) return <div className="max-w-3xl space-y-4" aria-busy="true" aria-label="Carregando"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-64 w-full" /></div>;
  if (!detalhe) {
    return <div className="max-w-3xl space-y-5">{voltar}<Aviso tom="alerta" titulo="Treinamento não encontrado">Não achamos esta turma na sua lista de treinamentos.</Aviso></div>;
  }

  return (
    <div className="max-w-3xl space-y-5">
      {voltar}
      <div className="space-y-1.5">
        <p className="uppercase-tracked text-primary">Pesquisa de satisfação</p>
        <h1 className="font-display text-3xl font-bold">Queremos saber sua opinião!</h1>
        <p className="leading-relaxed text-muted-foreground">
          Sua resposta é essencial para avaliarmos os treinamentos e identificar oportunidades de melhoria no aprendizado aplicado ao dia a dia.
        </p>
      </div>

      <section aria-label="Dados do treinamento" className="rounded-lg bg-muted px-5 py-4">
        <dl className="grid grid-cols-[160px_minmax(0,1fr)] gap-y-2 text-sm">
          <dt className="text-muted-foreground">Respondente</dt><dd>{detalhe.respondente}</dd>
          <dt className="text-muted-foreground">Treinamento</dt><dd className="font-bold">{detalhe.treinamento}</dd>
          <dt className="text-muted-foreground">Instrutor</dt><dd>{detalhe.instrutor}</dd>
          <dt className="text-muted-foreground">Data</dt><dd>{detalhe.data}</dd>
        </dl>
        <p className="mt-2.5 text-xs text-muted-foreground">Preenchido pelo portal.</p>
      </section>

      {detalhe.estado === "aberta" && userId ? <Formulario userId={userId} turmaId={turmaId} /> : null}
      {detalhe.estado === "respondida" ? <Aviso tom="sucesso" titulo="Obrigado pela avaliação">Sua resposta foi registrada.</Aviso> : null}
      {detalhe.estado === "indisponivel" ? (
        <Aviso tom="alerta" titulo="Avaliação ainda não disponível">
          A avaliação só abre para quem compareceu, depois que a Gestão de Pessoas finaliza o treinamento.
        </Aviso>
      ) : null}
    </div>
  );
}
