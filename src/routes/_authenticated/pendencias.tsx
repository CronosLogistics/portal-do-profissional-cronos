import { Fragment, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ThOrdenavel } from "@/components/ui/cabecalho-ordenavel";
import { useCurrentUser } from "@/hooks/useAuth";
import { useOrdenacaoTabela } from "@/hooks/useOrdenacaoTabela";
import { detalhesNC, minhasPendencias, type ListasQualidade } from "@/lib/pendencias.functions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { minhasPendenciasPessoas } from "@/lib/pendencias-pessoas.functions";
import { LISTAS_PESSOAS, type TipoPendenciaPessoas, type PendenciaPessoas } from "@/lib/pendencias-pessoas.rules";
import { campoNcPreenchido, type DetalheNC, type PendenciaLoss, type PendenciaNC, type PendenciaNPS, type PendenciaRevisao } from "@/lib/pendencias.rules";
import { pendenciasKey, pendenciasPessoasKey } from "@/hooks/usePendencias";
import { temPendencias } from "@/lib/pendencias-visibility";
import { pendenciasFeriasQuery } from "@/lib/ferias-solicitacoes-query";
import { SolicitacoesParaAprovar } from "@/components/ferias-aprovacao";

export const Route = createFileRoute("/_authenticated/pendencias")({
  head: () => ({
    meta: [
      { title: "Pendências | Portal do Profissional Cronos" },
      { name: "description", content: "Suas pendências na Cronos Logistics." },
      { property: "og:title", content: "Pendências | Portal do Profissional Cronos" },
      { property: "og:description", content: "Análises de NC e outras pendências sob sua responsabilidade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PendenciasPage,
});

type Modo = "proprias" | "liderados";
const totalQualidade = (l?: ListasQualidade) => (l?.analiseNC?.length ?? 0) + (l?.analiseNCMaior?.length ?? 0) + (l?.planoAcao?.length ?? 0) + (l?.analiseSM?.length ?? 0) + (l?.planoAcaoSM?.length ?? 0) + (l?.nps?.length ?? 0) + (l?.revisoes?.length ?? 0) + (l?.loss?.length ?? 0);

function PendenciasPage() {
  const me = useCurrentUser();
  const buscarQ = useServerFn(minhasPendencias);
  const buscarP = useServerFn(minhasPendenciasPessoas);
  const q = useQuery({ queryKey: [...pendenciasKey, me.data?.id], queryFn: () => buscarQ(), enabled: !!me.data?.id, staleTime: 60_000 });
  // A aba de liderados só aparece para quem tem equipe vinculada no SharePoint.
  const lider = !!me.data?.can("pendencias.liderados") && q.data?.temLiderados === true;
  const p = useQuery({ queryKey: [...pendenciasPessoasKey, me.data?.id], queryFn: () => buscarP(), enabled: !!me.data?.id, staleTime: 60_000 });
  const tipos = Object.keys(LISTAS_PESSOAS) as TipoPendenciaPessoas[];
  const total = (modo: Modo) => totalQualidade(q.data?.[modo]) + tipos.reduce((s, t) => s + ((modo === "proprias" ? p.data?.listas : p.data?.liderados)?.[t]?.length ?? 0), 0);

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8">
      <header className="mb-6">
        <h1 className="text-3xl font-bold text-foreground">Pendências</h1>
        <p className="mt-1 text-sm text-muted-foreground">Itens que aguardam sua resposta.</p>
      </header>
      {lider ? (
        <Tabs defaultValue="proprias">
          <TabsList className="mb-4">
            <TabsTrigger value="proprias">Minhas pendências ({total("proprias")})</TabsTrigger>
            <TabsTrigger value="liderados">Pendências dos liderados ({total("liderados")})</TabsTrigger>
          </TabsList>
          <TabsContent value="proprias"><Conteudo modo="proprias" /></TabsContent>
          <TabsContent value="liderados"><Conteudo modo="liderados" /></TabsContent>
        </Tabs>
      ) : <Conteudo modo="proprias" />}
    </main>
  );
}

function Conteudo({ modo }: { modo: Modo }) {
  const me = useCurrentUser();
  const buscar = useServerFn(minhasPendencias);
  const q = useQuery({ queryKey: [...pendenciasKey, me.data?.id], queryFn: () => buscar(), enabled: !!me.data?.id, staleTime: 60_000 });
  const l = q.data?.[modo];
  const analise = l?.analiseNC ?? [];
  const maior = l?.analiseNCMaior ?? [];
  const plano = l?.planoAcao ?? [];
  const sm = l?.analiseSM ?? [];
  const planoSM = l?.planoAcaoSM ?? [];
  const nps = l?.nps ?? [];
  const revisoes = l?.revisoes ?? [];
  const loss = l?.loss ?? [];
  const ferias = useQuery({ ...pendenciasFeriasQuery, queryKey: [...pendenciasFeriasQuery.queryKey, "pendencias", me.data?.id ?? ""], enabled: !!me.data?.id && modo === "proprias" });
  const aprovacoesFerias = modo === "proprias" ? ferias.data ?? [] : [];

  return (
    <>
      {q.isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {q.error && <p className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive">{q.error.message}</p>}
      {q.data?.erro && <p className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive">{q.data.erro}</p>}
      <div className="space-y-6">
        <Grupo titulo="Gestão de Pessoas - Férias" totais={[aprovacoesFerias.length]}>
          <Accordion type="multiple" defaultValue={["aprovacao-ferias"]} className="rounded-lg border bg-card">
            <Secao valor="aprovacao-ferias" titulo="Aprovação de férias da equipe" total={aprovacoesFerias.length} ultimo>
              <SolicitacoesParaAprovar itens={aprovacoesFerias} />
            </Secao>
          </Accordion>
        </Grupo>
        {ferias.error && modo === "proprias" && <p role="alert" className="text-sm text-destructive">Aprovação de férias: não foi possível carregar as solicitações.</p>}
        {q.data && (
          <>
            <Grupo titulo="Satisfação do cliente" totais={[nps.length]}>
              <Accordion type="multiple" className="rounded-lg border bg-card">
                <Secao valor="nps" titulo="Satisfação do cliente" total={nps.length} ultimo><ListaNPS itens={nps} /></Secao>
              </Accordion>
            </Grupo>

            <Grupo titulo="RQ-00-01 - Controle de informação documentada" totais={[revisoes.length]}>
              <Accordion type="multiple" className="rounded-lg border bg-card">
                <Secao valor="revisao-documentos" titulo="Revisão de documentos" total={revisoes.length} ultimo>
                  <ListaRevisoes itens={revisoes} />
                </Secao>
              </Accordion>
            </Grupo>

            <Grupo titulo="RQ-00-02 - NC" totais={[analise.length, maior.length, plano.length, loss.length]}>
              <Accordion type="multiple" className="rounded-lg border bg-card [&>div:last-child]:border-b-0">
                <Secao valor="analise-nc" titulo="Análise" total={analise.length}>
                  <ListaNC itens={analise} />
                </Secao>
                <Secao valor="analise-nc-maior" titulo="Análise Maior" total={maior.length}>
                  <ListaNC itens={maior} vazio="Nenhuma análise de NC maior pendente para você." />
                </Secao>
                <Secao valor="plano-acao" titulo="Plano de Ação" total={plano.length}>
                  <ListaNC itens={plano} vazio="Nenhum plano de ação pendente para você." colunaDias="Dias em atraso" />
                </Secao>
                <Secao valor="controle-loss" titulo="Controle de Loss" total={loss.length} ultimo>
                  <ListaLoss itens={loss} />
                </Secao>
              </Accordion>
            </Grupo>

            <Grupo titulo="RQ-00-13 - SM e EL" totais={[sm.length, planoSM.length]}>
              <Accordion type="multiple" className="rounded-lg border bg-card [&>div:last-child]:border-b-0">
                <Secao valor="analise-sm" titulo="Análise" total={sm.length}>
                  <ListaNC itens={sm} rotulo="SM" vazio="Nenhuma análise de SM pendente para você." comFicha={false} />
                </Secao>
                <Secao valor="plano-acao-sm" titulo="Plano de Ação" total={planoSM.length} ultimo>
                  <ListaNC itens={planoSM} rotulo="SM" vazio="Nenhum plano de ação de SM pendente para você." colunaDias="Dias em atraso" comFicha={false} />
                </Secao>
              </Accordion>
            </Grupo>
          </>
        )}
        <PendenciasGestaoPessoas modo={modo} qualidadeVazia={q.isSuccess && !q.isFetching && !q.data.erro && !temPendencias(analise.length, maior.length, plano.length, sm.length, planoSM.length, nps.length, revisoes.length, loss.length, aprovacoesFerias.length)} />
      </div>
    </>
  );
}

function PendenciasGestaoPessoas({ qualidadeVazia, modo }: { qualidadeVazia: boolean; modo: Modo }) {
  const buscar = useServerFn(minhasPendenciasPessoas);
  const me = useCurrentUser();
  const q = useQuery({ queryKey: [...pendenciasPessoasKey, me.data?.id], queryFn: () => buscar(), enabled: !!me.data?.id, staleTime: 60_000 });
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (q.error) return <p className="rounded-lg border border-destructive/40 bg-card p-4 text-sm text-destructive">{q.error.message}</p>;
  const tipos = Object.keys(LISTAS_PESSOAS) as TipoPendenciaPessoas[];
  const listas = modo === "proprias" ? q.data?.listas : q.data?.liderados;
  const visiveis = tipos.filter(tipo => temPendencias(listas?.[tipo]?.length ?? 0));
  return <>
    {qualidadeVazia && q.isSuccess && !q.isFetching && !tipos.some(tipo => q.data.erros[tipo]) && visiveis.length === 0 && <p role="status" className="py-12 text-center text-sm text-muted-foreground">{modo === "proprias" ? "Você não tem pendências no momento." : "Seus liderados não têm pendências no momento."}</p>}
    {tipos.filter(tipo => q.data?.erros[tipo]).map(tipo => <p key={tipo} role="alert" className="py-4 text-sm text-destructive">{LISTAS_PESSOAS[tipo].titulo}: {q.data?.erros[tipo]}</p>)}
    {visiveis.length > 0 && <Accordion type="multiple" className="rounded-lg border bg-card">
      {visiveis.map((tipo, indice) => <Secao key={tipo} valor={tipo} titulo={LISTAS_PESSOAS[tipo].titulo} total={listas?.[tipo]?.length ?? 0} ultimo={indice === visiveis.length - 1}>
        <ListaPessoas tipo={tipo} itens={listas?.[tipo] ?? []} />
      </Secao>)}
    </Accordion>}
  </>;
}

function ListaPessoas({ tipo, itens }: { tipo: TipoPendenciaPessoas; itens: PendenciaPessoas[] }) {
  const { itens: ordenados, ordenacao, alternar } = useOrdenacaoTabela(itens, {
    nome: (p) => p.nome,
    nc: (p) => p.nc,
    detalhe: (p) => p.detalhe,
    status: (p) => p.status,
    data: (p) => p.data,
    prazo: (p) => p.prazo,
    dias: (p) => p.dias,
    gestor: (p) => p.gestor,
    responsavel: (p) => p.responsavel,
  });
  if (!itens.length) return <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma pendência para você.</p>;
  const rq = tipo === "rq0244" || tipo === "rq0216";
  const data = (valor: string) => {
    const d = new Date(valor);
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "-";
  };
  const detalhe = tipo === "experiencia" ? "Ciclo Experiência" : tipo === "anexos" ? "Turma" : tipo === "rq0244" ? "Treinamento para" : tipo === "feedback" ? "Classificação" : "Status da aprovação";
  return <div className="overflow-x-auto"><table className="w-full text-sm">
    <thead className="text-left text-xs uppercase text-muted-foreground"><tr>
      <ThOrdenavel coluna="nome" ordenacao={ordenacao} onOrdenar={alternar}>{tipo === "agendamento" || tipo === "anexos" ? "Treinamento" : "Profissional"}</ThOrdenavel>
      {tipo === "feedback" && <ThOrdenavel coluna="nc" ordenacao={ordenacao} onOrdenar={alternar}>NC</ThOrdenavel>}
      {tipo !== "rq0216" && <ThOrdenavel coluna="detalhe" ordenacao={ordenacao} onOrdenar={alternar}>{detalhe}</ThOrdenavel>}
      <ThOrdenavel coluna="status" ordenacao={ordenacao} onOrdenar={alternar}>Status</ThOrdenavel>
      <ThOrdenavel coluna="data" ordenacao={ordenacao} onOrdenar={alternar}>{rq ? "Admissão" : tipo === "experiencia" ? "Data do agendamento" : tipo === "feedback" ? "Data do feedback" : "Data do treinamento"}</ThOrdenavel>
      {rq && <><ThOrdenavel coluna="prazo" ordenacao={ordenacao} onOrdenar={alternar}>Prazo</ThOrdenavel><ThOrdenavel coluna="dias" ordenacao={ordenacao} onOrdenar={alternar}>Dias para finalizar</ThOrdenavel></>}
      {tipo === "experiencia" && <ThOrdenavel coluna="gestor" ordenacao={ordenacao} onOrdenar={alternar}>Gestor Responsável</ThOrdenavel>}
      {tipo !== "rq0216" && <ThOrdenavel coluna="responsavel" ordenacao={ordenacao} onOrdenar={alternar}>{tipo === "feedback" ? "Autor" : "Responsável"}</ThOrdenavel>}
      <th className="py-2"><span className="sr-only">Link para o item</span></th>
      {tipo === "feedback" && <th className="py-2"><span className="sr-only">Link da NC</span></th>}
    </tr></thead><tbody>{ordenados.map(p => <tr key={p.id} className="border-t">
      <td className="py-2 pr-4 font-semibold text-foreground">{p.nome}</td>
      {tipo === "feedback" && <td className="py-2 pr-4">{p.nc ?? "-"}</td>}
      {tipo !== "rq0216" && <td className="py-2 pr-4">{p.detalhe}</td>}
      <td className="py-2 pr-4">{p.status}</td><td className="py-2 pr-4 whitespace-nowrap">{data(p.data)}</td>
      {rq && <><td className="py-2 pr-4 whitespace-nowrap">{data(p.prazo)}</td><td className={`py-2 pr-4 ${p.dias !== null && p.dias < 0 ? "font-semibold text-destructive" : "text-foreground"}`}>{p.dias ?? "-"}</td></>}
      {tipo === "experiencia" && <td className="py-2 pr-4">{p.gestor}</td>}
      {tipo !== "rq0216" && <td className="py-2 pr-4">{p.responsavel}</td>}
      <td className="py-2 text-right"><a href={p.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Link para o item <ExternalLink className="h-3.5 w-3.5 shrink-0" /></a></td>
      {tipo === "feedback" && <td className="py-2 pl-4 text-right whitespace-nowrap">{p.linkNc ? <a href={p.linkNc} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Link da NC <ExternalLink className="h-3.5 w-3.5 shrink-0" /></a> : "-"}</td>}
    </tr>)}</tbody>
  </table></div>;
}

function Grupo({ titulo, totais, children }: { titulo: string; totais: number[]; children?: React.ReactNode }) {
  if (!temPendencias(...totais)) return null;
  return (
    <section className="space-y-2">
      <h2 className="uppercase-tracked px-1 text-primary">{titulo}</h2>
      {children}
    </section>
  );
}

function Secao({ valor, titulo, total, ultimo, children }: { valor: string; titulo: string; total: number; ultimo?: boolean; children: React.ReactNode }) {
  if (!temPendencias(total)) return null;
  return (
    <AccordionItem value={valor} className={ultimo ? "border-b-0" : undefined}>
      <AccordionTrigger className="px-5 text-base font-semibold text-foreground hover:no-underline">
        <span className="flex items-center gap-2">{titulo} <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{total}</span></span>
      </AccordionTrigger>
      <AccordionContent className="px-5">{children}</AccordionContent>
    </AccordionItem>
  );
}

function ListaRevisoes({ itens }: { itens: PendenciaRevisao[] }) {
  const { itens: ordenados, ordenacao, alternar } = useOrdenacaoTabela(itens, {
    documento: (p) => p.documento,
    descricao: (p) => p.descricao,
    revisao: (p) => p.revisao,
    statusAnalise: (p) => p.statusAnalise,
    diasAtrasoAnalise: (p) => p.diasAtrasoAnalise,
    responsavel: (p) => p.responsavel,
  });
  if (!itens.length) return <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma revisão de documento pendente para você.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-muted-foreground">
          <tr>
            <ThOrdenavel coluna="documento" ordenacao={ordenacao} onOrdenar={alternar}>Código do documento</ThOrdenavel>
            <ThOrdenavel coluna="descricao" ordenacao={ordenacao} onOrdenar={alternar}>Descrição</ThOrdenavel>
            <ThOrdenavel coluna="revisao" ordenacao={ordenacao} onOrdenar={alternar}>Nº da revisão</ThOrdenavel>
            <ThOrdenavel coluna="statusAnalise" ordenacao={ordenacao} onOrdenar={alternar}>Status da análise</ThOrdenavel>
            <ThOrdenavel coluna="diasAtrasoAnalise" ordenacao={ordenacao} onOrdenar={alternar}>Dias em atraso</ThOrdenavel>
            <ThOrdenavel coluna="responsavel" ordenacao={ordenacao} onOrdenar={alternar}>Responsável</ThOrdenavel>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>{ordenados.map((p) => (
          <tr key={p.id} className="border-t">
            <td className="py-2 pr-4 font-semibold text-foreground">{p.documento}</td>
            <td className="py-2 pr-4">{p.descricao}</td>
            <td className="py-2 pr-4">{p.revisao}</td>
            <td className="py-2 pr-4"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.statusAnalise === "Vencido" ? "bg-destructive/10 text-destructive" : p.statusAnalise === "A vencer" ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground"}`}>{p.statusAnalise}</span></td>
            <td className="py-2 pr-4">{p.diasAtrasoAnalise}</td>
            <td className="py-2 pr-4">{p.responsavel}</td>
            <td className="py-2 text-right"><a href={p.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Link para o item <ExternalLink className="h-3.5 w-3.5" /></a></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

const reais = (v: number | null) => v === null ? "-" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (v: string | null) => {
  const d = v ? new Date(v) : null;
  return d && Number.isFinite(d.getTime()) ? d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "-";
};

/** Colunas da visualização de Controle de Loss informadas pela Qualidade. */
function ListaLoss({ itens }: { itens: PendenciaLoss[] }) {
  if (!itens.length) return <p className="py-4 text-center text-sm text-muted-foreground">Nenhum controle de loss pendente para você.</p>;
  return (
    <div className="overflow-x-auto pb-2">
      <table className="w-full text-sm" aria-label="Controle de Loss">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th scope="col" className="px-3 py-2">Status</th>
            <th scope="col" className="px-3 py-2">Abrir NC</th>
            <th scope="col" className="px-3 py-2">Data de abertura</th>
            <th scope="col" className="px-3 py-2">Responsável</th>
            <th scope="col" className="px-3 py-2">Loss informado na NC</th>
            <th scope="col" className="px-3 py-2">Valor do loss</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((p) => (
            <tr key={p.id} className="border-b last:border-b-0">
              <td className="px-3 py-3"><span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">{p.status}</span></td>
              <td className="px-3 py-3">
                {p.linkNc ? <a href={p.linkNc} target="_blank" rel="noopener noreferrer" aria-label={`Abrir NC ${p.nc}`} className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-primary hover:underline">NC {p.nc} <ExternalLink className="h-3.5 w-3.5 shrink-0" /></a> : <span>NC {p.nc}</span>}
              </td>
              <td className="whitespace-nowrap px-3 py-3">{dataHora(p.dataAbertura)}</td>
              <td className="px-3 py-3">{p.responsavel || "-"}</td>
              <td className="px-3 py-3">{p.lossInformado || "-"}</td>
              <td className="whitespace-nowrap px-3 py-3">{reais(p.valorLossBRL)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListaNPS({ itens }: { itens: PendenciaNPS[] }) {
  const { itens: ordenados, ordenacao, alternar } = useOrdenacaoTabela(itens, {
    cliente: (p) => p.cliente,
    processo: (p) => p.processo,
    nota: (p) => p.nota,
    status: (p) => p.status,
  });
  if (itens.length === 0) return <p className="py-4 text-center text-sm text-muted-foreground">Nenhuma satisfação do cliente pendente para você.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-muted-foreground">
          <tr>
            <ThOrdenavel coluna="cliente" ordenacao={ordenacao} onOrdenar={alternar}>Cliente</ThOrdenavel>
            <ThOrdenavel coluna="processo" ordenacao={ordenacao} onOrdenar={alternar}>Processo</ThOrdenavel>
            <ThOrdenavel coluna="nota" ordenacao={ordenacao} onOrdenar={alternar}>Nota</ThOrdenavel>
            <ThOrdenavel coluna="status" ordenacao={ordenacao} onOrdenar={alternar}>Status</ThOrdenavel>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {ordenados.map((p) => (
            <tr key={p.id} className="border-t">
              <td className="py-2 pr-4 font-semibold text-foreground">{p.cliente}</td>
              <td className="py-2 pr-4">{p.processo}</td>
              <td className="py-2 pr-4">{p.nota ?? "-"}</td>
              <td className="py-2 pr-4"><span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-secondary-foreground">{p.status}</span></td>
              <td className="py-2 text-right">
                <a href={p.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Link para o item <ExternalLink className="h-3.5 w-3.5" /></a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CampoFicha({ rotulo, valor }: { rotulo: string; valor: string }) {
  if (!campoNcPreenchido(valor)) return null;
  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-secondary">{rotulo}</dt>
      <dd className="mt-0.5 text-sm text-foreground">{valor}</dd>
    </div>
  );
}

function BlocoFicha({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-muted/20 p-3">
      <h3 className="mb-2 text-sm font-semibold text-[#470C1F]">{titulo}</h3>
      {children}
    </section>
  );
}

function CaixaTextoFicha({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  if (!campoNcPreenchido(valor)) return null;
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary">{rotulo}</p>
      <p className={`mt-1 whitespace-pre-wrap rounded-md border px-3 py-2 text-sm leading-relaxed text-foreground ${destaque ? "border-secondary/30 bg-card" : "border-border bg-card"}`}>{valor}</p>
    </div>
  );
}

function FichaNC({ detalhe }: { detalhe: DetalheNC }) {
  const bloco1 = [detalhe.referenciasInternas, detalhe.origem, detalhe.departamentoResponsavel, detalhe.responsavelPreenchimento, detalhe.profissionalResponsavel, detalhe.profissionalForaDoQuadro].some(campoNcPreenchido);
  const bloco2 = [detalhe.cliente, detalhe.reclamacaoCliente, detalhe.tipoFornecedor, detalhe.nomeFornecedor, detalhe.valorLoss, detalhe.ajusteFinanceiro].some(campoNcPreenchido);
  const bloco3 = [detalhe.detalhamento, detalhe.acoesImediatas].some(campoNcPreenchido);
  if (!bloco1 && !bloco2 && !bloco3) return <p className="text-sm text-muted-foreground">Esta NC não tem dados complementares preenchidos.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {bloco1 && (
        <BlocoFicha titulo="Identificação e Equipe">
          {campoNcPreenchido(detalhe.numero) && <p className="mb-2 text-sm font-semibold text-[#470C1F]">NC {detalhe.numero}</p>}
          <dl className="grid gap-2">
            <CampoFicha rotulo="Referência interna" valor={detalhe.referenciasInternas} />
            <CampoFicha rotulo="Origem da ocorrência" valor={detalhe.origem} />
            <CampoFicha rotulo="Departamento responsável" valor={detalhe.departamentoResponsavel} />
            <CampoFicha rotulo="Responsável pelo preenchimento" valor={detalhe.responsavelPreenchimento} />
            <CampoFicha rotulo="Profissional responsável" valor={detalhe.profissionalResponsavel} />
            <CampoFicha rotulo="Profissional que não faz mais parte do quadro" valor={detalhe.profissionalForaDoQuadro} />
          </dl>
        </BlocoFicha>
      )}
      {bloco2 && (
        <BlocoFicha titulo="Cliente, Fornecedor e Impacto">
          <dl className="grid gap-2">
            <CampoFicha rotulo="Cliente" valor={detalhe.cliente} />
            <CampoFicha rotulo="Reclamação de cliente" valor={detalhe.reclamacaoCliente} />
            <CampoFicha rotulo="Tipo de fornecedor" valor={detalhe.tipoFornecedor} />
            <CampoFicha rotulo="Nome do fornecedor" valor={detalhe.nomeFornecedor} />
            <CampoFicha rotulo="Valor do loss" valor={detalhe.valorLoss} />
            <CampoFicha rotulo="Ajuste financeiro" valor={detalhe.ajusteFinanceiro} />
          </dl>
        </BlocoFicha>
      )}
      {bloco3 && (
        <div className="md:col-span-2">
          <BlocoFicha titulo="Ocorrência e Solução">
            <div className="grid gap-3">
              <CaixaTextoFicha rotulo="Detalhamento do ocorrido" valor={detalhe.detalhamento} />
              <CaixaTextoFicha rotulo="Ações imediatas tomadas" valor={detalhe.acoesImediatas} destaque />
            </div>
          </BlocoFicha>
        </div>
      )}
    </div>
  );
}

function LinhaFichaNC({ pendencia, colunas }: { pendencia: PendenciaNC; colunas: number }) {
  const buscar = useServerFn(detalhesNC);
  const q = useQuery({
    queryKey: ["detalhe-nc", pendencia.ncLookupId || pendencia.nc],
    queryFn: () => buscar({ data: pendencia.ncLookupId ? { ncLookupId: pendencia.ncLookupId } : { numero: pendencia.nc } }),
    enabled: !!(pendencia.ncLookupId || (pendencia.nc && pendencia.nc !== "-")),
    staleTime: 5 * 60_000,
  });
  return (
    <tr className="border-t-0">
      <td colSpan={colunas} className="bg-muted/10 px-3 pb-3 pt-0">
        <div className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-300 ease-out">
          <div className="overflow-hidden animate-in fade-in slide-in-from-top-1 duration-300">
            {q.isLoading && <p className="py-3 text-sm text-muted-foreground">Carregando a ficha da NC…</p>}
            {q.error && <p role="alert" className="py-3 text-sm text-destructive">{q.error.message}</p>}
            {q.data && <FichaNC detalhe={q.data} />}
          </div>
        </div>
      </td>
    </tr>
  );
}

export function ListaNC({ itens, vazio = "Nenhuma análise de NC pendente para você.", colunaDias = "Nº de dias sem responder", rotulo = "NC", comFicha = true }: { itens: PendenciaNC[]; vazio?: string; colunaDias?: string; rotulo?: string; comFicha?: boolean }) {
  const { itens: ordenados, ordenacao, alternar } = useOrdenacaoTabela(itens, {
    nc: (p) => p.nc,
    status: (p) => p.status,
    dias: (p) => p.diasSemResposta,
    responsavel: (p) => p.responsavel,
  });
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (itens.length === 0) return <p className="py-4 text-center text-sm text-muted-foreground">{vazio}</p>;
  const colunas = comFicha ? 6 : 5;
  const alternarLinha = (id: string) => setExpandedId((atual) => (atual === id ? null : id));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase text-muted-foreground">
          <tr>
            {comFicha && <th className="w-8 py-2"><span className="sr-only">Expandir ficha</span></th>}
            <ThOrdenavel coluna="nc" ordenacao={ordenacao} onOrdenar={alternar}>{rotulo}</ThOrdenavel>
            <ThOrdenavel coluna="status" ordenacao={ordenacao} onOrdenar={alternar}>Status por tempo de resposta</ThOrdenavel>
            <ThOrdenavel coluna="dias" ordenacao={ordenacao} onOrdenar={alternar}>{colunaDias}</ThOrdenavel>
            <ThOrdenavel coluna="responsavel" ordenacao={ordenacao} onOrdenar={alternar}>Responsável</ThOrdenavel>
            <th className="py-2" />
          </tr>
        </thead>
        <tbody>
          {ordenados.map((p) => {
            const aberta = comFicha && expandedId === p.id;
            const podeExpandir = comFicha && !!(p.ncLookupId || (p.nc && p.nc !== "-"));
            return (
              <Fragment key={p.id}>
                <tr className={`border-t ${podeExpandir ? "cursor-pointer" : ""}`} onClick={podeExpandir ? () => alternarLinha(p.id) : undefined}>
                  {comFicha && (
                    <td className="py-2 pr-1">
                      {podeExpandir ? (
                        <button
                          type="button"
                          className="inline-flex size-7 items-center justify-center rounded-md text-[#470C1F] hover:bg-muted"
                          aria-expanded={aberta}
                          aria-label={aberta ? `Recolher ficha da NC ${p.nc}` : `Expandir ficha da NC ${p.nc}`}
                          onClick={(e) => { e.stopPropagation(); alternarLinha(p.id); }}
                        >
                          {aberta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      ) : null}
                    </td>
                  )}
                  <td className="py-2 pr-4 font-semibold text-[#470C1F]">{p.nc}</td>
                  <td className="py-2 pr-4">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.status === "Vencido" ? "bg-destructive/10 text-destructive" : p.status === "A vencer" ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground"}`}>{p.status}</span>
                  </td>
                  <td className="py-2 pr-4">{p.diasSemResposta}</td>
                  <td className="py-2 pr-4">{p.responsavel}</td>
                  <td className="py-2 text-right">
                    <a href={p.link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">Link para o item <ExternalLink className="h-3.5 w-3.5" /></a>
                  </td>
                </tr>
                {aberta && <LinhaFichaNC pendencia={p} colunas={colunas} />}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
