import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useEffect, useId, useState, type FormEvent } from "react";

import { Aviso, Selo } from "@/components/treinamentos/comuns";
import { Campo, CabecalhoTela, CarregandoTela, ListaDeErros, NaoEncontrado, VoltarParaGerenciar } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/hooks/useAuth";
import { buscaProfissionaisQuery, formularioAgendamentoQuery, useSalvarAgendamento } from "@/hooks/useTreinamentosResponsavel";
import { LIMITES_CADASTRO, SALAS_SUGERIDAS, type PessoaOpcao, type TurmaFormularioUI } from "@/lib/treinamentos-cadastro.rules";
import { MAX_TURMAS_AGENDAMENTO } from "@/lib/treinamentos.rules";
import type { DadosFormularioAgendamento } from "@/lib/treinamentos-responsavel.functions";

const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground";

const turmaVazia = (): TurmaFormularioUI => ({ data: "", inicio: "", fim: "", sala: "", participantes: [] });

/** Valor com atraso, para a busca de participantes não consultar o servidor a cada tecla. */
function useAtraso(valor: string, ms = 250): string {
  const [atrasado, setAtrasado] = useState(valor);
  useEffect(() => {
    const id = window.setTimeout(() => setAtrasado(valor), ms);
    return () => window.clearTimeout(id);
  }, [valor, ms]);
  return atrasado;
}

function SeletorParticipantes({
  userId, selecionados, foraDaBusca, onChange, rotulo,
}: { userId: string; selecionados: PessoaOpcao[]; foraDaBusca: string[]; onChange: (pessoas: PessoaOpcao[]) => void; rotulo: string }) {
  const [busca, setBusca] = useState("");
  const termo = useAtraso(busca.trim());
  const idLista = useId();
  const excluir = [...selecionados.map((p) => p.email), ...foraDaBusca];
  const consulta = useQuery({ ...buscaProfissionaisQuery(userId, termo, excluir), enabled: termo.length >= 2 });
  const resultados = termo.length >= 2 ? consulta.data ?? [] : [];

  return (
    <div className="space-y-2.5">
      <Campo rotulo={rotulo}>
        <Input
          type="search"
          role="combobox"
          aria-expanded={resultados.length > 0}
          aria-controls={idLista}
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
      <p className="text-[13px] text-muted-foreground">
        {selecionados.length === 1 ? "1 participante." : `${selecionados.length} participantes.`} Nome, e-mail e departamento vêm da lista Profissionais Brasil.
      </p>
    </div>
  );
}

const STATUS_AGENDAMENTO = {
  Pendente: { rotulo: "Devolvido pela GP", tom: "alerta" },
  "Aguardando aprovação GP": { rotulo: "Aguardando aprovação GP", tom: "neutro" },
  Aprovado: { rotulo: "Aprovado", tom: "sucesso" },
  Reprovado: { rotulo: "Reprovado", tom: "erro" },
  Cancelado: { rotulo: "Cancelado", tom: "erro" },
} as const;

