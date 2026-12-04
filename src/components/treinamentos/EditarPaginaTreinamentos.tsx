import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";

import { TreinamentosEditor } from "@/components/treinamentos/TreinamentosEditor";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useAuth";
import { useConteudoTreinamentos } from "@/hooks/useConteudoTreinamentos";

/** Botão "Editar página" (só para quem tem `conteudo.editar`) e o editor do conteúdo da página. */
export function EditarPaginaTreinamentos() {
  const queryClient = useQueryClient();
  const me = useCurrentUser();
  const { conteudo, imagens } = useConteudoTreinamentos();
  const [aberto, setAberto] = useState(false);
  if (!me.data?.can("conteudo.editar")) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setAberto(true)}>
        <Pencil className="h-4 w-4" /> Editar página
      </Button>
      <TreinamentosEditor
        open={aberto}
        onOpenChange={setAberto}
        conteudo={conteudo}
        imagens={imagens}
        onSalvo={() => void queryClient.invalidateQueries({ queryKey: ["treinamentos-conteudo"] })}
      />
    </>
  );
}
