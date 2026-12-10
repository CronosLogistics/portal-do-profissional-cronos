import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enviarAnexoPdfAviso } from "@/lib/avisos-anexo-client";

/** Botão "Anexo" ao lado do GIF: envia um PDF e devolve a URL do portal + nome do arquivo. */
export function AnexoPdfPicker({ onSelect, className, disabled }: { onSelect: (url: string, nome: string) => void; className?: string; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);

  const escolher = async (file: File | undefined) => {
    if (!file || enviando) return;
    setEnviando(true);
    try {
      const r = await enviarAnexoPdfAviso(file);
      onSelect(r.url, r.nome);
      toast.success("PDF anexado à mensagem.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível anexar o PDF.");
    } finally {
      setEnviando(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={`h-8 px-2 text-xs font-bold ${className ?? ""}`}
        aria-label="Anexar PDF"
        title="Anexar PDF"
        disabled={disabled || enviando}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => input.current?.click()}
      >
        {enviando ? "…" : "Anexo"}
      </Button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void escolher(e.target.files?.[0])}
      />
    </>
  );
}
