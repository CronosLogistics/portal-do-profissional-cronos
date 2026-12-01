/** Regras puras das datas em que as férias não podem começar (feriados e DSR), compartilhadas por tela e servidor. */
import { normalizarEscritorio } from "./office.rules";

export type Abrangencia = "nacional" | "estadual" | "municipal";
export type Feriado = { data: string; nome: string; abrangencia: Abrangencia };
/** Data fixa (mês/dia) ou móvel (dias a partir do domingo de Páscoa). */
type Regra = { nome: string; mes: number; dia: number } | { nome: string; pascoa: number };

const NACIONAIS: Regra[] = [
  { mes: 1, dia: 1, nome: "Confraternização Universal" },
  { pascoa: -2, nome: "Sexta-feira Santa" },
  { mes: 4, dia: 21, nome: "Tiradentes" },
  { mes: 5, dia: 1, nome: "Dia do Trabalho" },
  { mes: 9, dia: 7, nome: "Independência do Brasil" },
  { mes: 10, dia: 12, nome: "Nossa Senhora Aparecida" },
  { mes: 11, dia: 2, nome: "Finados" },
  { mes: 11, dia: 15, nome: "Proclamação da República" },
  { mes: 11, dia: 20, nome: "Dia Nacional de Zumbi e da Consciência Negra" },
  { mes: 12, dia: 25, nome: "Natal" },
];

const ESTADUAIS: Record<string, Regra[]> = {
  SP: [{ mes: 7, dia: 9, nome: "Revolução Constitucionalista" }],
  PR: [{ mes: 12, dia: 19, nome: "Emancipação Política do Paraná" }],
  RS: [{ mes: 9, dia: 20, nome: "Revolução Farroupilha" }],
  BA: [{ mes: 7, dia: 2, nome: "Independência da Bahia" }],
  CE: [{ mes: 3, dia: 19, nome: "Dia de São José" }, { mes: 3, dia: 25, nome: "Data Magna do Ceará" }],
};

/** Escritório (campo do cadastro Profissionais Brasil, normalizado) → UF e feriados municipais. */
const LOCALIDADES: Record<string, { uf: string; municipais: Regra[] }> = {
  "itajai": { uf: "SC", municipais: [{ mes: 6, dia: 15, nome: "Aniversário de Itajaí" }] },
  "sao paulo": { uf: "SP", municipais: [{ mes: 1, dia: 25, nome: "Aniversário de São Paulo" }, { pascoa: 60, nome: "Corpus Christi" }] },
  "curitiba": { uf: "PR", municipais: [{ mes: 9, dia: 8, nome: "Nossa Senhora da Luz dos Pinhais" }] },
  "salvador": { uf: "BA", municipais: [{ mes: 6, dia: 24, nome: "São João" }, { mes: 12, dia: 8, nome: "Nossa Senhora da Conceição da Praia" }] },
  "rio grande do sul": { uf: "RS", municipais: [] },
  "caxias do sul": { uf: "RS", municipais: [] },
  "vitoria": { uf: "ES", municipais: [{ pascoa: 8, nome: "Nossa Senhora da Penha" }, { mes: 9, dia: 8, nome: "Aniversário de Vitória" }] },
  "fortaleza": { uf: "CE", municipais: [{ mes: 8, dia: 15, nome: "Nossa Senhora da Assunção" }] },
};

