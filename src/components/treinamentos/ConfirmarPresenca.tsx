import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, Play } from "lucide-react";

import { Aviso, External, TextoRico } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/hooks/useAuth";
import { presencaQuery, useResponderPresenca } from "@/hooks/useTreinamentosColaborador";
import type { DetalhePresenca } from "@/lib/treinamentos-colaborador.rules";

function Voltar() {
  return (
    <Link to="/treinamentos/meus" className="text-sm font-bold text-secondary underline-offset-4 hover:underline">
      ‹ Voltar para Meus treinamentos
    </Link>
  );
}

function Cabecalho({ rotulo, titulo, subtitulo }: { rotulo: string; titulo: string; subtitulo?: string }) {
  return (
    <div className="space-y-1.5">
      <p className="uppercase-tracked text-primary">{rotulo}</p>
      <h1 className="font-display text-3xl font-bold">{titulo}</h1>
      {subtitulo ? <p className="text-sm text-muted-foreground">{subtitulo}</p> : null}
    </div>
  );
}

function Pergunta({
  detalhe, pergunta, textoSim, textoNao, rodape, userId,
}: { detalhe: DetalhePresenca; pergunta: string; textoSim: string; textoNao: string; rodape: string; userId: string }) {
  const responder = useResponderPresenca(userId, detalhe.turmaId);
  return (
    <section className="glass-card space-y-4 rounded-lg p-6">
      <h2 className="font-display text-xl font-bold">{pergunta}</h2>
      <div className="flex flex-wrap gap-3">
        <Button size="lg" disabled={responder.isPending} onClick={() => responder.mutate("Sim")}>{textoSim}</Button>
        <Button size="lg" variant="outline" disabled={responder.isPending} onClick={() => responder.mutate("Nao")}>{textoNao}</Button>
      </div>
      {responder.isError ? (
        <p role="alert" className="text-sm font-medium text-destructive">{responder.error instanceof Error ? responder.error.message : "Não foi possível registrar sua resposta."}</p>
      ) : null}
      <p className="text-[13px] text-muted-foreground">{rodape}</p>
    </section>
  );
}

function Resultado({ detalhe, video }: { detalhe: DetalhePresenca; video: boolean }) {
  switch (detalhe.estado) {
    case "sim":
      return (
        <Aviso tom="sucesso" titulo={video ? "Confirmação registrada" : "Presença confirmada"}>
          {detalhe.respondidoQuando ? `Registrada ${detalhe.respondidoQuando}. ` : ""}Os pontos entram quando a Gestão de Pessoas finalizar o treinamento.
        </Aviso>
      );
    case "nao":
      return (
        <Aviso titulo={video ? "Resposta registrada: não assisti" : "Resposta registrada: não participei"}>
          {video ? "Sua presença nesta vídeo aula fica como Faltou." : "Sua presença nesta turma fica como Faltou."}
        </Aviso>
      );
    case "encerrado":
      return (
        <section className="glass-card space-y-3.5 rounded-lg p-6">
          <p className="inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground">Prazo encerrado em {detalhe.encerradoEm}</p>
          <h2 className="font-display text-xl font-bold">Não é mais possível responder</h2>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" disabled>{video ? "Sim, assisti todo o vídeo" : "Sim, participei"}</Button>
            <Button size="lg" variant="outline" disabled>{video ? "Não assisti" : "Não participei"}</Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Você não respondeu dentro do prazo, então sua presença {video ? "nesta vídeo aula" : "nesta turma"} ficou como <strong className="text-destructive">Faltou</strong>. Pela regra, não existe confirmação fora do prazo.
          </p>
        </section>
      );
    case "indisponivel":
      return (
        <Aviso tom="alerta" titulo="Ainda não é possível responder">
          O responsável ainda não confirmou a lista desta turma, ou você não foi marcado(a) como participante. Quando for marcado(a), você recebe um aviso aqui no portal.
        </Aviso>
      );
    default:
      return null;
  }
}

