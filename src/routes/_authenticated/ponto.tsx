import { useMemo, useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Clock, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MeuPontoPainel } from "@/components/portal/MeuPontoPainel";
import { currentUserQuery, useCurrentUser } from "@/hooks/useAuth";
import { consultarBatidasLideradoPonto } from "@/lib/ponto-consulta.functions";
import { cargoLiderancaPontoQuery, escopoPontoQuery, meuPontoQuery } from "@/lib/ponto-consulta-query";
import type { BatidaConsultaPonto, ResultadoConsultaBatidasPonto } from "@/lib/ponto-consulta.rules";
import { deveCarregarEscopoPontoLiderados } from "@/lib/ponto-proprio-acesso";

export const Route = createFileRoute("/_authenticated/ponto")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    if (!me?.isAdmin) throw redirect({ to: "/" });
  },
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(meuPontoQuery());
    const me = await context.queryClient.ensureQueryData(currentUserQuery);
    const temCargoLideranca = me?.id
      ? await context.queryClient.ensureQueryData(cargoLiderancaPontoQuery(me.id))
      : false;
    if (deveCarregarEscopoPontoLiderados(!!me?.can("ponto.liderados"), temCargoLideranca)) {
      await context.queryClient.ensureQueryData(escopoPontoQuery);
    }
  },
  pendingComponent: () => (
    <p className="p-8 text-sm text-muted-foreground">Carregando consulta de ponto…</p>
  ),
  head: () => ({
    meta: [
      { title: "Consulta de Ponto | Portal do Profissional Cronos" },
      {
        name: "description",
        content: "Consulta do próprio ponto e, quando autorizado, dos registros dos liderados.",
      },
      { property: "og:title", content: "Consulta de Ponto | Portal do Profissional Cronos" },
      {
        property: "og:description",
        content: "Expediente do profissional autenticado e consulta da equipe, quando autorizada.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PontoPage,
});

function hojeBrasil(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

function primeiroDiaMesBrasil(): string {
  const hoje = hojeBrasil();
  return `${hoje.slice(0, 8)}01`;
}

function formatarDataCivil(data: string | null): string {
  if (!data) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(data)) return data.split("-").reverse().join("/");
  return data;
}

function formatarHoraIso(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleTimeString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function rotuloStatus(status: string | null): string {
  if (!status) return "—";
  const mapa: Record<string, string> = {
    APPROVED: "Aprovado",
    PENDING: "Pendente",
    REJECTED: "Rejeitado",
    REPROVED: "Reprovado",
    CANCELLED: "Cancelado",
  };
  return mapa[status] ?? status;
}

function PontoPage() {
  const me = useCurrentUser();
  const cargoLideranca = useQuery(cargoLiderancaPontoQuery(me.data?.id));
  const podeLiderados = deveCarregarEscopoPontoLiderados(
    !!me.data?.can("ponto.liderados"),
    cargoLideranca.data === true,
  );
  const [dataMeuPonto, setDataMeuPonto] = useState(hojeBrasil);
  const meuPonto = useQuery(meuPontoQuery(dataMeuPonto));

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8">
      <header className="mb-6">
        <h1 className="text-3xl font-bold text-foreground">Consulta de Ponto</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {podeLiderados
            ? "Acompanhe o seu expediente e consulte o ponto dos liderados."
            : "Acompanhe o seu expediente."}
        </p>
      </header>

      <section aria-labelledby="titulo-meu-ponto" className="mb-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="titulo-meu-ponto" className="text-xl font-semibold text-foreground">
              Meu ponto
            </h2>
            <p className="text-sm text-muted-foreground">
              Batidas do dia, situação do expediente e previsão de saída.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="data-meu-ponto">Dia</Label>
              <Input
                id="data-meu-ponto"
                type="date"
                value={dataMeuPonto}
                max={hojeBrasil()}
                onChange={(e) => setDataMeuPonto(e.target.value || hojeBrasil())}
              />
            </div>
            <Button
              variant="outline"
              size="icon"
              title="Atualizar meu ponto"
              aria-label="Atualizar meu ponto"
              disabled={meuPonto.isFetching}
              onClick={() => {
                void meuPonto.refetch();
              }}
            >
              <RefreshCw className={meuPonto.isFetching ? "animate-spin" : ""} />
            </Button>
          </div>
        </div>
        <MeuPontoPainel
          resultado={meuPonto.data ?? null}
          carregando={meuPonto.isPending}
          erro={meuPonto.error instanceof Error ? meuPonto.error.message : null}
        />
      </section>

      {podeLiderados ? <PontoLiderados /> : null}
    </main>
  );
}

function PontoLiderados() {
  const escopo = useSuspenseQuery(escopoPontoQuery);
  const consultarFn = useServerFn(consultarBatidasLideradoPonto);

  const consultaveis = useMemo(
    () => escopo.data.profissionais.filter((p) => p.podeConsultar),
    [escopo.data.profissionais],
  );

  const [email, setEmail] = useState("");
  const [dataInicio, setDataInicio] = useState(primeiroDiaMesBrasil);
  const [dataFim, setDataFim] = useState(hojeBrasil);
  const [resultado, setResultado] = useState<ResultadoConsultaBatidasPonto | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  const consulta = useMutation({
    mutationFn: (payload: { email: string; dataInicio: string; dataFim: string }) =>
      consultarFn({ data: payload }),
    onSuccess: (r) => {
      setResultado(r);
      setErroLocal(r.erro);
    },
    onError: (e) => {
      setResultado(null);
      setErroLocal(
        e instanceof Error ? e.message : "Não foi possível consultar o ponto. Tente novamente.",
      );
    },
  });

  function consultar(e: React.FormEvent) {
    e.preventDefault();
    setErroLocal(null);
    if (!email) {
      setErroLocal("Selecione um profissional da sua equipe.");
      return;
    }
    if (!dataInicio || !dataFim) {
      setErroLocal("Informe o período de consulta.");
      return;
    }
    consulta.mutate({ email, dataInicio, dataFim });
  }

  const semEquipe = !escopo.data.temLiderados;
  const semConsultaveis = escopo.data.temLiderados && consultaveis.length === 0;

  return (
    <section aria-labelledby="titulo-ponto-liderados">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 id="titulo-ponto-liderados" className="text-xl font-semibold text-foreground">
            Ponto dos liderados
          </h2>
          <p className="text-sm text-muted-foreground">
            Consulte os registros de ponto dos profissionais da sua equipe no período informado.
          </p>
        </div>
        <Button
          variant="outline"
          size="icon"
          title="Atualizar equipe"
          aria-label="Atualizar equipe"
          disabled={escopo.isFetching}
          onClick={() => {
            void escopo.refetch();
            setResultado(null);
            setErroLocal(null);
          }}
        >
          <RefreshCw className={escopo.isFetching ? "animate-spin" : ""} />
        </Button>
      </div>

      {escopo.data.erro ? (
        <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">
          {escopo.data.erro}
        </p>
      ) : semEquipe ? (
        <div className="py-12 text-center text-muted-foreground">
          <Clock className="mx-auto mb-3 h-8 w-8" />
          <p className="text-sm">Você não possui liderados na hierarquia atual.</p>
        </div>
      ) : semConsultaveis ? (
        <div className="py-12 text-center text-muted-foreground">
          <Clock className="mx-auto mb-3 h-8 w-8" />
          <p className="text-sm">
            Há liderados na sua equipe, mas nenhum participa do controle de ponto com cadastro
            elegível no momento.
          </p>
        </div>
      ) : (
        <>
          <form
            onSubmit={consultar}
            className="mb-8 grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-2">
              <Label htmlFor="profissional-ponto">Profissional</Label>
              <select
                id="profissional-ponto"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setResultado(null);
                  setErroLocal(null);
                }}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
              >
                <option value="">Selecione…</option>
                {consultaveis.map((p) => (
                  <option key={p.email} value={p.email}>
                    {p.nome ? `${p.nome} (${p.email})` : p.email}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inicio-ponto">Data inicial</Label>
              <Input
                id="inicio-ponto"
                type="date"
                required
                value={dataInicio}
                max={dataFim || undefined}
                onChange={(e) => {
                  setDataInicio(e.target.value);
                  setResultado(null);
                  setErroLocal(null);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fim-ponto">Data final</Label>
              <Input
                id="fim-ponto"
                type="date"
                required
                value={dataFim}
                min={dataInicio || undefined}
                max={hojeBrasil()}
                onChange={(e) => {
                  setDataFim(e.target.value);
                  setResultado(null);
                  setErroLocal(null);
                }}
              />
            </div>
            <div className="flex items-end sm:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={consulta.isPending || !email}>
                <Search className="h-4 w-4" />
                {consulta.isPending ? "Consultando…" : "Consultar"}
              </Button>
            </div>
          </form>

          {(erroLocal || resultado?.erro) && (
            <p role="alert" className="mb-4 border-l-2 border-destructive p-4 text-sm text-destructive">
              {erroLocal || resultado?.erro}
            </p>
          )}

          {resultado && !resultado.erro && (
            <ListaBatidas
              batidas={resultado.batidas}
              truncado={resultado.truncado}
              email={resultado.email}
              dataInicio={resultado.dataInicio}
              dataFim={resultado.dataFim}
            />
          )}
        </>
      )}
    </section>
  );
}

function ListaBatidas({
  batidas,
  truncado,
  email,
  dataInicio,
  dataFim,
}: {
  batidas: BatidaConsultaPonto[];
  truncado: boolean;
  email: string;
  dataInicio: string;
  dataFim: string;
}) {
  return (
    <section aria-labelledby="titulo-batidas">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="titulo-batidas" className="text-lg font-semibold text-foreground">
            Registros de ponto
          </h2>
          <p className="text-xs text-muted-foreground">
            {email} · {formatarDataCivil(dataInicio)} a {formatarDataCivil(dataFim)}
          </p>
        </div>
        <span className="text-sm text-muted-foreground">
          {batidas.length} {batidas.length === 1 ? "registro" : "registros"}
        </span>
      </div>

      {truncado && (
        <p role="status" className="mb-4 border-l-2 border-amber-500 p-3 text-sm text-muted-foreground">
          A consulta retornou o limite máximo de páginas. Refine o período para ver todos os
          registros.
        </p>
      )}

      {batidas.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          <Clock className="mx-auto mb-3 h-8 w-8" />
          <p className="text-sm">Nenhum registro de ponto neste período.</p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Entrada</TableHead>
              <TableHead>Saída</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Nome</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {batidas.map((b, i) => (
              <TableRow key={b.id ?? `${b.date}-${b.entradaIso}-${i}`}>
                <TableCell className="whitespace-nowrap">{formatarDataCivil(b.date)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatarHoraIso(b.entradaIso)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatarHoraIso(b.saidaIso)}</TableCell>
                <TableCell className="whitespace-nowrap">{rotuloStatus(b.status)}</TableCell>
                <TableCell className="min-w-40">{b.nome ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </section>
  );
}
