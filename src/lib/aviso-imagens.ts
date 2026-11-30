/** Imagens embutidas (Base64) dos avisos automáticos viram arquivos servidos por /api/public/aviso-imagem/<sha256>.<ext>. */
export const LIMITE_HTML_AVISO_AUTOMATICO = 10_000_000;
export const LIMITE_BYTES_IMAGEM_AVISO = 5 * 1024 * 1024;
export const LIMITE_IMAGENS_AVISO = 20;

const EXTENSOES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp" };
export const TIPO_POR_EXTENSAO: Record<string, string> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const ROTA = /^\/api\/public\/aviso-imagem\/[0-9a-f]{64}\.(png|jpg|gif|webp)$/;
export const ARQUIVO_IMAGEM_AVISO = /^[0-9a-f]{64}\.(png|jpg|gif|webp)$/;

/** Mesma regra do banco (limpar_html_aviso): só imagens servidas pelo próprio portal. */
export function imagemAvisoPermitida(url: string | null | undefined): url is string {
  return typeof url === "string" && ROTA.test(url);
}

export type ImagemExtraida = { arquivo: string; tipo: string; bytes: Uint8Array<ArrayBuffer> };

const TAG_EMBUTIDA = /<img\b[^>]*?\bsrc\s*=\s*(["'])\s*data:(image\/(?:png|jpe?g|gif|webp));base64,([A-Za-z0-9+/=\s]+?)\s*\1[^>]*>/gi;

function decodificar(base64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(base64.replace(/\s+/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Troca cada <img src="data:image/...;base64,..."> por um link do portal; imagens repetidas viram um só arquivo. */
export async function extrairImagensEmbutidas(html: string): Promise<{ html: string; imagens: ImagemExtraida[] } | { erro: string }> {
  const trocas: { tag: string; arquivo: string }[] = [];
  const imagens = new Map<string, ImagemExtraida>();
  for (const m of html.matchAll(TAG_EMBUTIDA)) {
    const tipo = (m[2] ?? "").toLowerCase();
      let bytes: Uint8Array<ArrayBuffer>;
    try { bytes = decodificar(m[3] ?? ""); } catch { return { erro: "Imagem em Base64 inválida" }; }
    if (bytes.length === 0) return { erro: "Imagem em Base64 vazia" };
    if (bytes.length > LIMITE_BYTES_IMAGEM_AVISO) return { erro: "Cada imagem pode ter no máximo 5 MB" };
    const arquivo = `${await sha256(bytes)}.${EXTENSOES[tipo]}`;
    if (!imagens.has(arquivo)) imagens.set(arquivo, { arquivo, tipo: TIPO_POR_EXTENSAO[EXTENSOES[tipo]!]!, bytes });
    if (imagens.size > LIMITE_IMAGENS_AVISO) return { erro: `O aviso pode ter no máximo ${LIMITE_IMAGENS_AVISO} imagens` };
    trocas.push({ tag: m[0], arquivo });
  }
  let i = 0;
  const novo = trocas.length ? html.replace(TAG_EMBUTIDA, () => `<img src="/api/public/aviso-imagem/${trocas[i++]!.arquivo}" alt="Imagem">`) : html;
  return { html: novo, imagens: [...imagens.values()] };
}
