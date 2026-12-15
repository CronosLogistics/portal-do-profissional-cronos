import { useEffect, useState } from "react";
import { Building2, ChevronLeft, ChevronRight, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

export const DESTINATARIOS_POR_PAGINA = 20;

export type DestinatarioSelecao = { tipo: "pessoa" | "departamento"; id: string; nome: string };

/** Shared searchable checkbox list for people+departments, paginated in the modal. */
export function DestinatariosSelecaoLista({
  itens,
  selecionados,
  onToggle,
  busca,
  onBuscaChange,
  isLoading,
  isError,
  errorMessage,
  disabled = false,
}: {
  itens: DestinatarioSelecao[];
  selecionados: DestinatarioSelecao[];
  onToggle: (item: DestinatarioSelecao, marcado: boolean) => void;
  busca: string;
  onBuscaChange: (valor: string) => void;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  disabled?: boolean;
}) {
  const [pagina, setPagina] = useState(0);
  useEffect(() => { setPagina(0); }, [busca, itens]);

  const totalPaginas = Math.max(1, Math.ceil(itens.length / DESTINATARIOS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas - 1);
  const inicio = paginaAtual * DESTINATARIOS_POR_PAGINA;
  const paginaItens = itens.slice(inicio, inicio + DESTINATARIOS_POR_PAGINA);

  return (
    <div className="grid gap-2 rounded-md border p-3">
      <Input
        aria-label="Buscar pessoa ou departamento"
        placeholder="Buscar pessoa ou departamento"
        value={busca}
        onChange={(e) => onBuscaChange(e.target.value)}
        disabled={disabled}
      />
      {isError ? (
        <p role="alert" className="text-sm text-destructive">{errorMessage ?? "Não foi possível carregar os destinatários."}</p>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Carregando destinatários...</p>
      ) : (
        <>
          <div className="grid max-h-52 gap-2 overflow-y-auto">
            {paginaItens.map((d) => {
              const marcado = selecionados.some((s) => s.tipo === d.tipo && s.id === d.id);
              return (
                <label key={`${d.tipo}:${d.id}`} className="flex items-start gap-2 text-sm">
                  <Checkbox
                    className="mt-0.5 shrink-0"
                    checked={marcado}
                    disabled={disabled}
                    onCheckedChange={(v) => onToggle(d, v === true)}
                  />
                  {d.tipo === "pessoa" ? <User className="mt-0.5 size-3.5 shrink-0 text-accent" /> : <Building2 className="mt-0.5 size-3.5 shrink-0 text-accent" />}
                  <span className="min-w-0 break-words">{d.nome}</span>
                  {d.tipo === "departamento" && <span className="ml-auto shrink-0 text-xs text-muted-foreground">Departamento</span>}
                </label>
              );
            })}
            {!itens.length && <p className="text-sm text-muted-foreground">Nenhuma pessoa ou departamento encontrado.</p>}
          </div>
          {itens.length > DESTINATARIOS_POR_PAGINA && (
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || paginaAtual <= 0}
                onClick={() => setPagina(paginaAtual - 1)}
                aria-label="Página anterior"
              >
                <ChevronLeft className="size-4" />Anterior
              </Button>
              <p className="text-xs text-muted-foreground">
                {inicio + 1}–{Math.min(inicio + DESTINATARIOS_POR_PAGINA, itens.length)} de {itens.length}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || paginaAtual >= totalPaginas - 1}
                onClick={() => setPagina(paginaAtual + 1)}
                aria-label="Próxima página"
              >
                Próxima<ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">{selecionados.length} destinatário(s) selecionado(s)</p>
    </div>
  );
}
