/** Anexos PDF dos avisos: arquivos SHA-256 em `avisos-anexos`, servidos por `/api/public/aviso-anexo/<sha256>.pdf`. */
export const LIMITE_BYTES_ANEXO_AVISO = 10 * 1024 * 1024;
export const LIMITE_ANEXOS_AVISO = 5;
export const BUCKET_ANEXOS_AVISO = "avisos-anexos";

const ROTA = /^\/api\/public\/aviso-anexo\/[0-9a-f]{64}\.pdf$/;
export const ARQUIVO_ANEXO_AVISO = /^[0-9a-f]{64}\.pdf$/;

/** Mesma regra do banco (limpar_html_aviso): só PDFs servidos pelo próprio portal. */
export function anexoAvisoPermitido(url: string | null | undefined): url is string {
  return typeof url === "string" && ROTA.test(url.trim());
}

export function rotaAnexoAviso(arquivo: string) {
  return `/api/public/aviso-anexo/${arquivo}`;
}

/** Nome exibido no link; remove caminho e caracteres que quebrariam o HTML. */
export function nomeAnexoSeguro(nome: string) {
  const base = nome.replace(/^.*[\\/]/, "").replace(/[\u0000-\u001f\u007f]/g, "").trim();
  const limpo = base.replace(/[<>"'`]/g, "").slice(0, 120) || "anexo.pdf";
  return /\.pdf$/i.test(limpo) ? limpo : `${limpo}.pdf`;
}

export function erroValidacaoAnexoPdf(arquivo: Pick<File, "name" | "size" | "type">): string | null {
  if (!arquivo.size) return "O arquivo PDF está vazio.";
  if (arquivo.size > LIMITE_BYTES_ANEXO_AVISO) return "O PDF pode ter no máximo 10 MB.";
  const nome = arquivo.name.toLowerCase();
  const tipo = arquivo.type.toLowerCase();
  if (!nome.endsWith(".pdf") && tipo !== "application/pdf") return "Selecione um arquivo PDF.";
  return null;
}

/** Confirma o cabeçalho %PDF; uploads do Windows às vezes chegam como octet-stream. */
export function bytesSaoPdf(bytes: Uint8Array) {
  return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

export async function sha256Hex(bytes: Uint8Array<ArrayBuffer>) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function contarAnexosNoHtml(html: string) {
  return (html.match(/\/api\/public\/aviso-anexo\/[0-9a-f]{64}\.pdf/gi) ?? []).length;
}
