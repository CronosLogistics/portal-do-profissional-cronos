/**
 * Formatação de datas, horas e prazos do módulo Treinamentos, sempre no horário de Brasília (UTC-3 fixo,
 * sem depender do fuso do navegador ou do servidor). Puro.
 */
import { dataBrasilia } from "./treinamentos.rules";

const OFFSET_BRASILIA_MS = -3 * 3_600_000;
const MESES_CURTOS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"] as const;

const doisDigitos = (n: number) => String(n).padStart(2, "0");
const relogio = (utc: string) => new Date(Date.parse(utc) + OFFSET_BRASILIA_MS);

/** "03/12" */
export function dataCurta(utc: string): string {
  const [, mes, dia] = dataBrasilia(utc).split("-");
  return `${dia}/${mes}`;
}

/** "03/12/2026" */
export function dataCompleta(utc: string): string {
  const [ano, mes, dia] = dataBrasilia(utc).split("-");
  return `${dia}/${mes}/${ano}`;
}

/** "15h00" */
export function horaBrasilia(utc: string): string {
  const d = relogio(utc);
  return `${doisDigitos(d.getUTCHours())}h${doisDigitos(d.getUTCMinutes())}`;
}

/** "09h00 às 11h00" */
export function faixaHorario(inicioUtc: string, fimUtc: string): string {
  return `${horaBrasilia(inicioUtc)} às ${horaBrasilia(fimUtc)}`;
}

/** Bloco de data da agenda: { dia: "10", mes: "DEZ" }. */
export function blocoData(utc: string): { dia: string; mes: string } {
  const d = relogio(utc);
  return { dia: doisDigitos(d.getUTCDate()), mes: MESES_CURTOS[d.getUTCMonth()]! };
}

/** "Prazo: hoje, 15h00" | "Prazo: amanhã, 10h00" | "Prazo: 05/12, 15h00". */
export function rotuloPrazo(prazoUtc: string, agoraUtc: string): string {
  const hora = horaBrasilia(prazoUtc);
  const diaPrazo = dataBrasilia(prazoUtc);
  const hoje = dataBrasilia(agoraUtc);
  if (diaPrazo === hoje) return `Prazo: hoje, ${hora}`;
  const amanha = dataBrasilia(new Date(Date.parse(agoraUtc) + 24 * 3_600_000).toISOString());
  if (diaPrazo === amanha) return `Prazo: amanhã, ${hora}`;
  return `Prazo: ${dataCurta(prazoUtc)}, ${hora}`;
}

/** "Até 12/12" (prazo da vídeo aula, no último dia em horário de Brasília). */
export function rotuloAte(prazoUtc: string): string {
  return `Até ${dataCurta(prazoUtc)}`;
}

/** "2º semestre de 2026" */
export function rotuloSemestre(alvo: { ano: number; semestre: 1 | 2 }): string {
  return `${alvo.semestre}º semestre de ${alvo.ano}`;
}

/** Duração para o Catálogo: 2 → "2h", 1.5 → "1h30", 0.67 → "40 min". */
export function rotuloDuracao(horas: number): string {
  const minutos = Math.round(horas * 60);
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m === 0 ? `${h}h` : `${h}h${doisDigitos(m)}`;
}

// ---------------------------------------------------------------------------
// Campos de formulário (data AAAA-MM-DD e hora HH:MM de Brasília) ⇄ instante UTC
// ---------------------------------------------------------------------------

const REGEX_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const REGEX_HORA = /^(\d{2}):(\d{2})$/;

/** "2026-12-10" + "09:00" (Brasília) → instante UTC ISO; nulo se a data ou hora forem inválidas. */
export function brasiliaParaUtc(data: string, hora: string): string | null {
  const d = REGEX_DATA.exec(data);
  const h = REGEX_HORA.exec(hora);
  if (!d || !h) return null;
  const [ano, mes, dia, horas, minutos] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(h[1]), Number(h[2])] as [number, number, number, number, number];
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || horas > 23 || minutos > 59) return null;
  const instante = new Date(Date.UTC(ano, mes - 1, dia, horas, minutos) - OFFSET_BRASILIA_MS);
  const volta = relogio(instante.toISOString());
  // Rejeita datas que "rolam" (ex.: 31/02).
  if (volta.getUTCDate() !== dia || volta.getUTCMonth() !== mes - 1) return null;
  return instante.toISOString();
}

/** Instante UTC → { data: "2026-12-10", hora: "09:00" } em Brasília, para preencher o formulário. */
export function utcParaCamposBrasilia(utc: string): { data: string; hora: string } {
  const d = relogio(utc);
  return { data: dataBrasilia(utc), hora: `${doisDigitos(d.getUTCHours())}:${doisDigitos(d.getUTCMinutes())}` };
}

/** Fim do dia (23h59) de Brasília para uma data AAAA-MM-DD: prazo da vídeo aula. */
export function fimDoDiaBrasiliaUtc(data: string): string | null {
  return brasiliaParaUtc(data, "23:59");
}

/**
 * Duração digitada pelo responsável → horas decimais: "2" · "2h" · "2h30" · "1,5" · "40min" · "1h 20min".
 * Retorna nulo se não der para entender ou se for zero/negativa.
 */
export function parseDuracaoHoras(texto: string): number | null {
  const limpo = texto.trim().toLowerCase().replace(/\s+/g, "").replace(",", ".");
  if (!limpo) return null;
  let minutos: number | null = null;
  let m: RegExpExecArray | null;
  if ((m = /^(\d+(?:\.\d+)?)h?$/.exec(limpo))) minutos = Number(m[1]) * 60;
  else if ((m = /^(\d+)h(\d{1,2})(?:min|m)?$/.exec(limpo))) minutos = Number(m[1]) * 60 + Number(m[2]);
  else if ((m = /^(\d+)(?:min|m)$/.exec(limpo))) minutos = Number(m[1]);
  if (minutos === null || !Number.isFinite(minutos) || minutos <= 0 || minutos > 24 * 60) return null;
  return Math.round((minutos / 60) * 100) / 100;
}