/** T2 · Confirmar presença (presencial, híbrido e online) e T3 · Vídeo aula, na mesma estrutura de dupla confirmação. */
export function ConfirmarPresenca({ turmaId }: { turmaId: string }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...presencaQuery(userId ?? "", turmaId), enabled: !!userId });
  const detalhe = consulta.data;

  if (consulta.isPending) return <div className="max-w-3xl space-y-4" aria-busy="true" aria-label="Carregando"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-48 w-full" /></div>;
  if (!detalhe) {
    return (
      <div className="max-w-3xl space-y-5">
        <Voltar />
        <Aviso tom="alerta" titulo="Treinamento não encontrado">Não achamos esta turma na sua lista de treinamentos.</Aviso>
      </div>
    );
  }

  const video = detalhe.tipo === "video";
  const pendente = detalhe.estado === "pendente";

  return (
    <div className={video ? "max-w-4xl space-y-5" : "max-w-3xl space-y-5"}>
      <Voltar />
      {video ? (
        <Cabecalho rotulo="Vídeo aula" titulo={detalhe.titulo} subtitulo={`Responsável: ${detalhe.responsavel} · Assista e responda ${detalhe.prazoRotulo.charAt(0).toLowerCase()}${detalhe.prazoRotulo.slice(1)}.`} />
      ) : (
        <Cabecalho rotulo="Confirmar presença" titulo={detalhe.titulo} />
      )}

      {video ? (
        <section className="glass-card space-y-4 rounded-lg p-6">
          <div role="img" aria-label="Área do vídeo" className="flex aspect-video flex-col items-center justify-center gap-3 rounded-lg bg-secondary text-secondary-foreground">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground"><Play className="h-6 w-6 fill-current" aria-hidden /></span>
            {detalhe.linkVideo ? (
              <Button asChild variant="secondary"><External href={detalhe.linkVideo}>Abrir vídeo</External></Button>
            ) : (
              <span className="text-sm">O link do vídeo está na mensagem do responsável.</span>
            )}
          </div>
          {detalhe.mensagem ? (
            <div className="rounded-md bg-muted px-4 py-3 text-sm text-foreground">
              <strong>Mensagem do responsável:</strong>
              <TextoRico html={detalhe.mensagem} className="mt-2 text-foreground" />
            </div>
          ) : null}
          <p className="text-[13px] text-muted-foreground">O vídeo não abre? Confira se você está logado com a conta da Cronos ou fale com o responsável.</p>
        </section>
      ) : (
        <section className="glass-card rounded-lg p-6">
          <dl className="grid grid-cols-[140px_minmax(0,1fr)] gap-y-3 text-sm">
            <dt className="text-muted-foreground">Turma</dt><dd className="font-bold">{detalhe.turma}</dd>
            <dt className="text-muted-foreground">Data e horário</dt><dd>{detalhe.dataHorario}</dd>
            <dt className="text-muted-foreground">Local</dt><dd>{detalhe.local}</dd>
            <dt className="text-muted-foreground">Instrutor</dt><dd>{detalhe.instrutor}</dd>
            <dt className="text-muted-foreground">Responsável</dt><dd>{detalhe.responsavel}</dd>
          </dl>
        </section>
      )}

      {pendente && !video ? (
        <section className="flex items-center gap-3 rounded-lg bg-amber-100 px-4 py-3.5 text-sm text-amber-950">
          <Clock className="h-5 w-5 shrink-0" aria-hidden />
          <p><strong>{detalhe.prazoRotulo}.</strong> São 24 horas úteis a partir do fim da turma, sem contar fim de semana e feriados.</p>
        </section>
      ) : null}

      {pendente && userId ? (
        video ? (
          <Pergunta
            detalhe={detalhe} userId={userId} pergunta="Você assistiu todo o vídeo deste treinamento?"
            textoSim="Sim, assisti todo o vídeo" textoNao="Não assisti"
            rodape={`Depois de ${detalhe.prazoRotulo.replace(/^Até /, "")} esta opção fica indisponível, e quem não responder fica como Faltou.`}
          />
        ) : (
          <Pergunta
            detalhe={detalhe} userId={userId} pergunta="Você participou deste treinamento?"
            textoSim="Sim, participei" textoNao="Não participei"
            rodape="A resposta é sua responsabilidade. Depois do prazo esta opção fica indisponível, e quem não responder fica como Faltou."
          />
        )
      ) : (
        <Resultado detalhe={detalhe} video={video} />
      )}
    </div>
  );
}
