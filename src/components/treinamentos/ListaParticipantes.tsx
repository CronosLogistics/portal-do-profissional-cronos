import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { Selo } from "@/components/treinamentos/comuns";
import { CabecalhoTela, CarregandoTela, NaoEncontrado, VoltarParaGerenciar } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useAuth";
import { listaQuery, useEnviarLista, useEnviarListaResponsavel } from "@/hooks/useTreinamentosResponsavel";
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

function rotuloDoEnvio(lista: DetalheLista, presentes: number): string {
  if (lista.acao === "concluir-conferencia") return `Concluir conferência (${presentes} ${presentes === 1 ? "presente" : "presentes"})`;
  if (lista.soOnline || presentes === 0) return `Enviar lista para a Gestão de Pessoas (${presentes} ${presentes === 1 ? "presente" : "presentes"})`;
  return `Enviar lista para assinatura (${presentes} ${presentes === 1 ? "presente" : "presentes"})`;
}

function Acoes({ lista, userId, marcados }: { lista: DetalheLista; userId: string; marcados: string[] }) {
  const enviarResponsavel = useEnviarListaResponsavel(userId, lista.turmaId);
  const enviarVideo = useEnviarLista(userId, lista.turmaId);
  const [observacao, setObservacao] = useState("");
  const erro = (enviarResponsavel.error ?? enviarVideo.error) as Error | null;
  const mensagemErro = erro ? (erro.message || "Não foi possível concluir. Tente novamente.") : null;
  const pendente = enviarResponsavel.isPending || enviarVideo.isPending;

  if (enviarResponsavel.isSuccess) {
    return <section role="status" className={cn("rounded-lg px-5 py-3.5 text-sm", FUNDO_BANNER.sucesso)}>{enviarResponsavel.data.mensagem}</section>;
  }
  if (lista.acao === "aguardar-prazo") return <p className="text-[13px] text-muted-foreground">{lista.liberaEm}</p>;
  if (lista.acao === "enviar-assinatura" || lista.acao === "concluir-conferencia" || lista.acao === "enviar-gp") {
    const video = lista.acao === "enviar-gp";
    return (
      <section className="glass-card space-y-3 rounded-lg p-5">
        {video ? null : (
          <p className="text-[13px] text-muted-foreground">
            Desmarcados ficam como Faltou. {lista.acao === "enviar-assinatura" && !lista.soOnline ? "Só os marcados recebem o pedido de assinatura. " : ""}
            Alguém participou e não está na lista? Só a Gestão de Pessoas inclui participantes depois da turma.
          </p>
        )}
        <label htmlFor="observacao-gp" className="block text-sm font-bold">Observação para a Gestão de Pessoas (opcional)</label>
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
          <Button
            size="lg"
            disabled={pendente}
            onClick={() => (video ? enviarVideo.mutate(observacao) : enviarResponsavel.mutate({ marcados, observacao }))}
          >
            {pendente ? "Enviando…" : video ? "Enviar para a Gestão de Pessoas" : rotuloDoEnvio(lista, marcados.length)}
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

/** T9 · Lista de presença: marcar quem participou, acompanhar as assinaturas, concluir a conferência. */
export function ListaParticipantes({ turmaId }: { turmaId: string }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...listaQuery(userId ?? "", turmaId), enabled: !!userId });
  const [alterados, setAlterados] = useState<Set<string>>(new Set());
  const lista = consulta.data;

  if (consulta.isPending) return <CarregandoTela rotulo="Carregando a lista" />;
  if (!lista || !userId) {
    return <NaoEncontrado titulo="Lista não encontrada">Esta turma não existe ou você não tem acesso à lista de participantes dela.</NaoEncontrado>;
  }

  const editavel = lista.acao === "enviar-assinatura" || lista.acao === "concluir-conferencia";
  const antesDaTurma = lista.etapas.every((etapa) => etapa.estado === "futura");
  const marcadoAgora = (linha: DetalheLista["linhas"][number]) => (editavel && alterados.has(linha.presencaId) ? !linha.marcado : linha.marcado);
  const marcados = lista.linhas.filter((linha) => !linha.instrutor && marcadoAgora(linha)).map((linha) => linha.presencaId);
  const alternar = (presencaId: string) =>
    setAlterados((atual) => {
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
              <th scope="col" className="px-5 py-3.5 font-semibold">{lista.video ? "Resposta do participante" : "Assinatura"}</th>
            </tr>
          </thead>
          <tbody>
            {lista.linhas.map((linha) => {
              const marcado = marcadoAgora(linha);
              return (
                <tr key={linha.presencaId} className="border-t border-border">
                  {lista.video ? null : (
                    <td className="px-5 py-2.5">
                      {linha.instrutor ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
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
                      )}
                    </td>
                  )}
                  <th scope="row" className="px-5 py-2.5 text-left font-bold">{linha.nome}</th>
                  <td className="px-5 py-2.5 text-muted-foreground">{linha.email}</td>
                  <td className="px-5 py-2.5">{linha.departamento}</td>
                  <td className="px-5 py-2.5">
                    <Selo tom={linha.instrutor ? "marca" : editavel && !marcado ? "erro" : linha.resposta.tom} className="whitespace-nowrap">
                      {linha.instrutor ? "Instrutor" : editavel && !marcado ? "Faltou (desmarcado)" : linha.resposta.rotulo}
                    </Selo>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <Acoes key={`${lista.turmaId}-${lista.acao}`} lista={lista} userId={userId} marcados={marcados} />
    </div>
  );
}