/** Calendário oficial da empresa: exclusivamente 2026; home office não é feriado. */
const NACIONAIS_2026: Regra[] = [
  ...NACIONAIS,
  { mes: 2, dia: 16, nome: "Carnaval" },
  { mes: 2, dia: 17, nome: "Carnaval" },
  { mes: 4, dia: 5, nome: "Páscoa" },
  { mes: 6, dia: 4, nome: "Corpus Christi" },
];
const LOCAIS_2026: Record<string, { abrangencia: Abrangencia; regras: Regra[] }[]> = {
  "sao paulo": [
    { abrangencia: "municipal", regras: [{ mes: 1, dia: 25, nome: "Aniversário de São Paulo" }] },
    { abrangencia: "estadual", regras: [{ mes: 7, dia: 9, nome: "Revolução Constitucionalista" }] },
  ],
  "curitiba": [{ abrangencia: "municipal", regras: [
    { mes: 3, dia: 29, nome: "Aniversário de Curitiba" },
    { mes: 9, dia: 8, nome: "Nossa Senhora da Luz dos Pinhais" },
  ] }],
  "salvador": [
    { abrangencia: "municipal", regras: [
      { mes: 3, dia: 29, nome: "Aniversário de Salvador" },
      { mes: 6, dia: 24, nome: "São João" },
      { mes: 12, dia: 8, nome: "Nossa Senhora da Conceição da Praia" },
    ] },
    { abrangencia: "estadual", regras: [{ mes: 7, dia: 2, nome: "Independência da Bahia" }] },
  ],
  "itajai": [{ abrangencia: "municipal", regras: [{ mes: 6, dia: 15, nome: "Aniversário de Itajaí" }] }],
  "caxias do sul": [
    { abrangencia: "municipal", regras: [
      { mes: 5, dia: 26, nome: "Nossa Senhora de Caravaggio" },
      { mes: 6, dia: 20, nome: "Aniversário de Caxias do Sul" },
    ] },
    { abrangencia: "estadual", regras: [{ mes: 9, dia: 20, nome: "Dia do Gaúcho" }] },
  ],
};

const iso = (d: Date) => d.toISOString().slice(0, 10);
const parse = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return iso(d) === s ? d : null;
};
export const dataValida = (s: string) => parse(s) !== null;
export function somarDias(s: string, dias: number): string {
  const d = parse(s);
  if (!d) return s;
  d.setUTCDate(d.getUTCDate() + dias);
  return iso(d);
}
const diaSemana = (s: string) => parse(s)?.getUTCDay() ?? -1;

/** Domingo de Páscoa (algoritmo gregoriano anônimo). */
export function pascoa(ano: number): string {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(Date.UTC(ano, mes - 1, dia)));
}

const dataDaRegra = (r: Regra, ano: number) =>
  "pascoa" in r ? somarDias(pascoa(ano), r.pascoa) : iso(new Date(Date.UTC(ano, r.mes - 1, r.dia)));

/** Feriados que valem para o escritório na data (nacionais sempre; estaduais e municipais pela localidade). */
export function feriadosEm(data: string, escritorio: string | null): Feriado[] {
  const ano = Number(data.slice(0, 4));
  const chave = escritorio ? normalizarEscritorio(escritorio) : "";
  const local = LOCALIDADES[chave];
  const grupos: [Abrangencia, Regra[]][] = ano === 2026 ? [
    ["nacional", NACIONAIS_2026],
    ...(LOCAIS_2026[chave] ?? []).map(({ abrangencia, regras }): [Abrangencia, Regra[]] => [abrangencia, regras]),
  ] : [
    ["nacional", NACIONAIS],
    ["estadual", local ? ESTADUAIS[local.uf] ?? [] : []],
    ["municipal", local?.municipais ?? []],
  ];
  return grupos.flatMap(([abrangencia, regras]) => regras.filter((r) => dataDaRegra(r, ano) === data).map((r) => ({ data, nome: r.nome, abrangencia })));
}

/** Dias de descanso semanal remunerado vigentes na data (0 = domingo, 6 = sábado). */
export const MUDANCA_DSR = "2026-12-16";
export const diasDsr = (data: string): number[] => (data < MUDANCA_DSR ? [0] : [6, 0]);

const NOMES_DIA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const br = (s: string) => s.split("-").reverse().join("/");

/** Motivos que impedem iniciar as férias na data: os dois dias seguintes não podem ser feriado nem DSR. */
export function motivosBloqueioInicio(inicio: string, escritorio: string | null): string[] {
  if (!dataValida(inicio)) return ["Informe uma data de início válida."];
  const dsr = diasDsr(inicio);
  const motivos: string[] = [];
  for (const k of [1, 2]) {
    const d = somarDias(inicio, k);
    const wd = diaSemana(d);
    if (dsr.includes(wd)) motivos.push(`Antecede o descanso semanal remunerado de ${NOMES_DIA[wd] ?? ""} (${br(d)}).`);
    for (const f of feriadosEm(d, escritorio)) motivos.push(`Antecede o feriado ${f.abrangencia} de ${f.nome} (${br(d)}).`);
  }
  return motivos;
}