function Formulario({ dados, userId, agendamentoId, treinamentoInicial }: { dados: DadosFormularioAgendamento; userId: string; agendamentoId?: string; treinamentoInicial?: string }) {
  const navigate = useNavigate();
  const salvar = useSalvarAgendamento(userId);
  const existente = dados.agendamento;
  const editavel = existente ? existente.editavel.pode : true;

  const [treinamentoId, setTreinamentoId] = useState(existente?.formulario.treinamentoId ?? (dados.treinamentos.some((t) => t.id === treinamentoInicial) ? treinamentoInicial! : ""));
  const [turmas, setTurmas] = useState<TurmaFormularioUI[]>(existente?.formulario.turmas.length ? existente.formulario.turmas : [turmaVazia()]);
  const [mensagem, setMensagem] = useState(existente?.formulario.mensagemVideoAula ?? "");
  const [prazoVideo, setPrazoVideo] = useState(existente?.formulario.prazoVideoData ?? "");
  const [erros, setErros] = useState<string[]>([]);

  const treinamento = dados.treinamentos.find((t) => t.id === treinamentoId);
  const video = treinamento?.formato === "Vídeo aula";
  const usaSala = treinamento?.formato === "Presencial" || treinamento?.formato === "Híbrido";
  const mudar = (indice: number, parte: Partial<TurmaFormularioUI>) => setTurmas((atual) => atual.map((t, i) => (i === indice ? { ...t, ...parte } : t)));

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setErros([]);
    if (!treinamento) {
      setErros(["Escolha o treinamento."]);
      return;
    }
    try {
      const resultado = await salvar.mutateAsync({
        ...(agendamentoId ? { agendamentoId } : {}),
        formulario: {
          treinamentoId: treinamento.id,
          turmas: (video ? turmas.slice(0, 1) : turmas).map((t) => ({ ...t, participantes: t.participantes.map((p) => p.email) })),
          mensagemVideoAula: video ? mensagem : "",
          prazoVideoData: video ? prazoVideo : "",
        },
      });
      if (resultado.ok) await navigate({ to: "/treinamentos/gerenciar" });
      else setErros(resultado.erros);
    } catch (erro) {
      setErros([erro instanceof Error && erro.message ? erro.message : "Não foi possível enviar o agendamento. Tente novamente."]);
    }
  }

  const status = existente ? STATUS_AGENDAMENTO[existente.status] : null;

  return (
    <form onSubmit={(evento) => void enviar(evento)} className="max-w-4xl space-y-6" noValidate>
      <VoltarParaGerenciar />
      <CabecalhoTela
        rotulo="Etapa 02"
        titulo={existente ? `Agendamento: ${existente.treinamentoTitulo}` : "Agendar turmas"}
        subtitulo={
          video
            ? "Vídeo aula tem uma única lista de participantes. Ao enviar, o agendamento vai para a aprovação da Gestão de Pessoas e o aviso sai depois da aprovação."
            : `Até ${MAX_TURMAS_AGENDAMENTO} turmas. Ao enviar, o agendamento vai para a aprovação da Gestão de Pessoas e os convites do Teams saem depois da aprovação.`
        }
        direita={status ? <Selo tom={status.tom} className="px-3 py-1.5 text-[13px]">{status.rotulo}</Selo> : undefined}
      />

      {existente && !existente.editavel.pode ? <Aviso tom="alerta" titulo="Somente consulta">{existente.editavel.motivo}</Aviso> : null}
      {existente?.motivo ? <Aviso tom={existente.status === "Pendente" ? "alerta" : "erro"} titulo={existente.status === "Pendente" ? "A Gestão de Pessoas devolveu o agendamento. Ajuste e reenvie." : "Motivo"}>{existente.motivo}</Aviso> : null}

      <fieldset disabled={!editavel} className="min-w-0 space-y-6 border-0 p-0">
        <Campo rotulo="Treinamento">
          <select className={SELECT} value={treinamentoId} disabled={!!existente} onChange={(e) => setTreinamentoId(e.target.value)}>
            <option value="">Escolha um treinamento aprovado</option>
            {dados.treinamentos.map((opcao) => <option key={opcao.id} value={opcao.id}>{opcao.titulo} ({opcao.meta})</option>)}
          </select>
        </Campo>
        {!existente && dados.treinamentos.length === 0 ? (
          <Aviso tom="alerta" titulo="Nenhum treinamento aprovado para agendar">
            Cadastre um treinamento e espere a aprovação da Gestão de Pessoas, ou escolha um do <Link to="/treinamentos/gerenciar/catalogo" className="font-bold underline">Catálogo</Link>.
          </Aviso>
        ) : null}

        {treinamento && !video ? (
          <>
            {turmas.map((turma, indice) => (
              <section key={indice} className="glass-card space-y-4 rounded-lg p-6" aria-label={`Turma ${indice + 1}`}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg font-bold">Turma {indice + 1}</h2>
                  {turmas.length > 1 && editavel ? (
                    <button type="button" className="text-[13px] font-bold text-destructive underline-offset-4 hover:underline" onClick={() => setTurmas((atual) => atual.filter((_, i) => i !== indice))}>
                      Remover turma
                    </button>
                  ) : null}
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Campo rotulo="Data"><Input type="date" value={turma.data} onChange={(e) => mudar(indice, { data: e.target.value })} /></Campo>
                  <Campo rotulo="Início"><Input type="time" value={turma.inicio} onChange={(e) => mudar(indice, { inicio: e.target.value })} /></Campo>
                  <Campo rotulo="Fim"><Input type="time" value={turma.fim} onChange={(e) => mudar(indice, { fim: e.target.value })} /></Campo>
                  {usaSala ? (
                    <Campo rotulo="Sala">
                      <Input list={`salas-${indice}`} maxLength={LIMITES_CADASTRO.sala} placeholder="Ex.: Sala de Treinamento" value={turma.sala} onChange={(e) => mudar(indice, { sala: e.target.value })} />
                      <datalist id={`salas-${indice}`}>{SALAS_SUGERIDAS.map((sala) => <option key={sala} value={sala} />)}</datalist>
                    </Campo>
                  ) : (
                    <div className="flex flex-col justify-end text-[13px] text-muted-foreground">Online (Microsoft Teams): o convite sai depois da aprovação.</div>
                  )}
                </div>
                <SeletorParticipantes
                  userId={userId}
                  rotulo="Participantes"
                  selecionados={turma.participantes}
                  foraDaBusca={turmas.flatMap((outra, i) => (i === indice ? [] : outra.participantes.map((p) => p.email)))}
                  onChange={(participantes) => mudar(indice, { participantes })}
                />
              </section>
            ))}
            {editavel && turmas.length < MAX_TURMAS_AGENDAMENTO ? (
              <Button type="button" variant="outline" onClick={() => setTurmas((atual) => [...atual, turmaVazia()])}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Adicionar turma ({turmas.length} de {MAX_TURMAS_AGENDAMENTO})
              </Button>
            ) : null}
          </>
        ) : null}

        {treinamento && video ? (
          <section className="glass-card space-y-4 rounded-lg p-6" aria-label="Vídeo aula">
            <h2 className="font-display text-lg font-bold">Vídeo aula</h2>
            <Campo rotulo="Mensagem aos participantes" ajuda="Inclua o link (https) do vídeo. Ele aparece para quem for convidado.">
              <Textarea rows={3} maxLength={LIMITES_CADASTRO.mensagemVideo} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
            </Campo>
            <Campo rotulo="Prazo para assistir (opcional)" ajuda="Sem prazo, os participantes têm 7 dias depois da aprovação." className="max-w-xs">
              <Input type="date" value={prazoVideo} onChange={(e) => setPrazoVideo(e.target.value)} />
            </Campo>
            <SeletorParticipantes
              userId={userId}
              rotulo="Participantes"
              selecionados={turmas[0]?.participantes ?? []}
              foraDaBusca={[]}
              onChange={(participantes) => mudar(0, { participantes })}
            />
          </section>
        ) : null}
      </fieldset>

      <Aviso>Antes da data da turma você pode incluir ou remover participantes. Depois que a turma aconteceu, só a Gestão de Pessoas inclui alguém.</Aviso>

      <ListaDeErros erros={erros} />

      <div className="flex flex-wrap justify-end gap-3">
        <Button asChild variant="outline" size="lg"><Link to="/treinamentos/gerenciar">{editavel ? "Cancelar" : "Voltar"}</Link></Button>
        {editavel ? (
          <Button type="submit" size="lg" disabled={salvar.isPending || !treinamento}>
            {salvar.isPending ? "Enviando…" : existente ? "Salvar alterações" : "Enviar para aprovação da GP"}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

/** T8 · Etapa 2: agendar até cinco turmas de um treinamento aprovado (ou editar um agendamento antes da data). */
export function AgendarTurmas({ agendamentoId, treinamentoInicial }: { agendamentoId?: string; treinamentoInicial?: string }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...formularioAgendamentoQuery(userId ?? "", agendamentoId), enabled: !!userId });

  if (consulta.isPending) return <CarregandoTela rotulo="Carregando o agendamento" />;
  if (!consulta.data || !userId) {
    return <NaoEncontrado titulo="Agendamento não encontrado">Este agendamento não existe ou você não tem acesso a ele.</NaoEncontrado>;
  }
  return (
    <Formulario
      key={agendamentoId ?? "novo"}
      dados={consulta.data}
      userId={userId}
      {...(agendamentoId ? { agendamentoId } : {})}
      {...(treinamentoInicial ? { treinamentoInicial } : {})}
    />
  );
}
