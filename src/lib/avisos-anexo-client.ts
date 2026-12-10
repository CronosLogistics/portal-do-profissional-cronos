import { supabase } from "@/integrations/supabase/client";
import {
  BUCKET_ANEXOS_AVISO,
  ARQUIVO_ANEXO_AVISO,
  bytesSaoPdf,
  erroValidacaoAnexoPdf,
  nomeAnexoSeguro,
  rotaAnexoAviso,
  sha256Hex,
} from "@/lib/aviso-anexo";

/** Envia o PDF ao bucket privado e devolve a rota pública do portal (conteúdo endereçado por hash). */
export async function enviarAnexoPdfAviso(arquivo: File): Promise<{ url: string; nome: string; arquivo: string }> {
  const erro = erroValidacaoAnexoPdf(arquivo);
  if (erro) throw new Error(erro);
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (!bytesSaoPdf(bytes)) throw new Error("O arquivo não parece ser um PDF válido.");
  const arquivoNome = `${await sha256Hex(bytes)}.pdf`;
  if (!ARQUIVO_ANEXO_AVISO.test(arquivoNome)) throw new Error("Não foi possível preparar o anexo.");
  const { error } = await supabase.storage.from(BUCKET_ANEXOS_AVISO).upload(arquivoNome, bytes, {
    contentType: "application/pdf",
    upsert: true,
  });
  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("row-level security") || msg.includes("policy") || msg.includes("permission")) {
      throw new Error("Você não tem permissão para anexar PDF em avisos.");
    }
    if (msg.includes("size") || msg.includes("too large") || msg.includes("payload")) {
      throw new Error("O PDF passa do limite de 10 MB.");
    }
    throw new Error("Não foi possível enviar o PDF. Tente novamente.");
  }
  return { url: rotaAnexoAviso(arquivoNome), nome: nomeAnexoSeguro(arquivo.name), arquivo: arquivoNome };
}
