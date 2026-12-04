import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";

import { Aviso, External, Selo, TituloSecao } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import {
  painelGestaoQuery,
  useAprovarAgendamento,
  useDecidirCadastro,
  useDevolverAgendamento,
  useFinalizarTreinamento,
  useLembrarResponsavel,
} from "@/hooks/useTreinamentosGestao";
import { MAX_MOTIVO_GP, type FilaGestao, type ListaAtrasada, type ListaParaFinalizar, type PainelGestao as DadosPainel } from "@/lib/treinamentos-gestao.rules";
import { cn } from "@/lib/utils";

const FILAS: { id: FilaGestao; rotulo: string }[] = [
  { id: "cadastros", rotulo: "Cadastros para aprovar" },
  { id: "agendamentos", rotulo: "Agendamentos para aprovar" },
  { id: "listas", rotulo: "Listas para finalizar" },
  { id: "atrasadas", rotulo: "Atrasadas com o responsável" },
];

type Retorno = { tom: "sucesso" | "erro"; texto: string };

const mensagemDeErro = (erro: unknown) => (erro instanceof Error && erro.message ? erro.message : "Não foi possível concluir a ação. Tente novamente.");

/** Pede o motivo antes de reprovar ou devolver: o responsável precisa saber o que ajustar. */
function DialogoMotivo({
  aberto,
  titulo,
  descricao,
  confirmar,
  enviando,
  aoFechar,
  aoConfirmar,
}: {
  aberto: boolean;
  titulo: string;
  descricao: string;
  confirmar: string;
  enviando: boolean;
  aoFechar: () => void;
  aoConfirmar: (motivo: string) => void;
}) {
  const [motivo, setMotivo] = useState("");
  const vazio = motivo.trim().length === 0;
  return (
    <Dialog open={aberto} onOpenChange={(proximo) => { if (!proximo) { setMotivo(""); aoFechar(); } }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1.5 text-[13px] font-bold">
          Motivo
          <textarea
            value={motivo}
            maxLength={MAX_MOTIVO_GP}
            rows={4}
            onChange={(e) => setMotivo(e.target.value)}
            className="w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm font-normal"
          />
          <span className="text-xs font-normal text-muted-foreground">{motivo.length}/{MAX_MOTIVO_GP}</span>
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={() => { setMotivo(""); aoFechar(); }}>Cancelar</Button>
          <Button disabled={vazio || enviando} onClick={() => { aoConfirmar(motivo.trim()); setMotivo(""); }}>{confirmar}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LinhaDeFila({ titulo, meta, extra, acoes }: { titulo: string; meta: string; extra?: ReactNode; acoes: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 first:border-t-0">
      <div className="min-w-[240px] flex-1 space-y-1">
        <p className="font-bold">{titulo}</p>
        <p className="text-[13px] text-muted-foreground">{meta}</p>
        {extra}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">{acoes}</div>
    </li>
  );
}

function SemItens({ children }: { children: ReactNode }) {
  return <li className="px-5 py-10 text-center text-sm text-muted-foreground">{children}</li>;
}

function PainelDaLista({ lista, userId, aoRetornar }: { lista: ListaParaFinalizar; userId: string; aoRetornar: (retorno: Retorno) => void }) {
  const finalizar = useFinalizarTreinamento(userId);
  const finalizada = lista.situacao === "finalizada";

  async function executar() {
    try {
      const resultado = await finalizar.mutateAsync({ turmaId: lista.turmaId });
      aoRetornar({ tom: "sucesso", texto: resultado.mensagem });
    } catch (erro) {
      aoRetornar({ tom: "erro", texto: mensagemDeErro(erro) });
    }
  }

  return (
    <aside aria-label={`Detalhe de ${lista.titulo}`} className="glass-card space-y-4 rounded-lg p-5">
      <div className="space-y-1">
        <h3 className="font-display text-lg font-bold">{lista.titulo}</h3>
        <p className="text-[13px] text-muted-foreground">Responsável: {lista.responsavel} · enviada em {lista.enviadaEm}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-md bg-emerald-50 px-3 py-2.5 text-emerald-900">
          <dt className="text-xs font-semibold">Compareceram</dt>
          <dd className="font-display text-2xl font-bold">{lista.compareceram}</dd>
        </div>
        <div className="rounded-md bg-rose-50 px-3 py-2.5 text-rose-900">
          <dt className="text-xs font-semibold">Faltaram</dt>
          <dd className="font-display text-2xl font-bold">{lista.faltaram}</dd>
        </div>
      </dl>
      {lista.observacao ? (
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Observação do responsável</p>
          <p className="rounded-md bg-muted px-3 py-2.5 text-sm">{lista.observacao}</p>
        </div>
      ) : null}
      <Link to="/treinamentos/gerenciar/lista/$turmaId" params={{ turmaId: lista.turmaId }} className="block text-sm font-bold text-secondary underline-offset-4 hover:underline">
        Ver lista completa
      </Link>
      {finalizada ? (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-900">
          {lista.finalizacao ?? "Treinamento finalizado."} Pontos lançados e avaliação enviada.
        </p>
      ) : (
        <div className="space-y-2">
          <Button className="w-full" size="lg" disabled={finalizar.isPending} onClick={() => void executar()}>
            Finalizar treinamento
          </Button>
          <p className="text-xs text-muted-foreground">
            Ao finalizar, as presenças ficam validadas, os pontos são lançados, o RQ-02-16 é gerado pelo fluxo da Gestão de Pessoas e quem compareceu recebe a avaliação.
          </p>
        </div>
      )}
    </aside>
  );
}

function FilaListas({ listas, userId, aoRetornar }: { listas: ListaParaFinalizar[]; userId: string; aoRetornar: (retorno: Retorno) => void }) {
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const atual = listas.find((l) => l.turmaId === escolhida) ?? listas.find((l) => l.situacao === "para-finalizar") ?? listas[0];

  if (!listas.length) return <ul className="glass-card rounded-lg"><SemItens>Nenhuma lista com a Gestão de Pessoas no momento.</SemItens></ul>;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
      <section className="glass-card overflow-x-auto rounded-lg" aria-label="Listas enviadas pelos responsáveis">
        <table className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              <th scope="col" className="px-5 py-3.5 font-semibold">Treinamento</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Responsável</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Enviada em</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Situação</th>
            </tr>
          </thead>
          <tbody>
            {listas.map((lista) => {
              const selecionada = lista.turmaId === atual?.turmaId;
              return (
                <tr key={lista.turmaId} className={cn("border-t border-border", selecionada && "bg-primary/5")}>
                  <th scope="row" className="px-5 py-3.5 text-left font-bold">
                    <button type="button" aria-pressed={selecionada} onClick={() => setEscolhida(lista.turmaId)} className="text-left underline-offset-4 hover:underline">
                      {lista.titulo}
                    </button>
                  </th>
                  <td className="px-5 py-3.5">{lista.responsavel}</td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-muted-foreground">{lista.enviadaEm}</td>
                  <td className="px-5 py-3.5">
                    <Selo tom={lista.situacao === "finalizada" ? "sucesso" : "alerta"} className="whitespace-nowrap">{lista.situacao === "finalizada" ? "Finalizada" : "Para finalizar"}</Selo>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {atual ? <PainelDaLista key={atual.turmaId} lista={atual} userId={userId} aoRetornar={aoRetornar} /> : null}
    </div>
  );
}

function FilaAtrasadas({ atrasadas, userId, aoRetornar }: { atrasadas: ListaAtrasada[]; userId: string; aoRetornar: (retorno: Retorno) => void }) {
  const finalizar = useFinalizarTreinamento(userId);
  const lembrar = useLembrarResponsavel(userId);
  const ocupado = finalizar.isPending || lembrar.isPending;

  async function agir(acao: () => Promise<{ mensagem: string }>) {
    try {
      aoRetornar({ tom: "sucesso", texto: (await acao()).mensagem });
    } catch (erro) {
      aoRetornar({ tom: "erro", texto: mensagemDeErro(erro) });
    }
  }

  return (
    <ul className="glass-card rounded-lg" aria-label="Listas atrasadas com o responsável">
      {atrasadas.length ? (
        atrasadas.map((item) => (
          <LinhaDeFila
            key={item.turmaId}
            titulo={item.titulo}
            meta={`${item.texto} Responsável: ${item.responsavel}.`}
            extra={
              <>
                {item.ultimoLembrete ? <p className="text-xs text-muted-foreground">{item.ultimoLembrete}</p> : null}
                {item.motivoBloqueio ? <p className="text-xs text-amber-800">{item.motivoBloqueio}</p> : null}
              </>
            }
            acoes={
              <>
                <Button variant="outline" disabled={!item.podeFinalizarDireto || ocupado} onClick={() => void agir(() => finalizar.mutateAsync({ turmaId: item.turmaId, direto: true }))}>
                  Finalizar direto
                </Button>
                <Button disabled={ocupado} onClick={() => void agir(() => lembrar.mutateAsync(item.turmaId))}>Lembrar responsável</Button>
              </>
            }
          />
        ))
      ) : (
        <SemItens>Nenhuma lista atrasada. Tudo dentro do prazo.</SemItens>
      )}
    </ul>
  );
}

type PedidoMotivo = { tipo: "reprovar-cadastro" | "devolver-agendamento"; id: string; titulo: string };

/** T10 · Painel da Gestão de Pessoas: filas de aprovação e de finalização, com a ação ao lado de cada item. */
export function PainelGestao() {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...painelGestaoQuery(userId ?? ""), enabled: !!userId });
  const [fila, setFila] = useState<FilaGestao>("listas");
  const [retorno, setRetorno] = useState<Retorno | null>(null);
  const [pedido, setPedido] = useState<PedidoMotivo | null>(null);

  const decidir = useDecidirCadastro(userId ?? "");
  const aprovarAgendamento = useAprovarAgendamento(userId ?? "");
  const devolver = useDevolverAgendamento(userId ?? "");
  const ocupado = decidir.isPending || aprovarAgendamento.isPending || devolver.isPending;

  const painel: DadosPainel | undefined = consulta.data;

  if (consulta.isPending) {
    return <div className="space-y-4" aria-busy="true" aria-label="Carregando o painel"><Skeleton className="h-12 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }
  if (!painel || !userId) {
    return (
      <Aviso tom="alerta" titulo="Não foi possível carregar o painel">
        Tente novamente em instantes.{" "}
        <button type="button" className="font-bold underline" onClick={() => void consulta.refetch()}>Recarregar</button>
      </Aviso>
    );
  }

  async function agir(acao: () => Promise<{ mensagem: string }>) {
    setRetorno(null);
    try {
      setRetorno({ tom: "sucesso", texto: (await acao()).mensagem });
    } catch (erro) {
      setRetorno({ tom: "erro", texto: mensagemDeErro(erro) });
    }
  }

  async function confirmarMotivo(motivo: string) {
    const atual = pedido;
    setPedido(null);
    if (!atual) return;
    if (atual.tipo === "reprovar-cadastro") await agir(() => decidir.mutateAsync({ treinamentoId: atual.id, decisao: "reprovar", motivo }));
    else await agir(() => devolver.mutateAsync({ agendamentoId: atual.id, motivo }));
  }

  return (
    <div className="space-y-6">
      <TituloSecao rotulo="Gestão de Pessoas">
        O que está <span className="text-gradient">esperando por você</span>
      </TituloSecao>

      <div role="tablist" aria-label="Filas da Gestão de Pessoas" className="flex flex-wrap gap-2.5">
        {FILAS.map((item) => {
          const ativa = item.id === fila;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={ativa}
              onClick={() => { setFila(item.id); setRetorno(null); }}
              className={cn(
                "flex items-center gap-2.5 rounded-full border px-4 py-2 text-sm font-bold transition-colors",
                ativa ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/50",
              )}
            >
              {item.rotulo}
              <span className={cn("inline-flex min-w-6 justify-center rounded-full px-1.5 text-xs", ativa ? "bg-white/25" : "bg-muted text-muted-foreground")}>{painel.contagens[item.id]}</span>
            </button>
          );
        })}
      </div>

      {retorno ? (
        <div role={retorno.tom === "erro" ? "alert" : "status"}>
          <Aviso tom={retorno.tom}>{retorno.texto}</Aviso>
        </div>
      ) : null}

      <div role="tabpanel" aria-label={FILAS.find((f) => f.id === fila)?.rotulo}>
        {fila === "cadastros" ? (
          <ul className="glass-card rounded-lg" aria-label="Cadastros para aprovar">
            {painel.cadastros.length ? (
              painel.cadastros.map((cadastro) => (
                <LinhaDeFila
                  key={cadastro.id}
                  titulo={cadastro.titulo}
                  meta={cadastro.meta}
                  extra={
                    cadastro.linkVideoValidacao ? (
                      <p className="text-xs">
                        <External href={cadastro.linkVideoValidacao} className="font-bold text-secondary underline">Abrir o link do vídeo para validação</External>
                      </p>
                    ) : null
                  }
                  acoes={
                    <>
                      <Link to="/treinamentos/gerenciar/cadastro/$treinamentoId" params={{ treinamentoId: cadastro.id }} className="text-sm font-bold text-secondary underline-offset-4 hover:underline">Ver detalhes</Link>
                      <Button variant="outline" disabled={ocupado} onClick={() => setPedido({ tipo: "reprovar-cadastro", id: cadastro.id, titulo: cadastro.titulo })}>Reprovar</Button>
                      <Button disabled={ocupado} onClick={() => void agir(() => decidir.mutateAsync({ treinamentoId: cadastro.id, decisao: "aprovar" }))}>Aprovar</Button>
                    </>
                  }
                />
              ))
            ) : (
              <SemItens>Nenhum cadastro aguardando aprovação.</SemItens>
            )}
          </ul>
        ) : null}

        {fila === "agendamentos" ? (
          <ul className="glass-card rounded-lg" aria-label="Agendamentos para aprovar">
            {painel.agendamentos.length ? (
              painel.agendamentos.map((agendamento) => (
                <LinhaDeFila
                  key={agendamento.id}
                  titulo={agendamento.titulo}
                  meta={agendamento.meta}
                  acoes={
                    <>
                      <Link to="/treinamentos/gerenciar/agendamento/$agendamentoId" params={{ agendamentoId: agendamento.id }} className="text-sm font-bold text-secondary underline-offset-4 hover:underline">Ver detalhes</Link>
                      <Button variant="outline" disabled={ocupado} onClick={() => setPedido({ tipo: "devolver-agendamento", id: agendamento.id, titulo: agendamento.titulo })}>Devolver</Button>
                      <Button disabled={ocupado} onClick={() => void agir(() => aprovarAgendamento.mutateAsync(agendamento.id))}>Aprovar</Button>
                    </>
                  }
                />
              ))
            ) : (
              <SemItens>Nenhum agendamento aguardando aprovação.</SemItens>
            )}
          </ul>
        ) : null}

        {fila === "listas" ? <FilaListas listas={painel.listas} userId={userId} aoRetornar={setRetorno} /> : null}
        {fila === "atrasadas" ? <FilaAtrasadas atrasadas={painel.atrasadas} userId={userId} aoRetornar={setRetorno} /> : null}
      </div>

      <DialogoMotivo
        aberto={pedido !== null}
        titulo={pedido?.tipo === "reprovar-cadastro" ? `Reprovar o cadastro de ${pedido.titulo}?` : `Devolver o agendamento de ${pedido?.titulo ?? ""}?`}
        descricao={
          pedido?.tipo === "reprovar-cadastro"
            ? "O responsável verá o motivo no cadastro. Treinamento reprovado não pode ser agendado."
            : "O agendamento volta para o responsável com o motivo. Ele ajusta e reenvia para a sua aprovação."
        }
        confirmar={pedido?.tipo === "reprovar-cadastro" ? "Reprovar cadastro" : "Devolver agendamento"}
        enviando={ocupado}
        aoFechar={() => setPedido(null)}
        aoConfirmar={(motivo) => void confirmarMotivo(motivo)}
      />
    </div>
  );
}
