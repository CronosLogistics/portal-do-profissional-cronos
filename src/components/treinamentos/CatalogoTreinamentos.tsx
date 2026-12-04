import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { Aviso, Selo } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { catalogoQuery } from "@/hooks/useTreinamentosColaborador";
import {
  FILTRO_TODOS,
  filtrarCatalogo,
  opcoesCatalogo,
  type CartaoCatalogo,
} from "@/lib/treinamentos-colaborador.rules";
import { cn } from "@/lib/utils";

const BANNERS = {
  meus: "Todos os treinamentos que já aconteceram na Cronos. Quer participar ou sugerir uma nova turma? Fale com o seu líder.",
  gerenciar:
    "Escolha um treinamento que já foi dado na Cronos, de qualquer setor, e clique em Agendar de novo. Quem cadastra o novo agendamento passa a ser o responsável por ele.",
} as const;

const vezesRotulo = (vezes: number) => (vezes === 1 ? "1 vez" : `${vezes} vezes`);

function DetalhesCartao({ cartao }: { cartao: CartaoCatalogo }) {
  return (
    <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-y-1 text-[13px]">
      <dt className="text-muted-foreground">Já foi dado</dt><dd>{vezesRotulo(cartao.vezes)}</dd>
      <dt className="text-muted-foreground">Última turma</dt><dd>{cartao.ultimaTurma}</dd>
      <dt className="text-muted-foreground">Responsável</dt><dd>{cartao.responsavel}</dd>
      <dt className="text-muted-foreground">Instrutor</dt><dd>{cartao.instrutor}</dd>
    </dl>
  );
}

/**
 * Catálogo de treinamentos já realizados na Cronos, aberto a todos os profissionais. Só treinamentos:
 * diplomas e certificados nunca aparecem. Na seção Gerenciar, `acao` oferece "Agendar de novo".
 */
export function CatalogoTreinamentos({ contexto, acao }: { contexto: "meus" | "gerenciar"; acao?: (cartao: CartaoCatalogo) => ReactNode }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...catalogoQuery(userId ?? ""), enabled: !!userId });
  const [busca, setBusca] = useState("");
  const [setor, setSetor] = useState(FILTRO_TODOS);
  const [chip, setChip] = useState(FILTRO_TODOS);
  const [aberto, setAberto] = useState<CartaoCatalogo | null>(null);

  const cartoes = consulta.data;
  const opcoes = useMemo(() => opcoesCatalogo(cartoes ?? []), [cartoes]);
  const visiveis = useMemo(() => filtrarCatalogo(cartoes ?? [], { busca, setor, chip }), [cartoes, busca, setor, chip]);

  if (consulta.isPending) {
    return <div className="grid gap-4 md:grid-cols-2" aria-busy="true" aria-label="Carregando o catálogo"><Skeleton className="h-56" /><Skeleton className="h-56" /></div>;
  }
  if (!cartoes) {
    return (
      <Aviso tom="alerta" titulo="Não foi possível carregar o catálogo">
        Tente novamente em instantes.{" "}
        <button type="button" className="font-bold underline" onClick={() => void consulta.refetch()}>Recarregar</button>
      </Aviso>
    );
  }

  return (
    <div className="space-y-6">
      <Aviso tom={contexto === "gerenciar" ? "marca" : "neutro"}>{BANNERS[contexto]}</Aviso>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 min-w-[260px] flex-1 items-center gap-2 rounded-md border border-input bg-card px-3">
          <Search className="h-4 w-4 text-muted-foreground" aria-hidden />
          <input
            type="search"
            aria-label="Buscar treinamento"
            placeholder="Buscar por nome, instrutor ou setor"
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
          Setor
          <select value={setor} onChange={(evento) => setSetor(evento.target.value)} className="h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground">
            {opcoes.setores.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por tipo">
        {opcoes.chips.map((opcao) => (
          <button
            key={opcao}
            type="button"
            aria-pressed={chip === opcao}
            onClick={() => setChip(opcao)}
            className={cn(
              "h-9 rounded-full border px-3.5 text-[13px] transition-colors",
              chip === opcao ? "border-secondary bg-secondary text-secondary-foreground" : "border-border bg-card hover:border-primary/60",
            )}
          >
            {opcao}
          </button>
        ))}
      </div>

      {visiveis.length ? (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(320px,1fr))]">
          {visiveis.map((cartao) => (
            <article key={cartao.id} className="glass-card flex flex-col gap-2.5 rounded-lg p-6">
              <div className="flex flex-wrap gap-2">
                <Selo tom="marca">{cartao.rotuloClassificacao}</Selo>
                <Selo>{cartao.setor}</Selo>
              </div>
              <h3 className="font-display text-lg font-bold">{cartao.titulo}</h3>
              <p className="text-sm text-muted-foreground">{cartao.meta}</p>
              <DetalhesCartao cartao={cartao} />
              <div className="mt-2 flex items-center justify-between gap-3">
                <button type="button" onClick={() => setAberto(cartao)} className="text-sm font-bold text-secondary underline-offset-4 hover:underline">
                  Ver detalhes
                </button>
                {acao?.(cartao)}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <Aviso>Nenhum treinamento encontrado com esses filtros.</Aviso>
      )}

      <Dialog open={!!aberto} onOpenChange={(estado) => !estado && setAberto(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          {aberto ? (
            <>
              <DialogHeader>
                <DialogTitle className="font-display">{aberto.titulo}</DialogTitle>
                <DialogDescription>{aberto.rotuloClassificacao} · {aberto.setor} · {aberto.meta}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <DetalhesCartao cartao={aberto} />
                <section>
                  <h4 className="font-bold">Objetivo</h4>
                  <p className="mt-1 whitespace-pre-line text-muted-foreground">{aberto.objetivo}</p>
                </section>
                <section>
                  <h4 className="font-bold">Conteúdo programático</h4>
                  <p className="mt-1 whitespace-pre-line text-muted-foreground">{aberto.conteudoProgramatico}</p>
                </section>
                <Button variant="outline" onClick={() => setAberto(null)}>Fechar</Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
