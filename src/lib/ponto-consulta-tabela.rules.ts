/**
 * Ordenação e paginação da tabela de registros de ponto dos liderados.
 * Não lê sessão, banco nem Tangerino.
 */
import type { BatidaConsultaPonto } from "./ponto-consulta.rules";

export const TAMANHO_PAGINA_PONTO = 10;

export type ColunaTabelaPonto = "data" | "entrada" | "saida" | "status" | "nome";
export type DirecaoOrdenacaoPonto = "crescente" | "decrescente";

export type OrdenacaoTabelaPonto = {
  coluna: ColunaTabelaPonto;
  direcao: DirecaoOrdenacaoPonto;
};

const ROTULO_STATUS: Record<string, string> = {
  APPROVED: "Aprovado",
  PENDING: "Pendente",
  REJECTED: "Rejeitado",
  REPROVED: "Reprovado",
  CANCELLED: "Cancelado",
};

export function proximaOrdenacaoPonto(
  atual: OrdenacaoTabelaPonto | null,
  coluna: ColunaTabelaPonto,
): OrdenacaoTabelaPonto {
  if (atual?.coluna === coluna && atual.direcao === "crescente") {
    return { coluna, direcao: "decrescente" };
  }
  return { coluna, direcao: "crescente" };
}

function textoStatus(status: string | null): string | null {
  if (!status) return null;
  return ROTULO_STATUS[status] ?? status;
}

const FUSO_PONTO = "America/Sao_Paulo";

/** Minutos desde meia-noite no fuso da tabela, iguais ao horário exibido em Entrada e Saída. */
function minutosExibidos(iso: string | null): number | null {
  if (!iso) return null;
  const instante = new Date(iso);
  if (Number.isNaN(instante.getTime())) return null;
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: FUSO_PONTO,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instante);
  const hora = Number(partes.find((parte) => parte.type === "hour")?.value);
  const minuto = Number(partes.find((parte) => parte.type === "minute")?.value);
  if (!Number.isFinite(hora) || !Number.isFinite(minuto)) return null;
  return hora * 60 + minuto;
}

function compararTexto(a: string | null, b: string | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a.localeCompare(b, "pt-BR", { sensitivity: "base" });
}

function compararNumero(a: number | null, b: number | null): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a - b;
}

function valorOrdenacao(batida: BatidaConsultaPonto, coluna: ColunaTabelaPonto): string | number | null {
  if (coluna === "data") return batida.date?.slice(0, 10) || null;
  if (coluna === "entrada") return minutosExibidos(batida.entradaIso);
  if (coluna === "saida") return minutosExibidos(batida.saidaIso);
  if (coluna === "status") return textoStatus(batida.status);
  return batida.nome?.trim() || null;
}

export function ordenarBatidasPonto(
  batidas: readonly BatidaConsultaPonto[],
  ordenacao: OrdenacaoTabelaPonto | null,
): BatidaConsultaPonto[] {
  if (!ordenacao) return [...batidas];
  const fator = ordenacao.direcao === "crescente" ? 1 : -1;
  return batidas
    .map((batida, indice) => ({ batida, indice }))
    .sort((a, b) => {
      const va = valorOrdenacao(a.batida, ordenacao.coluna);
      const vb = valorOrdenacao(b.batida, ordenacao.coluna);
      const cmp =
        typeof va === "number" || typeof vb === "number"
          ? compararNumero(typeof va === "number" ? va : null, typeof vb === "number" ? vb : null)
          : compararTexto(typeof va === "string" ? va : null, typeof vb === "string" ? vb : null);
      if (cmp !== 0) {
        const ausente = va == null || vb == null;
        return ausente ? cmp : cmp * fator;
      }
      return a.indice - b.indice;
    })
    .map((item) => item.batida);
}

export function paginarBatidasPonto(
  batidas: readonly BatidaConsultaPonto[],
  pagina: number,
  tamanho = TAMANHO_PAGINA_PONTO,
): {
  pagina: number;
  totalPaginas: number;
  itens: BatidaConsultaPonto[];
} {
  const totalPaginas = Math.max(1, Math.ceil(batidas.length / tamanho));
  const paginaSegura = Math.min(Math.max(1, pagina), totalPaginas);
  const inicio = (paginaSegura - 1) * tamanho;
  return {
    pagina: paginaSegura,
    totalPaginas,
    itens: batidas.slice(inicio, inicio + tamanho),
  };
}
