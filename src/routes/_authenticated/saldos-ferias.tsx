import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarDays, RefreshCw } from "lucide-react";
import { feriasEmpresa, feriasLiderados } from "@/lib/saldo-ferias.functions";
import { acompanhamentoFeriasQuery, pendenciasFeriasQuery } from "@/lib/ferias-solicitacoes-query";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FeriasDosLiderados } from "@/components/ferias-liderados";
import { FeriasDaEmpresa } from "@/components/ferias-empresa";
import { SolicitacoesParaAprovar } from "@/components/ferias-aprovacao";
import { AcompanhamentoSolicitacoes } from "@/components/ferias-acompanhamento";

const lideradosQuery = queryOptions({ queryKey: ["ferias-liderados"], queryFn: () => feriasLiderados(), staleTime: 60_000 });
const empresaQuery = queryOptions({ queryKey: ["ferias-empresa"], queryFn: () => feriasEmpresa(), staleTime: 60_000 });

export const Route = createFileRoute("/_authenticated/saldos-ferias")({
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(lideradosQuery),
    context.queryClient.ensureQueryData(empresaQuery),
    context.queryClient.prefetchQuery(pendenciasFeriasQuery),
    context.queryClient.prefetchQuery(acompanhamentoFeriasQuery),
  ]),
  pendingComponent: () => <p className="p-8 text-sm text-muted-foreground">Carregando os saldos de férias…</p>,
  head: () => ({ meta: [
    { title: "Saldos de férias | Portal do Profissional Cronos" },
    { name: "description", content: "Consulte os saldos de férias da equipe ou da empresa e acompanhe as solicitações." },
    { property: "og:title", content: "Saldos de férias | Portal do Profissional Cronos" },
    { property: "og:description", content: "Saldos de férias da equipe, da empresa e acompanhamento das solicitações." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SaldosFeriasPage,
});

const aba = "min-h-12 whitespace-normal rounded-none border-b-2 border-transparent px-4 data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none";

function SaldosFeriasPage() {
  const equipe = useSuspenseQuery(lideradosQuery);
  const empresa = useSuspenseQuery(empresaQuery);
  const aprovacoes = useQuery(pendenciasFeriasQuery);
  const acompanhamento = useQuery(acompanhamentoFeriasQuery);
  const paraAprovar = aprovacoes.data ?? [];
  const mostrarLiderados = equipe.data.temLiderados || paraAprovar.length > 0;
  const mostrarEmpresa = empresa.data.permitido;
  const mostrarAcompanhamento = acompanhamento.data?.permitido === true;
  const carregando = equipe.isFetching || empresa.isFetching || aprovacoes.isFetching || acompanhamento.isFetching;
  const abaInicial = mostrarLiderados ? "liderados" : mostrarEmpresa ? "empresa" : "acompanhamento";

  if (!mostrarLiderados && !mostrarEmpresa && !mostrarAcompanhamento && !aprovacoes.isLoading && !acompanhamento.isLoading) {
    return <main className="mx-auto w-full max-w-6xl px-2 py-8 sm:px-4 sm:py-10">
      <p role="alert" className="text-sm text-muted-foreground">Você não tem acesso aos saldos de férias da equipe ou da empresa.</p>
    </main>;
  }

  return <main className="mx-auto w-full max-w-6xl px-2 py-8 sm:px-4 sm:py-10">
    <header className="mb-8 flex items-start justify-between gap-4">
      <div className="flex min-w-0 items-center gap-5">
        <CalendarDays className="hidden size-16 shrink-0 text-primary sm:block" strokeWidth={1.6} aria-hidden="true" />
        <div className="min-w-0 border-l-2 border-primary pl-5">
          <h1 className="font-bold text-foreground">Saldos de férias</h1>
          <p className="mt-2 text-sm text-muted-foreground">Consulte os saldos da equipe ou da empresa e acompanhe as solicitações de férias.</p>
        </div>
      </div>
      <Button variant="outline" size="icon" className="shrink-0" title="Atualizar" aria-label="Atualizar saldos" disabled={carregando} onClick={() => { void equipe.refetch(); void empresa.refetch(); void aprovacoes.refetch(); void acompanhamento.refetch(); }}>
        <RefreshCw className={carregando ? "animate-spin" : ""} />
      </Button>
    </header>

    <Tabs defaultValue={abaInicial}>
      <TabsList aria-label="Saldos de férias" className="mb-6 flex h-auto w-full justify-start gap-1 rounded-none border-b border-border bg-transparent p-0">
        {mostrarLiderados && <TabsTrigger value="liderados" className={aba}>Saldo de férias dos liderados{paraAprovar.length > 0 ? ` (${paraAprovar.length} para aprovar)` : ""}</TabsTrigger>}
        {mostrarEmpresa && <TabsTrigger value="empresa" className={aba}>Saldo de férias da empresa</TabsTrigger>}
        {mostrarAcompanhamento && <TabsTrigger value="acompanhamento" className={aba}>Acompanhamento de solicitações</TabsTrigger>}
      </TabsList>
      {mostrarLiderados && <TabsContent value="liderados">
        <section aria-labelledby="ferias-aprovar" className="mb-10">
          <h2 id="ferias-aprovar" className="mb-2 border-l-4 border-primary pl-2 text-lg font-bold text-foreground">Solicitações aguardando sua aprovação</h2>
          <div className="rounded-lg border border-border bg-card px-5"><SolicitacoesParaAprovar itens={paraAprovar} /></div>
        </section>
        {equipe.data.temLiderados && <FeriasDosLiderados dados={equipe.data} />}
      </TabsContent>}
      {mostrarEmpresa && <TabsContent value="empresa"><FeriasDaEmpresa dados={empresa.data} /></TabsContent>}
      {mostrarAcompanhamento && acompanhamento.data && <TabsContent value="acompanhamento"><AcompanhamentoSolicitacoes dados={acompanhamento.data} /></TabsContent>}
    </Tabs>
  </main>;
}
