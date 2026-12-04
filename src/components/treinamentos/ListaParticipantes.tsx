import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Selo } from "@/components/treinamentos/comuns";
import { CabecalhoTela, CarregandoTela, NaoEncontrado, VoltarParaGerenciar } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useAuth";
import { listaQuery, useConfirmarParticipantes, useEnviarLista } from "@/hooks/useTreinamentosResponsavel";
import { MAX_OBSERVACAO_GP, type DetalheLista } from "@/lib/treinamentos-responsavel.rules";
import { cn } from "@/lib/utils";

const FUNDO_BANNER = {
  alerta: "bg-amber-100 text-amber-950",
  marca: "bg-primary/10 text-foreground",
  sucesso: "bg-emerald-100 text-emerald-900",
  neutro: "bg-muted text-foreground",
  erro: "bg-rose-100 text-rose-900",
  info: "bg-sky-100 text-sky-900",
} as const;

function Etapas({ etapas }: { etapas: DetalheLista["etapas"] }) {
  return (
    <ol aria-label="Etapas" className={cn("grid gap-2", etapas.length === 3 ? "grid-cols-3" : "grid-cols-2 md:grid-cols-4")}>
      {etapas.map((etapa) => (
        <li
          key={etapa.rotulo}
          aria-current={etapa.estado === "atual" ? "step" : undefined}
          className={cn(
            "border-t-4 pt-2 text-[13px]",
            etapa.estado === "futura" ? "border-border text-muted-foreground" : "border-primary",
            etapa.estado === "atual" ? "font-bold text-foreground" : etapa.estado === "feita" ? "text-foreground" : "",
          )}
        >
          {etapa.rotulo}
        </li>
      ))}
    </ol>
  );
}

function Acoes({ lista, userId, desmarcados }: { lista: DetalheLista; userId: string; desmarcados: Set<string> }) {
  const confirmar = useConfirmarParticipantes(userId, lista.turmaId);
  const enviar = useEnviarLista(userId, lista.turmaId);
  const [observacao, setObservacao] = useState("");
  const erro = (confirmar.error ?? enviar.error) as Error | null;
  const mensagemErro = erro ? (erro.message || "Não foi possível concluir. Tente novamente.") : null;

  const marcados = lista.linhas.filter((linha) => !desmarcados.has(linha.presencaId));

  if (lista.acao === "confirmar") {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-2xl text-[13px] text-muted-foreground">
            Desmarcados ficam como Faltou e não recebem o aviso. Alguém participou e não está na lista? Avise a Gestão de Pessoas.
          </p>
          <Button size="lg" disabled={confirmar.isPending || marcados.length === 0} onClick={() => confirmar.mutate(marcados.map((linha) => linha.presencaId))}>
            {confirmar.isPending ? "Confirmando…" : `Confirmar participantes (${marcados.length})`}
          </Button>
        </div>
        {mensagemErro ? <p role="alert" className="text-sm font-medium text-destructive">{mensagemErro}</p> : null}
      </div>
    );
  }
  if (lista.acao === "aguardar-prazo") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted-foreground">{lista.liberaEm}</p>
        <Button size="lg" disabled>Enviar para a Gestão de Pessoas</Button>
      </div>
    );
  }
  if (lista.acao === "enviar") {
    return (
      <section className="glass-card space-y-3 rounded-lg p-5">
        <label htmlFor="observacao-gp" className="text-sm font-bold">Observação para a Gestão de Pessoas (opcional)</label>
        <textarea
          id="observacao-gp"
          rows={3}
          maxLength={MAX_OBSERVACAO_GP}
          value={observacao}
          onChange={(evento) => setObservacao(evento.target.value)}
          className="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm"
        />
        {mensagemErro ? <p role="alert" className="text-sm font-medium text-destructive">{mensagemErro}</p> : null}
        <div className="flex justify-end">
          <Button size="lg" disabled={enviar.isPending} onClick={() => enviar.mutate(observacao)}>
            {enviar.isPending ? "Enviando…" : "Enviar para a Gestão de Pessoas"}
          </Button>
        </div>
      </section>
    );
  }
  return lista.observacao ? (
    <section className="glass-card space-y-1 rounded-lg p-5 text-sm">
      <h2 className="font-bold">Observação enviada à Gestão de Pessoas</h2>
      <p className="whitespace-pre-line text-muted-foreground">{lista.observacao}</p>
    </section>
  ) : null;
}

