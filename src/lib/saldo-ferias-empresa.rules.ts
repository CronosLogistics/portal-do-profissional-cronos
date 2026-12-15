/** Regras puras do saldo de férias company-wide para Gestão de Pessoas (acesso nominal + administradores). */
import { normalizarEmail } from "./departamentos.rules";
import { EMAIL_RAYANE_FERIAS, type SaldoLiderado } from "./saldo-ferias.rules";

/** Rayane Betin e Gabrielle Rossato — únicas contas nominais com a visão de todos os saldos. */
export const EMAILS_SALDOS_EMPRESA = [
  EMAIL_RAYANE_FERIAS,
  "gabrielle.rossato@cronoslogistics.com.br",
] as const;

/** Gabrielle Rossato — mesmo UUID autorizado no relatório do Felizômetro (cobre variação de e-mail). */
export const IDS_SALDOS_EMPRESA = ["37894b67-ce27-4d09-a31c-5ac4190a8ae6"] as const;

export const SALDOS_EMPRESA_POR_PAGINA = 20;

export type SaldoEmpresa = SaldoLiderado & { departamento: string | null };
export type FeriasEmpresa = {
  permitido: boolean;
  profissionais: SaldoEmpresa[];
  setores: string[];
  erro: string | null;
};

/** Administradores de sistema ou as contas nominais de GP; departamento GP sozinho não libera. */
export function podeVerSaldosEmpresa(opts: {
  userId: string;
  email: string | null | undefined;
  admin: boolean;
}): boolean {
  if (opts.admin) return true;
  if ((IDS_SALDOS_EMPRESA as readonly string[]).includes(opts.userId)) return true;
  const email = normalizarEmail(opts.email ?? "");
  return email.length > 0 && (EMAILS_SALDOS_EMPRESA as readonly string[]).includes(email);
}

export function setoresDosSaldos(profissionais: readonly Pick<SaldoEmpresa, "departamento">[]): string[] {
  return [...new Set(profissionais.map((p) => p.departamento?.trim()).filter((d): d is string => !!d))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Filtro por setor (departamento SharePoint); string vazia = todos. */
export function filtrarSaldosEmpresa(profissionais: readonly SaldoEmpresa[], setor: string): SaldoEmpresa[] {
  const alvo = setor.trim();
  if (!alvo) return [...profissionais];
  return profissionais.filter((p) => (p.departamento ?? "").trim() === alvo);
}

export function paginarSaldosEmpresa<T>(
  itens: readonly T[],
  pagina: number,
  tamanho = SALDOS_EMPRESA_POR_PAGINA,
): { pagina: number; totalPaginas: number; itens: T[] } {
  const totalPaginas = Math.max(1, Math.ceil(itens.length / tamanho));
  const paginaSegura = Math.min(Math.max(1, pagina), totalPaginas);
  const inicio = (paginaSegura - 1) * tamanho;
  return {
    pagina: paginaSegura,
    totalPaginas,
    itens: itens.slice(inicio, inicio + tamanho) as T[],
  };
}
