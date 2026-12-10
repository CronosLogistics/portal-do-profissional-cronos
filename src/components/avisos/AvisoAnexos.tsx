import { useQuery } from "@tanstack/react-query";
import { FileText, X } from "lucide-react";
import { toast } from "sonner";
import { anexosAvisoKey, listarAnexos, urlAnexo } from "@/lib/avisos-anexos";
import { tamanhoLegivel } from "@/lib/avisos-anexos.rules";

export type AnexoExibido = { chave: string; nome: string; tamanho: number; caminho?: string };

/** Cartões de anexo no rodapé do aviso, como em um e-mail. Com `onRemover`, mostra o X (edição). */
export function ListaAnexos({ anexos, onRemover }: { anexos: AnexoExibido[]; onRemover?: (chave: string) => void }) {
  if (!anexos.length) return null;
  const abrir = async (caminho: string) => {
    // Opens the tab during the click so the browser does not block it while the link is created.
    const aba = window.open("", "_blank");
    try {
      const url = await urlAnexo(caminho);
      if (aba) { aba.opener = null; aba.location.href = url; } else window.location.href = url;
    } catch (e) {
      aba?.close();
      toast.error((e as Error).message);
    }
  };
  return (
    <section aria-label="Anexos" className="mt-4 border-t pt-3">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">{anexos.length === 1 ? "1 anexo" : `${anexos.length} anexos`}</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {anexos.map((a) => (
          <li key={a.chave} className="flex min-w-0 items-center gap-2 rounded-md border bg-card p-2">
            <FileText className="size-8 shrink-0 text-accent" aria-hidden />
            <div className="min-w-0 flex-1">
              {a.caminho ? (
                <button type="button" className="block w-full truncate text-left text-sm font-semibold text-foreground underline-offset-2 hover:underline" title={`Abrir ${a.nome}`} onClick={() => void abrir(a.caminho!)}>{a.nome}</button>
              ) : (
                <p className="truncate text-sm font-semibold" title={a.nome}>{a.nome}</p>
              )}
              <p className="text-xs text-muted-foreground">PDF · {tamanhoLegivel(a.tamanho)}</p>
            </div>
            {onRemover && (
              <button type="button" className="shrink-0 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Remover anexo ${a.nome}`} title="Remover anexo" onClick={() => onRemover(a.chave)}><X className="size-4" /></button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Anexos de um aviso já salvo. */
export function AvisoAnexos({ avisoId }: { avisoId: string }) {
  const anexos = useQuery({ queryKey: anexosAvisoKey(avisoId), queryFn: () => listarAnexos(avisoId) });
  return <ListaAnexos anexos={(anexos.data ?? []).map((a) => ({ chave: a.id, nome: a.nome, tamanho: a.tamanho_bytes, caminho: a.caminho }))} />;
}
