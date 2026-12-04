import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Aviso, Selo, TituloSecao, type TomSelo } from "@/components/treinamentos/comuns";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { historicoQuery } from "@/hooks/useTreinamentosColaborador";
import type { SituacaoHistorico } from "@/lib/treinamentos-colaborador.rules";

const SITUACOES: Record<SituacaoHistorico, { rotulo: string; tom: TomSelo }> = {
  compareceu: { rotulo: "Compareceu", tom: "sucesso" },
  faltou: { rotulo: "Faltou", tom: "erro" },
  "aguardando-resposta": { rotulo: "Aguardando sua resposta", tom: "alerta" },
  "aguardando-responsavel": { rotulo: "Aguardando o responsável", tom: "neutro" },
  "aguardando-finalizacao": { rotulo: "Aguardando finalização", tom: "alerta" },
};

type Semestre = { ano: number; semestre: 1 | 2 };

/** T4 · Histórico e pontos do semestre. Os pontos só aparecem depois que a Gestão de Pessoas finaliza o treinamento. */
export function HistoricoPontos() {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const [alvo, setAlvo] = useState<Semestre | undefined>(undefined);
  const consulta = useQuery({ ...historicoQuery(userId ?? "", alvo), enabled: !!userId, placeholderData: keepPreviousData });
  const visao = consulta.data;

  if (consulta.isPending) {
    return <div className="space-y-4" aria-busy="true" aria-label="Carregando seu histórico"><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (!visao) {
    return (
      <Aviso tom="alerta" titulo="Não foi possível carregar seu histórico">
        Tente novamente em instantes.{" "}
        <button type="button" className="font-bold underline" onClick={() => void consulta.refetch()}>Recarregar</button>
      </Aviso>
    );
  }

  const valorAtual = `${visao.semestre.ano}-${visao.semestre.semestre}`;
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <TituloSecao rotulo="Histórico">
          Seus treinamentos e <span className="text-gradient">pontos</span>
        </TituloSecao>
        <label className="flex flex-col gap-1 text-[13px] text-muted-foreground">
          Semestre
          <select
            value={valorAtual}
            onChange={(evento) => {
              const [ano, semestre] = evento.target.value.split("-").map(Number);
              if (ano && (semestre === 1 || semestre === 2)) setAlvo({ ano, semestre });
            }}
            className="h-9 rounded-md border border-input bg-card px-3 text-sm text-foreground"
          >
            {visao.semestres.map((opcao) => (
              <option key={`${opcao.ano}-${opcao.semestre}`} value={`${opcao.ano}-${opcao.semestre}`}>{opcao.rotulo}</option>
            ))}
          </select>
        </label>
      </div>

      <dl className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(200px,1fr))]">
        <div className="glass-card rounded-lg px-6 py-5">
          <dt className="text-[13px] text-muted-foreground">Pontos no semestre</dt>
          <dd className="font-display text-3xl font-black">{visao.pontos} pts</dd>
        </div>
        <div className="glass-card rounded-lg px-6 py-5">
          <dt className="text-[13px] text-muted-foreground">Treinamentos com presença</dt>
          <dd className="font-display text-3xl font-black">{visao.comPresenca}</dd>
        </div>
      </dl>

      <section className="glass-card overflow-x-auto rounded-lg" aria-label="Treinamentos do semestre">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-5 py-3.5 font-semibold">Treinamento</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Data</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Classificação</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Presença</th>
              <th scope="col" className="px-5 py-3.5 text-right font-semibold">Pontos</th>
            </tr>
          </thead>
          <tbody>
            {visao.linhas.length ? (
              visao.linhas.map((linha) => {
                const situacao = SITUACOES[linha.situacao];
                return (
                  <tr key={linha.turmaId} className="border-t border-border">
                    <th scope="row" className="px-5 py-3.5 text-left font-bold">{linha.titulo}</th>
                    <td className="px-5 py-3.5 text-muted-foreground">{linha.data}</td>
                    <td className="px-5 py-3.5">{linha.classificacao}</td>
                    <td className="px-5 py-3.5"><Selo tom={situacao.tom}>{situacao.rotulo}</Selo></td>
                    <td className="px-5 py-3.5 text-right font-bold">{linha.pontos ?? "—"}</td>
                  </tr>
                );
              })
            ) : (
              <tr className="border-t border-border">
                <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">Nenhum treinamento realizado neste semestre.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
      <p className="text-[13px] text-muted-foreground">Os pontos entram depois que a Gestão de Pessoas finaliza o treinamento. Só pontua quem ficou como Compareceu.</p>
    </div>
  );
}
