import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect, useId, useState } from "react";

import { Campo } from "@/components/treinamentos/TelaDeAcao";
import { Input } from "@/components/ui/input";
import { buscaProfissionaisQuery } from "@/hooks/useTreinamentosResponsavel";
import type { PessoaOpcao } from "@/lib/treinamentos-cadastro.rules";

/** Valor com atraso, para a busca de pessoas não consultar o servidor a cada tecla. */
function useAtraso(valor: string, ms = 250): string {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const id = window.setTimeout(() => setAtrasado(valor), ms);
    return () => window.clearTimeout(id);
  }, [valor, ms]);
  return atrasado;
}

/** Busca na lista Profissionais Brasil e mostra os escolhidos como etiquetas removíveis. */
export function SeletorPessoas({
  userId, selecionados, foraDaBusca, onChange, rotulo, contagem, erro,
}: {
  userId: string;
  selecionados: PessoaOpcao[];
  foraDaBusca: string[];
  onChange: (pessoas: PessoaOpcao[]) => void;
  rotulo: string;
  /** Texto abaixo das etiquetas, por exemplo "3 participantes." */
  contagem: (quantidade: number) => string;
  erro?: string | undefined;
}) {
  const [busca, setBusca] = useState("");
  const termo = useAtraso(busca.trim());
  const idLista = useId();
  const excluir = [...selecionados.map((p) => p.email), ...foraDaBusca];
  const consulta = useQuery({ ...buscaProfissionaisQuery(userId, termo, excluir), enabled: termo.length >= 2 });
  const resultados = termo.length >= 2 ? consulta.data ?? [] : [];

  return (
    <div className="space-y-2.5">
      <Campo rotulo={rotulo} erro={erro}>
        <Input
          type="search"
          role="combobox"
          aria-expanded={resultados.length > 0}
          aria-controls={idLista}
          aria-invalid={erro ? true : undefined}
          autoComplete="off"
          placeholder="Buscar por nome, e-mail ou departamento"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </Campo>
      {termo.length >= 2 ? (
        <ul id={idLista} role="listbox" aria-label="Resultados da busca" className="max-h-56 overflow-y-auto rounded-md border border-border bg-card text-sm shadow-sm">
          {resultados.length ? (
            resultados.map((pessoa) => (
              <li key={pessoa.email} role="option" aria-selected={false}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted"
                  onClick={() => {
                    onChange([...selecionados, pessoa]);
                    setBusca("");
                  }}
                >
                  <span className="font-bold">{pessoa.nome}</span>
                  <span className="text-xs text-muted-foreground">{pessoa.departamento} · {pessoa.email}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-2 text-muted-foreground">{consulta.isFetching ? "Buscando…" : "Ninguém encontrado."}</li>
          )}
        </ul>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {selecionados.map((pessoa) => (
          <span key={pessoa.email} className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 py-1 pl-3 pr-1.5 text-[13px]">
            <span className="font-bold">{pessoa.nome}</span>
            {pessoa.departamento ? <span className="text-muted-foreground">· {pessoa.departamento}</span> : null}
            <button
              type="button"
              aria-label={`Remover ${pessoa.nome}`}
              onClick={() => onChange(selecionados.filter((outra) => outra.email !== pessoa.email))}
              className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-primary/20"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <p className="text-[13px] text-muted-foreground">{contagem(selecionados.length)} Nome, e-mail e departamento vêm da lista Profissionais Brasil.</p>
    </div>
  );
}
