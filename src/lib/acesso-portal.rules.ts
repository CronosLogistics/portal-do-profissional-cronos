import { normalizarEmail } from "./departamentos.rules";

/** Domínio Microsoft aceito para entrar no portal. */
export const DOMINIO_CORPORATIVO = "cronoslogistics.com.br";

/** Só e-mails `@cronoslogistics.com.br` acessam o portal. */
export function emailDoDominioCorporativo(email: string | null | undefined): boolean {
  return new RegExp(`^[^\\s@]+@${DOMINIO_CORPORATIVO.replaceAll(".", "\\.")}$`).test(normalizarEmail(email ?? ""));
}
