/** Imagens embutidas (Base64) dos avisos automáticos viram arquivos servidos por /api/public/aviso-imagem/<sha256>.<ext>. */
export const LIMITE_HTML_AVISO_AUTOMATICO = 10_000_000;
export const LIMITE_BYTES_IMAGEM_AVISO = 5 * 1024 * 1024;
export const LIMITE_IMAGENS_AVISO = 20;

export const TIPO_POR_EXTENSAO: Record<string, string> = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" };

const ROTA = /^\/api\/public\/aviso-imagem\/[0-9a-f]{64}\.(png|jpg|gif|webp)$/;
export const ARQUIVO_IMAGEM_AVISO = /^[0-9a-f]{64}\.(png|jpg|gif|webp)$/;

/** Mesma regra do banco (limpar_html_aviso): só imagens servidas pelo próprio portal. */
export function imagemAvisoPermitida(url: string | null | undefined): url is string {
  return typeof url === "string" && ROTA.test(url);
}

export type ImagemExtraida = { arquivo: string; tipo: string; bytes: Uint8Array<ArrayBuffer> };
export type ResultadoExtracao = { html: string; imagens: ImagemExtraida[]; convertidas: number; ignoradas: string[] };

const TAG_IMG = /<img\b[^>]*>/gi;
// "(?:^|\s)" keeps data-src and similar attributes from being read as src.
const ATRIBUTO_SRC = /(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const OCULTA = /(?:^|\s)style\s*=\s*(?:"[^"]*\bdisplay\s*:\s*none[^"]*"|'[^']*\bdisplay\s*:\s*none[^']*')/i;

function decodificarEntidades(valor: string) {
  return valor
    .replace(/&#x([0-9a-f]+);?/gi, (_t, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#([0-9]+);?/g, (_t, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/gi, "&");
}

function decodificar(base64: string): Uint8Array<ArrayBuffer> {
  let limpo = base64.includes("%") ? decodeURIComponent(base64) : base64;
  limpo = limpo.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(limpo)) throw new Error("base64");
  limpo = limpo.padEnd(Math.ceil(limpo.length / 4) * 4, "=");
  const bin = atob(limpo);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Detects the real format from the file bytes; e-mail attachments often arrive as application/octet-stream. */
function formatoReal(b: Uint8Array): "png" | "jpg" | "gif" | "webp" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Troca cada <img> com src "data:" (todas, em qualquer posição) por um link do portal; imagens repetidas viram um só arquivo.
 * Imagens ocultas (display:none) saem do HTML; formatos não suportados saem e são listados em "ignoradas".
 */
export async function extrairImagensEmbutidas(html: string): Promise<ResultadoExtracao | { erro: string }> {
  const imagens = new Map<string, ImagemExtraida>();
  const trocas = new Map<number, string>();
  const ignoradas: string[] = [];
  let convertidas = 0;
  let ordem = 0;
  for (const m of html.matchAll(TAG_IMG)) {
    const tag = m[0];
    const s = ATRIBUTO_SRC.exec(tag);
    const src = decodificarEntidades((s?.[1] ?? s?.[2] ?? s?.[3] ?? "").trim());
    if (!/^data:/i.test(src)) continue;
    ordem++;
    if (OCULTA.test(tag)) { trocas.set(m.index, ""); continue; }
    const virgula = src.indexOf(",");
    const meta = virgula < 0 ? "" : src.slice(5, virgula).toLowerCase();
    if (virgula < 0 || !meta.split(";").some((p) => p.trim() === "base64")) {
      ignoradas.push(`Imagem ${ordem}: precisa estar em Base64`);
      trocas.set(m.index, "");
      continue;
    }
    let bytes: Uint8Array<ArrayBuffer>;
    try { bytes = decodificar(src.slice(virgula + 1)); } catch { return { erro: `Imagem ${ordem} em Base64 inválida` }; }
    if (bytes.length === 0) return { erro: `Imagem ${ordem} em Base64 vazia` };
    if (bytes.length > LIMITE_BYTES_IMAGEM_AVISO) return { erro: "Cada imagem pode ter no máximo 5 MB" };
    const ext = formatoReal(bytes);
    if (!ext) {
      ignoradas.push(`Imagem ${ordem}: formato não suportado (use PNG, JPEG, GIF ou WEBP)`);
      trocas.set(m.index, "");
      continue;
    }
    const arquivo = `${await sha256(bytes)}.${ext}`;
    if (!imagens.has(arquivo)) imagens.set(arquivo, { arquivo, tipo: TIPO_POR_EXTENSAO[ext]!, bytes });
    if (imagens.size > LIMITE_IMAGENS_AVISO) return { erro: `O aviso pode ter no máximo ${LIMITE_IMAGENS_AVISO} imagens` };
    trocas.set(m.index, `<img src="/api/public/aviso-imagem/${arquivo}" alt="Imagem">`);
    convertidas++;
  }
  const novo = trocas.size ? html.replace(TAG_IMG, (tag, pos: number) => trocas.get(pos) ?? tag) : html;
  return { html: novo, imagens: [...imagens.values()], convertidas, ignoradas };
}
