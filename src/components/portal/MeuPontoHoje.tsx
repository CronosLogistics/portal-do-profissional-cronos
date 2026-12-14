import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { meuPontoQuery } from "@/lib/ponto-consulta-query";
import {
  expedienteEncerradoMeuPonto,
  formatarDuracaoMeuPonto,
  formatarHoraMeuPonto,
  horasTrabalhadasAoVivoMeuPonto,
  percentualJornadaMeuPonto,
  ROTULO_SITUACAO_MEU_PONTO,
  ROTULO_TIPO_MEU_PONTO,
  rotuloStatusMeuPonto,
  temBatidaPendenteOuAjuste,
  tempoRestanteExibidoMeuPonto,
  tomSituacaoMeuPonto,
} from "@/lib/ponto-proprio-exibicao";
import type { ResultadoMeuPonto } from "@/lib/ponto-proprio.rules";

const TOM_CLASSE = {
  andamento: "bg-success",
  intervalo: "bg-humor-calm",
  encerrado: "bg-muted-foreground",
  neutro: "bg-muted-foreground",
} as const;

export function MeuPontoHoje() {
  const consulta = useQuery({
    ...meuPontoQuery(),
    refetchOnWindowFocus: true,
  });
  const [agora, setAgora] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  if (consulta.isPending) return <MeuPontoHojeSkeleton />;

  const erro =
    consulta.error instanceof Error
      ? consulta.error.message
      : consulta.data?.erro ?? (consulta.isError ? "Não foi possível carregar o ponto de hoje." : null);

  if (erro || !consulta.data) {
    return (
      <Card className="w-full">
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 p-5">
          <h2 className="text-base font-semibold text-foreground">Meu ponto hoje</h2>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 pt-0">
          <p role="alert" className="text-sm text-destructive">
            Não foi possível carregar o ponto de hoje.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => void consulta.refetch()}>
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <MeuPontoHojeConteudo
      resultado={consulta.data}
      agora={agora}
      consultadoEm={consulta.dataUpdatedAt}
    />
  );
}

function MeuPontoHojeSkeleton() {
  return (
    <Card className="w-full" aria-busy="true" aria-label="Carregando meu ponto hoje">
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 p-5">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-4 w-40" />
      </CardHeader>
      <CardContent className="space-y-4 p-5 pt-0">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="space-y-3">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-2 w-full" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
        <Skeleton className="h-4 w-2/3" />
      </CardContent>
    </Card>
  );
}