/** T9 · Lista de participantes: marcar quem participou, acompanhar as respostas e enviar à Gestão de Pessoas. */
export function ListaParticipantes({ turmaId }: { turmaId: string }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...listaQuery(userId ?? "", turmaId), enabled: !!userId });
  const [desmarcados, setDesmarcados] = useState<Set<string>>(new Set());
  const lista = consulta.data;

  if (consulta.isPending) return <CarregandoTela rotulo="Carregando a lista" />;
  if (!lista || !userId) {
    return <NaoEncontrado titulo="Lista não encontrada">Esta turma não existe ou você não tem acesso à lista de participantes dela.</NaoEncontrado>;
  }

  const editavel = lista.acao === "confirmar";
  const antesDaTurma = lista.etapas.every((etapa) => etapa.estado === "futura");
  const alternar = (presencaId: string) =>
    setDesmarcados((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(presencaId)) proximo.delete(presencaId);
      else proximo.add(presencaId);
      return proximo;
    });

  return (
    <div className="space-y-5">
      <VoltarParaGerenciar />
      <CabecalhoTela
        rotulo="Lista de participantes"
        titulo={lista.titulo}
        subtitulo={lista.subtitulo}
        direita={<Selo tom={lista.status.tom} className="px-3 py-1.5 text-[13px]">{lista.status.rotulo}</Selo>}
      />
      <Etapas etapas={lista.etapas} />
      <section role="status" className={cn("rounded-lg px-5 py-3.5 text-sm", FUNDO_BANNER[lista.banner.tom])}>{lista.banner.texto}</section>

      <section className="glass-card overflow-x-auto rounded-lg" aria-label="Participantes">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
              {lista.video ? null : <th scope="col" className="w-[140px] px-5 py-3.5 font-semibold">Participou</th>}
              <th scope="col" className="px-5 py-3.5 font-semibold">Nome</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">E-mail</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Departamento</th>
              <th scope="col" className="px-5 py-3.5 font-semibold">Resposta do participante</th>
            </tr>
          </thead>
          <tbody>
            {lista.linhas.map((linha) => {
              const marcado = editavel ? !desmarcados.has(linha.presencaId) : linha.marcado;
              return (
                <tr key={linha.presencaId} className="border-t border-border">
                  {lista.video ? null : (
                    <td className="px-5 py-2.5">
                      <label className={cn("flex min-h-8 items-center gap-2", editavel ? "cursor-pointer" : "cursor-default")}>
                        <input
                          type="checkbox"
                          checked={marcado}
                          disabled={!editavel}
                          onChange={() => alternar(linha.presencaId)}
                          aria-label={`${linha.nome} participou`}
                          className="h-5 w-5 accent-primary"
                        />
                        <span className="text-xs text-muted-foreground">{antesDaTurma ? "—" : marcado ? "Marcado" : "Desmarcado"}</span>
                      </label>
                    </td>
                  )}
                  <th scope="row" className="px-5 py-2.5 text-left font-bold">{linha.nome}</th>
                  <td className="px-5 py-2.5 text-muted-foreground">{linha.email}</td>
                  <td className="px-5 py-2.5">{linha.departamento}</td>
                  <td className="px-5 py-2.5">
                    <Selo tom={editavel && !marcado ? "erro" : linha.resposta.tom} className="whitespace-nowrap">
                      {editavel && !marcado ? "Faltou (desmarcado)" : linha.resposta.rotulo}
                    </Selo>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <Acoes key={`${lista.turmaId}-${lista.acao}`} lista={lista} userId={userId} desmarcados={desmarcados} />
    </div>
  );
}
