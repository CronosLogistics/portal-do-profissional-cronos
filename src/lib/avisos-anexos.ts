import { supabase } from "@/integrations/supabase/client";
import { criarIdCliente } from "@/lib/client-id";
import { erroAnexo } from "@/lib/avisos-anexos.rules";

/** Anexos em PDF dos avisos: bucket privado, leitura por link temporário; o banco decide quem lê e quem anexa. */
export type AvisoAnexo = { id: string; nome: string; tamanho_bytes: number; caminho: string };

const BUCKET = "avisos-anexos";
export const anexosAvisoKey = (avisoId: string) => ["avisos", "anexos", avisoId] as const;

export async function listarAnexos(avisoId: string): Promise<AvisoAnexo[]> {
  const { data, error } = await supabase.from("avisos_anexos").select("id,nome,tamanho_bytes,caminho").eq("aviso_id", avisoId).order("criado_em");
  if (error) throw new Error("Não foi possível carregar os anexos.");
  return (data ?? []).map((a) => ({ ...a, tamanho_bytes: Number(a.tamanho_bytes) }));
}

/** Link temporário (10 min) para abrir o PDF em nova aba. */
export async function urlAnexo(caminho: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(caminho, 600);
  if (error || !data?.signedUrl) throw new Error("Não foi possível abrir o anexo.");
  return data.signedUrl;
}

export async function anexarPdf(avisoId: string, arquivo: File, jaAnexados: number) {
  const erro = erroAnexo(arquivo, jaAnexados);
  if (erro) throw new Error(erro);
  const caminho = `${avisoId}/${criarIdCliente()}.pdf`;
  const { error } = await supabase.storage.from(BUCKET).upload(caminho, arquivo, { contentType: "application/pdf" });
  if (error) throw new Error(`Não foi possível enviar o anexo “${arquivo.name}”.`);
  const { error: falha } = await supabase.from("avisos_anexos").insert({ aviso_id: avisoId, caminho, nome: arquivo.name.trim().slice(0, 200), tamanho_bytes: arquivo.size });
  if (falha) {
    await supabase.storage.from(BUCKET).remove([caminho]);
    throw new Error(falha.message.includes("máximo") ? falha.message : `Não foi possível anexar “${arquivo.name}”.`);
  }
}

export async function removerAnexo(anexo: AvisoAnexo) {
  const { error } = await supabase.from("avisos_anexos").delete().eq("id", anexo.id);
  if (error) throw new Error("Não foi possível remover o anexo.");
  await supabase.storage.from(BUCKET).remove([anexo.caminho]);
}

/** Antes de cancelar um aviso: apaga os arquivos (as linhas saem junto com o aviso). */
export async function apagarArquivosDoAviso(avisoId: string) {
  const { data } = await supabase.from("avisos_anexos").select("caminho").eq("aviso_id", avisoId);
  if (data?.length) await supabase.storage.from(BUCKET).remove(data.map((a) => a.caminho));
}
