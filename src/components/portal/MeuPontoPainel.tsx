import { useEffect, useMemo, useState } from "react";
import { Clock } from "lucide-react";
import {
  CODIGO_ESCALA_HISTORICA_INDISPONIVEL,
  MOTIVO_ESCALA_HISTORICA_INDISPONIVEL,
  type ResultadoMeuPonto,
} from "@/lib/ponto-proprio.rules";
import {
  formatarDuracaoMeuPonto,
  formatarHoraMeuPonto,
  ROTULO_SITUACAO_MEU_PONTO,
  ROTULO_TIPO_MEU_PONTO,
  rotuloStatusMeuPonto,
  tempoRestanteExibidoMeuPonto,
} from "@/lib/ponto-proprio-exibicao";

const ROTULO_TIPO_DETALHE: Record<string, string> = {
  ...ROTULO_TIPO_MEU_PONTO,
  entrada: "Primeira entrada",
  retorno: "Retorno do intervalo",
  saida_final: "Saída final",
  saida_registrada: "Saída registrada",
};

export function MeuPontoPainel({
  resultado,
  carregando,
  erro,
}: {
  resultado: ResultadoMeuPonto | null;
  carregando: boolean;
  erro: string | null;
}) {
  const [agora, setAgora] = useState(() => Date.now());
  const precisaTimer =
    !!resultado?.previsaoDisponivel &&
    !!resultado.previstoSaidaIso &&
    resultado.situacao !== "encerrado" &&
    resultado.situacao !== "inelegivel";
  const escalaHistoricaIndisponivel =
    resultado?.codigoPrevisao === CODIGO_ESCALA_HISTORICA_INDISPONIVEL;

  useEffect(() => {
    if (!precisaTimer) return;
    let ativo = true;
    setAgora(Date.now());
    const id = window.setInterval(() => {
      if (ativo) setAgora(Date.now());
    }, 30_000);
    return () => {
      ativo = false;
      window.clearInterval(id);
    };
  }, [precisaTimer, resultado?.previstoSaidaIso, resultado?.data, resultado?.situacao]);

  const restanteMs = useMemo(() => {
    if (!resultado) return null;
    return tempoRestanteExibidoMeuPonto(resultado, agora);
  }, [agora, resultado]);

  if (carregando) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Carregando seu ponto…
      </p>
    );
  }

  if (erro) {
    return (
      <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">
        {erro}
      </p>
    );
  }

  if (!resultado) {
    return (
      <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">
        Não foi possível consultar o próprio ponto. Tente novamente.
      </p>
    );
  }

  if (!resultado.elegivel) {
    return (
      <div className="rounded-lg border bg-card p-4">
        <p className="text-sm text-muted-foreground">
          {resultado.mensagemInelegibilidade ?? "Você não participa do controle de ponto."}
        </p>
      </div>
    );
  }

  if (resultado.erro || resultado.situacao === "erro") {
    return (
      <p role="alert" className="border-l-2 border-destructive p-4 text-sm text-destructive">
        {resultado.erro ?? "Não foi possível consultar o Tangerino. Tente novamente."}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Indicador titulo="Situação" valor={ROTULO_SITUACAO_MEU_PONTO[resultado.situacao]} />
        <Indicador titulo="Primeira entrada" valor={formatarHoraMeuPonto(resultado.primeiraEntradaIso)} />
        <Indicador titulo="Última batida" valor={formatarHoraMeuPonto(resultado.ultimaBatidaIso)} />
        <Indicador
          titulo="Saída prevista"
          detalhe="Horário original da escala"
          valor={
            escalaHistoricaIndisponivel
              ? "Sem escala histórica"
              : resultado.folga
                ? resultado.feriado
                  ? "Feriado"
                  : "Folga"
                : resultado.previsaoDisponivel
                  ? formatarHoraMeuPonto(resultado.previstoSaidaIso)
                  : "Escala indisponível"
          }
        />
        <Indicador
          titulo="Saída real"
          detalhe="Ajustada pela primeira entrada"
          valor={
            resultado.saidaRealDisponivel
              ? formatarHoraMeuPonto(resultado.saidaRealIso)
              : "Indisponível"
          }
        />
        <Indicador
          titulo="Tempo restante"
          detalhe="Calculado pela saída prevista"
          valor={
            resultado.situacao === "encerrado"
              ? "0h 00min"
              : resultado.previsaoDisponivel
                ? formatarDuracaoMeuPonto(restanteMs)
                : "—"
          }
        />
        <Indicador
          titulo={resultado.horasParciais || !resultado.horasDefinitivas ? "Horas trabalhadas (parcial)" : "Horas trabalhadas"}
          valor={formatarDuracaoMeuPonto(resultado.horasTrabalhadasMs)}
        />
      </div>

      {escalaHistoricaIndisponivel && (
        <p className="text-sm text-muted-foreground">
          {resultado.motivoPrevisao ?? MOTIVO_ESCALA_HISTORICA_INDISPONIVEL}
        </p>
      )}

      {!resultado.previsaoDisponivel &&
        !escalaHistoricaIndisponivel &&
        resultado.motivoPrevisao && (
          <p className="text-sm text-muted-foreground">{resultado.motivoPrevisao}</p>
        )}

      {!resultado.saidaRealDisponivel && resultado.motivoSaidaReal && !escalaHistoricaIndisponivel && (
        <p className="text-sm text-muted-foreground">{resultado.motivoSaidaReal}</p>
      )}

      {resultado.avisos.filter((aviso) => aviso !== resultado.motivoPrevisao).length > 0 && (
        <ul className="space-y-1 text-sm text-muted-foreground">
          {resultado.avisos
            .filter((aviso) => aviso !== resultado.motivoPrevisao)
            .map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
        </ul>
      )}

      {resultado.batidas.length === 0 ? (
        <div className="py-8 text-center text-muted-foreground">
          <Clock className="mx-auto mb-3 h-8 w-8" />
          <p className="text-sm">
            {resultado.situacao === "nao_iniciado"
              ? "Expediente ainda não iniciado."
              : "Nenhuma batida neste dia."}
          </p>
        </div>
      ) : (
        <ol className="space-y-2">
          {resultado.batidas.map((b, i) => (
            <li
              key={b.id ?? `${b.entradaIso}-${b.saidaIso}-${i}`}
              className="rounded-md border bg-card px-3 py-2 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {formatarHoraMeuPonto(b.entradaIso)}
                  {b.tipoEntrada ? ` · ${ROTULO_TIPO_DETALHE[b.tipoEntrada] ?? b.tipoEntrada}` : ""}
                </span>
                <span className="text-muted-foreground">{rotuloStatusMeuPonto(b.status)}</span>
              </div>
              <div className="mt-1 text-muted-foreground">
                {b.saidaIso
                  ? `${formatarHoraMeuPonto(b.saidaIso)}${b.tipoSaida ? ` · ${ROTULO_TIPO_DETALHE[b.tipoSaida] ?? b.tipoSaida}` : ""}`
                  : "Saída ainda não registrada"}
                {b.ajuste ? " · Ajuste manual" : ""}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Indicador({
  titulo,
  valor,
  detalhe,
}: {
  titulo: string;
  valor: string;
  detalhe?: string;
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{valor}</p>
      {detalhe ? <p className="mt-1 text-xs text-muted-foreground">{detalhe}</p> : null}
    </div>
  );
}