function MeuPontoHojeConteudo({
  resultado,
  agora,
  consultadoEm,
}: {
  resultado: ResultadoMeuPonto;
  agora: number;
  consultadoEm: number;
}) {
  const encerrado = expedienteEncerradoMeuPonto(resultado.situacao);
  const restante = tempoRestanteExibidoMeuPonto(resultado, agora);
  const horas = horasTrabalhadasAoVivoMeuPonto(resultado, consultadoEm, agora);
  const percentual = percentualJornadaMeuPonto(horas, resultado.jornadaPrevistaMs, encerrado);
  const tom = tomSituacaoMeuPonto(resultado.situacao);
  const semBatida = resultado.elegivel && resultado.batidas.length === 0;
  const pendente = temBatidaPendenteOuAjuste(resultado.batidas);
  const tituloDestaque = encerrado ? "Total trabalhado hoje" : "Tempo restante";
  const valorDestaque = encerrado
    ? formatarDuracaoMeuPonto(horas)
    : resultado.previsaoDisponivel || resultado.situacao === "em_intervalo"
      ? formatarDuracaoMeuPonto(restante)
      : "—";

  return (
    <Card className="relative w-full overflow-hidden">
      <Link
        to="/ponto"
        className="absolute inset-0 z-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Ver detalhes do meu ponto"
      />
      <div className="pointer-events-none relative z-10">
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 p-5">
          <h2 className="text-base font-semibold text-foreground">Meu ponto hoje</h2>
          <p className="inline-flex items-center gap-2 text-sm text-foreground">
            <span className={`h-2.5 w-2.5 rounded-full ${TOM_CLASSE[tom]}`} aria-hidden="true" />
            {ROTULO_SITUACAO_MEU_PONTO[resultado.situacao]}
          </p>
        </CardHeader>
        <CardContent className="space-y-4 p-5 pt-0">
          {!resultado.elegivel ? (
            <p className="text-sm text-muted-foreground">
              {resultado.mensagemInelegibilidade ?? "Você não participa do controle de ponto."}
            </p>
          ) : semBatida ? (
            <div className="space-y-1">
              <p className="text-sm text-foreground">Nenhuma batida registrada hoje</p>
              <p className="text-sm text-muted-foreground">
                {resultado.jornadaPrevistaMs != null
                  ? `Jornada prevista: ${formatarDuracaoMeuPonto(resultado.jornadaPrevistaMs)}`
                  : resultado.motivoPrevisao ?? "Jornada prevista indisponível."}
              </p>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:items-end">
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">{tituloDestaque}</p>
                {!encerrado && (
                  <p className="text-xs text-muted-foreground">Calculado pela saída prevista</p>
                )}
                <p className="text-3xl font-semibold tracking-tight text-foreground">{valorDestaque}</p>
                <Progress
                  value={percentual}
                  aria-label="Progresso da jornada"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percentual}
                />
              </div>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Dado
                  titulo="Saída prevista"
                  detalhe="Horário original da escala"
                  valor={saidaPrevista(resultado)}
                />
                <Dado
                  titulo="Saída real"
                  detalhe="Ajustada pela primeira entrada"
                  valor={
                    resultado.saidaRealDisponivel
                      ? formatarHoraMeuPonto(resultado.saidaRealIso)
                      : "Indisponível"
                  }
                />
                <Dado titulo="Primeira entrada" valor={formatarHoraMeuPonto(resultado.primeiraEntradaIso)} />
                <Dado
                  titulo={
                    resultado.horasParciais || !resultado.horasDefinitivas
                      ? "Horas trabalhadas (parcial)"
                      : "Horas trabalhadas"
                  }
                  valor={formatarDuracaoMeuPonto(horas)}
                />
              </dl>
            </div>
          )}

          {resultado.batidas.length > 0 && (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {resultado.batidas.map((batida, indice) => (
                <li key={batida.id ?? `${batida.entradaIso}-${indice}`}>
                  {formatarHoraMeuPonto(batida.entradaIso)}
                  {batida.tipoEntrada
                    ? ` · ${ROTULO_TIPO_MEU_PONTO[batida.tipoEntrada] ?? batida.tipoEntrada}`
                    : ""}
                  {batida.status === "APPROVED" ? " ✓" : ` · ${rotuloStatusMeuPonto(batida.status)}`}
                  {batida.saidaIso
                    ? ` · ${formatarHoraMeuPonto(batida.saidaIso)}${
                        batida.tipoSaida
                          ? ` · ${ROTULO_TIPO_MEU_PONTO[batida.tipoSaida] ?? batida.tipoSaida}`
                          : ""
                      }`
                    : ""}
                </li>
              ))}
            </ul>
          )}

          {pendente && (
            <p className="pointer-events-auto text-sm text-muted-foreground">
              Há batida pendente de aprovação ou ajuste.{" "}
              <Link to="/pendencias" className="font-medium text-primary underline-offset-4 hover:underline">
                Ver em Pendências
              </Link>
            </p>
          )}

          <p className="inline-flex items-center gap-1 text-sm font-medium text-primary">
            Ver detalhes
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </p>
        </CardContent>
      </div>
    </Card>
  );
}

function Dado({
  titulo,
  valor,
  detalhe,
}: {
  titulo: string;
  valor: string;
  detalhe?: string;
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{titulo}</dt>
      <dd className="mt-1 text-sm font-medium text-foreground">{valor}</dd>
      {detalhe ? <p className="mt-1 text-xs text-muted-foreground">{detalhe}</p> : null}
    </div>
  );
}

function saidaPrevista(resultado: ResultadoMeuPonto): string {
  if (resultado.folga) return resultado.feriado ? "Feriado" : "Folga";
  if (resultado.previsaoDisponivel) return formatarHoraMeuPonto(resultado.previstoSaidaIso);
  return "—";
}
