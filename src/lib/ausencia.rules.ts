import { z } from "zod";

export const PERIODOS_AUSENCIA = ["Meio período", "Dia inteiro"] as const;

const dataAusenciaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((valor) => {
    const data = new Date(`${valor}T12:00:00Z`);
    return !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
  }, "Informe uma data válida.");

export const ausenciaSchema = z.object({
  data: dataAusenciaSchema,
  retorno: dataAusenciaSchema,
  periodo: z.enum(PERIODOS_AUSENCIA),
  observacao: z.string().trim().default(""),
}).refine(({ data, retorno }) => retorno >= data, {
  message: "A data de retorno não pode ser anterior ao início da ausência.",
  path: ["retorno"],
}).refine(({ data, retorno, periodo }) => data === retorno || periodo === "Dia inteiro", {
  message: "Ausências com início e retorno em datas diferentes devem ser de dia inteiro.",
  path: ["periodo"],
});

export function mensagemAusencia(pedido: z.input<typeof ausenciaSchema>): string {
  const { data, retorno, periodo, observacao } = ausenciaSchema.parse(pedido);
  const [ano, mes, dia] = data.split("-");
  const [anoRetorno, mesRetorno, diaRetorno] = retorno.split("-");
  const duracao = periodo === "Dia inteiro" ? "durante o dia inteiro" : "durante meio período";
  const quando = data === retorno ? `no dia ${dia}/${mes}/${ano}` : `a partir de ${dia}/${mes}/${ano}`;
  return `Oi Rayane, ${quando}, irei me ausentar ${duracao}${observacao ? ` por ${observacao}` : ""}. Retorno em ${diaRetorno}/${mesRetorno}/${anoRetorno}.`;
}

export function emailAusencia(pedido: z.input<typeof ausenciaSchema>, nome: string, destinatarios: readonly string[]): string {
  const emails = z.array(z.string().email()).min(1).parse(destinatarios);
  const assunto = `Comunicação de Ausência – ${nome.trim()}`;
  return `mailto:${emails.join(";")}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(mensagemAusencia(pedido))}`;
}

/** The leadership email must be resolved server-side from verified corporate membership, never browser input. */
export function destinatariosAusencia(emailLideranca: string | null): string[] {
  const email = emailLideranca === null ? null : z.string().trim().email().parse(emailLideranca).toLowerCase();
  return [...new Set([
    "gestaodepessoas@cronoslogistics.com.br",
    "rayane.betin@cronoslogistics.com.br",
    ...(email ? [email] : []),
  ])];
}