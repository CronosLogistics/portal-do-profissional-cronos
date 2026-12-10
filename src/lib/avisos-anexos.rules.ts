/** Limites dos anexos de avisos; o banco e o armazenamento aplicam os mesmos valores. */
export const ANEXO_MAX_BYTES = 15 * 1024 * 1024;
export const ANEXOS_MAX = 5;

export type ArquivoAnexo = { name: string; type: string; size: number };

/** Motivo para recusar um anexo, ou null quando pode ser anexado. */
export function erroAnexo(arquivo: ArquivoAnexo, jaAnexados: number): string | null {
  const pdf = arquivo.type === "application/pdf" || (!arquivo.type && arquivo.name.toLowerCase().endsWith(".pdf"));
  if (!pdf || !arquivo.name.toLowerCase().endsWith(".pdf")) return "Só é possível anexar arquivos PDF.";
  if (arquivo.size <= 0) return "O arquivo está vazio.";
  if (arquivo.size > ANEXO_MAX_BYTES) return "O anexo passa do limite de 15 MB.";
  if (jaAnexados >= ANEXOS_MAX) return `Cada aviso aceita no máximo ${ANEXOS_MAX} anexos.`;
  return null;
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}
