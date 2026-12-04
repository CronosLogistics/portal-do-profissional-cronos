import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Aviso, TituloSecao } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { relatorioPresencaQuery } from "@/hooks/useTreinamentosGestao";
import { montarPlanilhaRelatorio, rotuloNota, rotuloPercentual, type FiltrosRelatorio } from "@/lib/treinamentos-relatorios.rules";

const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground";

function Indicador({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio?: string }) {
  return (
    <div className="glass-card rounded-lg p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{rotulo}</p>
      <p className="mt-1.5 font-display text-3xl font-bold">{valor}</p>
      {apoio ? <p className="mt-1 text-xs text-muted-foreground">{apoio}</p> : null}
    </div>
  );
}

/** T11 · Presença em treinamentos: indicadores e presença por departamento, com filtros e exportação para Excel. */
export function RelatorioPresenca() {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const [filtros, setFiltros] = useState<Partial<FiltrosRelatorio>>({});
  const [exportando, setExportando] = useState(false);
  const [erroExportar, setErroExportar] = useState<string | null>(null);
  const consulta = useQuery({ ...relatorioPresencaQuery(userId ?? "", filtros), enabled: !!userId });
  const relatorio = consulta.data;

  if (consulta.isPending) {
    return <div className="space-y-4" aria-busy="true" aria-label="Carregando o relatório"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (!relatorio) {
    return (
      <Aviso tom="alerta" titulo="Não foi possível carregar o relatório">
        Tente novamente em instantes.{" "}
        <button type="button" className="font-bold underline" onClick={() => void consulta.refetch()}>Recarregar</button>
      </Aviso>
    );
  }

  const { opcoes, indicadores } = relatorio;
  const aplicado = relatorio.filtros;
  const mudar = (parte: Partial<FiltrosRelatorio>) => setFiltros({ ...aplicado, ...parte });

  async function exportar() {
    if (!relatorio) return;
    setExportando(true);
    setErroExportar(null);
    try {
      const planilha = montarPlanilhaRelatorio(relatorio);
      const XLSX = await import("xlsx");
      const livro = XLSX.utils.book_new();
      for (const aba of planilha.abas) {
        const folha = XLSX.utils.json_to_sheet(aba.linhas);
        const colunas = Object.keys(aba.linhas[0] ?? {});
        folha["!cols"] = colunas.map((coluna) => ({ wch: Math.min(48, Math.max(coluna.length, ...aba.linhas.map((l) => String(l[coluna] ?? "").length)) + 2) }));
        XLSX.utils.book_append_sheet(livro, folha, aba.nome);
      }
      XLSX.writeFile(livro, planilha.nomeArquivo);
    } catch {
      setErroExportar("Não foi possível gerar o arquivo. Tente novamente.");
    } finally {
      setExportando(false);
    }
  }

  const semDados = indicadores.treinamentosFinalizados === 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <TituloSecao rotulo="Relatório">
          Presença em <span className="text-gradient">treinamentos</span>
        </TituloSecao>
        <Button variant="outline" disabled={exportando || semDados} onClick={() => void exportar()}>Exportar Excel</Button>
      </div>
      <p className="-mt-3 text-sm text-muted-foreground">
        {relatorio.escopo === "todos" ? "Você vê todos os treinamentos finalizados." : "Você vê só os treinamentos em que é responsável."} Só entram turmas já finalizadas pela Gestão de Pessoas.
      </p>
      {erroExportar ? <p role="alert" className="text-sm font-semibold text-rose-700">{erroExportar}</p> : null}

      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtros do relatório" onSubmit={(e) => e.preventDefault()}>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Período
          <select className={SELECT} value={aplicado.periodo} onChange={(e) => mudar({ periodo: e.target.value })}>
            {opcoes.periodos.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Departamento
          <select className={SELECT} value={aplicado.departamento} onChange={(e) => mudar({ departamento: e.target.value })}>
            <option value="">Todos</option>
            {opcoes.departamentos.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Treinamento
          <select className={SELECT} value={aplicado.treinamentoId} onChange={(e) => mudar({ treinamentoId: e.target.value })}>
            <option value="">Todos</option>
            {opcoes.treinamentos.map((t) => <option key={t.id} value={t.id}>{t.titulo}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Classificação
          <select className={SELECT} value={aplicado.classificacao} onChange={(e) => mudar({ classificacao: e.target.value })}>
            <option value="">Todas</option>
            {opcoes.classificacoes.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </form>

      <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador rotulo="Treinamentos finalizados" valor={String(indicadores.treinamentosFinalizados)} apoio={relatorio.periodoRotulo} />
        <Indicador rotulo="Taxa de presença" valor={rotuloPercentual(indicadores.taxaPresenca)} apoio="Compareceram entre os convidados" />
        <Indicador rotulo="Sem resposta no prazo" valor={rotuloPercentual(indicadores.percentualSemRespostaNoPrazo)} apoio="Convidados que não responderam" />
        <Indicador
          rotulo="Nota média da avaliação"
          valor={rotuloNota(indicadores.notaMedia)}
          apoio={indicadores.totalAvaliacoes ? `${indicadores.totalAvaliacoes} ${indicadores.totalAvaliacoes === 1 ? "avaliação" : "avaliações"}, escala de 1 a 5` : "Nenhuma avaliação respondida"}
        />
      </section>

      <section className="glass-card overflow-x-auto rounded-lg" aria-label="Presença por departamento">
        <h3 className="px-5 pt-5 font-display text-lg font-bold">Presença por departamento</h3>
        <table className="mt-3 w-full min-w-[560px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-5 py-3.5 font-semibold">Departamento</th>
              <th scope="col" className="px-5 py-3.5 text-right font-semibold">Convidados</th>
              <th scope="col" className="px-5 py-3.5 text-right font-semibold">Compareceram</th>
              <th scope="col" className="px-5 py-3.5 text-right font-semibold">Faltaram</th>
              <th scope="col" className="px-5 py-3.5 text-right font-semibold">Sem resposta</th>
            </tr>
          </thead>
          <tbody>
            {relatorio.porDepartamento.length ? (
              relatorio.porDepartamento.map((linha) => (
                <tr key={linha.departamento} className="border-t border-border">
                  <th scope="row" className="px-5 py-3.5 text-left font-bold">{linha.departamento}</th>
                  <td className="px-5 py-3.5 text-right tabular-nums">{linha.convidados}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-emerald-800">{linha.compareceram}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums text-rose-800">{linha.faltaram}</td>
                  <td className="px-5 py-3.5 text-right tabular-nums">{linha.semResposta}</td>
                </tr>
              ))
            ) : (
              <tr className="border-t border-border">
                <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">Nenhum treinamento finalizado com esses filtros.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
