import { z } from "zod";
import { format, isValid, parse } from "date-fns";
import { limparTextoFormatado } from "./rich-text";

const textoRico = (max: number) => z.string().max(max).transform(valor => limparTextoFormatado(valor));

/** Accept older Brazilian date strings without changing saved editorial text. */
export function dataEventoInput(valor: string): string {
  const padrao = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? "yyyy-MM-dd" : /^\d{2}\/\d{2}\/\d{4}$/.test(valor) ? "dd/MM/yyyy" : null;
  if (!padrao) return "";
  const data = parse(valor, padrao, new Date(2000, 0, 1));
  return isValid(data) && format(data, padrao) === valor ? format(data, "yyyy-MM-dd") : "";
}
export function formatarDataEvento(valor: string): string {
  const iso = dataEventoInput(valor);
  return iso ? iso.split("-").reverse().join("/") : valor;
}

export const mesSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const caminho = z.string().max(250).regex(/^(|[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|jpeg|png|webp))$/);
export const pessoaInsiderSchema = z.object({ id: z.string().max(80), nome: z.string().min(1).max(200), departamento: z.string().max(200), escritorio: z.string().max(100), dia: z.number().int().min(1).max(31), anos: z.number().int().min(1).max(100).optional(), foto: caminho });
export const bannersInsider = [
  ["bannerCabecalho", "Cabeçalho — Cronos Insider"],
  ["bannerMes", "Destaques do mês"],
  ["bannerAniversariantes", "Aniversariantes"],
  ["bannerTempoCasa", "Tempo de empresa"],
  ["bannerAssinatura", "Assinatura — Gestão de Pessoas"],
  ["bannerRodape", "Rodapé — Cronos Logistics"],
] as const;
export const conteudoInsiderSchema = z.object({
  abertura: textoRico(20000), antesEventos: textoRico(10000), antesAniversarios: textoRico(10000), antesTempoCasa: textoRico(10000), encerramento: textoRico(10000), bannerMes: caminho,
  bannerCabecalho: caminho.optional(), bannerAniversariantes: caminho.optional(), bannerTempoCasa: caminho.optional(), bannerAssinatura: caminho.optional(), bannerRodape: caminho.optional(),
  eventos: z.array(z.object({ id: z.string().max(80), titulo: z.string().max(200), data: z.string().max(100), descricao: textoRico(5000), imagem: caminho })).max(30),
  aniversariantes: z.array(pessoaInsiderSchema).max(1000), tempoCasa: z.array(pessoaInsiderSchema).max(1000),
});
export type ConteudoInsider = z.infer<typeof conteudoInsiderSchema>;
export type PessoaInsider = z.infer<typeof pessoaInsiderSchema>;
/** Atualiza apenas as pessoas; fotos seguem a identidade da lista, nunca o nome. */
export function atualizarPessoasInsider(conteudo: ConteudoInsider, profissionais: ProfissionalInsider[], mes: string): ConteudoInsider {
  const novo = montarConteudoInsider(profissionais, mes);
  const fotos = new Map<string, string>();
  for (const pessoa of [...conteudo.aniversariantes, ...conteudo.tempoCasa]) {
    if (pessoa.foto) fotos.set(pessoa.id, pessoa.foto);
  }
  const preservarFotos = (pessoas: PessoaInsider[], anteriores: PessoaInsider[]) => {
    const fotosDaSecao = new Map(anteriores.map(p => [p.id, p.foto]));
    return pessoas.map(p => ({ ...p, foto: fotosDaSecao.get(p.id) || fotos.get(p.id) || "" }));
  };
  return { ...conteudo, aniversariantes: preservarFotos(novo.aniversariantes, conteudo.aniversariantes), tempoCasa: preservarFotos(novo.tempoCasa, conteudo.tempoCasa) };
}
export function caminhosImagensInsider(conteudo: ConteudoInsider): string[] {
  return [...new Set([
    ...bannersInsider.map(([key]) => conteudo[key]),
    ...conteudo.eventos.map(e => e.imagem),
    ...conteudo.aniversariantes.map(p => p.foto),
    ...conteudo.tempoCasa.map(p => p.foto),
  ].filter((path): path is string => Boolean(path)))];
}
export type ProfissionalInsider = { id: string; fields: { Title?: string; field_1?: string; field_4?: string; DATADENASC_x002e_?: string; DEPARTAMENTOATUAL?: string; field_3?: string } };

/** Une as listas Brasil e EUA; os IDs dos EUA ganham prefixo porque as duas listas numeram itens a partir de 1. */
export function combinarProfissionaisInsider(brasil: ProfissionalInsider[], eua: ProfissionalInsider[]): ProfissionalInsider[] {
  return [...brasil, ...eua.map(p => ({ ...p, id: `eua-${p.id}` }))];
}

export function mesBrasilia(agora = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts(agora);
  return `${parts.find(p => p.type === "year")?.value}-${parts.find(p => p.type === "month")?.value}`;
}
export function primeiroDiaUtil(mes: string) {
  mesSchema.parse(mes);
  const dia = new Date(`${mes}-01T12:00:00Z`).getUTCDay();
  return dia === 6 ? 3 : dia === 0 ? 2 : 1;
}
export function devePrepararHoje(agora = new Date()) {
  const dia = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", day: "2-digit" }).format(agora));
  return dia === primeiroDiaUtil(mesBrasilia(agora));
}
export function nomeMes(mes: string) {
  return new Date(`${mesSchema.parse(mes)}-01T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
}
function dataCivil(valor?: string) {
  if (!valor || !/^\d{4}-\d{2}-\d{2}/.test(valor)) return null;
  const dia = new Date(valor.length === 10 ? `${valor}T12:00:00Z` : valor);
  if (Number.isNaN(dia.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(dia);
  return { ano: Number(parts.find(p => p.type === "year")?.value), mes: Number(parts.find(p => p.type === "month")?.value), dia: Number(parts.find(p => p.type === "day")?.value) };
}
export function montarConteudoInsider(profissionais: ProfissionalInsider[], mes: string): ConteudoInsider {
  mesSchema.parse(mes);
  const [ano, numeroMes] = mes.split("-").map(Number);
  const aniversariantes: PessoaInsider[] = [], tempoCasa: PessoaInsider[] = [];
  for (const p of profissionais) {
    const f = p.fields;
    if (!["ATIVO", "EFETIVADO/ATIVO"].includes(f.field_1?.trim().toUpperCase() ?? "") || !f.Title?.trim()) continue;
    const base = { id: p.id, nome: f.Title.trim(), departamento: f.DEPARTAMENTOATUAL ?? "", escritorio: f.field_3 ?? "", foto: "" };
    const nasc = dataCivil(f.DATADENASC_x002e_), adm = dataCivil(f.field_4);
    if (nasc && nasc.mes === numeroMes) aniversariantes.push({ ...base, dia: nasc.dia });
    if (adm && adm.mes === numeroMes && ano !== undefined && ano - adm.ano >= 1) tempoCasa.push({ ...base, dia: adm.dia, anos: ano - adm.ano });
  }
  const ordenar = (a: PessoaInsider, b: PessoaInsider) => a.dia - b.dia || a.nome.localeCompare(b.nome, "pt-BR");
  return { abertura: "", antesEventos: "", antesAniversarios: "", antesTempoCasa: "", encerramento: "", bannerMes: "", eventos: [], aniversariantes: aniversariantes.sort(ordenar), tempoCasa: tempoCasa.sort(ordenar) };
}