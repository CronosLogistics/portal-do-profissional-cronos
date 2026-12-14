import { useEffect, useMemo, useState } from "react";
import { Clock } from "lucide-react";
import {
  CODIGO_ESCALA_HISTORICA_INDISPONIVEL,
  MOTIVO_ESCALA_HISTORICA_INDISPONIVEL,
  type ResultadoMeuPonto,
  type SituacaoMeuPonto,
} from "@/lib/ponto-proprio.rules";

const ROTULO_SITUACAO: Record<SituacaoMeuPonto, string> = {
  inelegivel: "Você não participa do controle de ponto",
  sem_batidas: "Sem batidas",
  nao_iniciado: "Expediente ainda não iniciado",
  em_andamento: "Expediente em andamento",
  em_intervalo: "Em intervalo",
  encerrado: "Expediente encerrado",
  saida_registrada: "Saída registrada",
  inconsistente: "Dados incompletos ou inconsistentes",
  erro: "Erro temporário na integração",
};

const ROTULO_TIPO: Record<string, string> = {
  entrada: "Primeira entrada",
  retorno: "Retorno do intervalo",
  saida_intervalo: "Saída para intervalo",
  saida_final: "Saída final",
  saida_registrada: "Saída registrada",
  aberto: "Em aberto",
  ignorada: "Não contabilizada",
  inconsistente: "Inconsistente",
};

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

function formatarDuracao(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  const totalMin = Math.floor(Math.max(0, ms) / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h}h ${String(m).padStart(2, "0")}min`;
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
    if (!resultado?.previstoSaidaIso || resultado.situacao === "encerrado") {
      return resultado?.situacao === "encerrado" ? 0 : null;
    }
    const previsto = Date.parse(resultado.previstoSaidaIso);
    if (!Number.isFinite(previsto)) return null;
    return Math.max(0, previsto - Date.now());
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
        <Indicador titulo="Situação" valor={ROTULO_SITUACAO[resultado.situacao]} />
        <Indicador titulo="Primeira entrada" valor={formatarHoraIso(resultado.primeiraEntradaIso)} />
        <Indicador titulo="Última batida" valor={formatarHoraIso(resultado.ultimaBatidaIso)} />
        <Indicador
          titulo="Saída prevista"
          valor={
            escalaHistoricaIndisponivel
              ? "Sem escala histórica"
              : resultado.folga
                ? resultado.feriado
                  ? "Feriado"
                  : "Folga"
                : resultado.previsaoDisponivel
                  ? formatarHoraIso(resultado.previstoSaidaIso)
                  : "Escala indisponível"
          }
        />
        <Indicador
          titulo="Tempo restante"
          valor={
            resultado.situacao === "encerrado"
              ? "0h 00min"
              : resultado.previsaoDisponivel
                ? formatarDuracao(restanteMs)
                : "—"
          }
        />
        <Indicador
          titulo={resultado.horasParciais || !resultado.horasDefinitivas ? "Horas trabalhadas (parcial)" : "Horas trabalhadas"}
          valor={formatarDuracao(resultado.horasTrabalhadasMs)}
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
                  {formatarHoraIso(b.entradaIso)}
                  {b.tipoEntrada ? ` · ${ROTULO_TIPO[b.tipoEntrada] ?? b.tipoEntrada}` : ""}
                </span>
                <span className="text-muted-foreground">{rotuloStatus(b.status)}</span>
              </div>
              <div className="mt-1 text-muted-foreground">
                {b.saidaIso
                  ? `${formatarHoraIso(b.saidaIso)}${b.tipoSaida ? ` · ${ROTULO_TIPO[b.tipoSaida] ?? b.tipoSaida}` : ""}`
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

function Indicador({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <p className="mt-1 text-sm font-medium text-foreground">{valor}</p>
    </div>
  );
}
