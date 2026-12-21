import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { Aviso, Selo } from "@/components/treinamentos/comuns";
import { SeletorPessoas } from "@/components/treinamentos/SeletorPessoas";
import { Campo, CabecalhoTela, CarregandoTela, ListaDeErros, NaoEncontrado, VoltarParaGerenciar } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/hooks/useAuth";
import { formularioAgendamentoQuery, useSalvarAgendamento } from "@/hooks/useTreinamentosResponsavel";
import { criarIdCliente } from "@/lib/client-id";
import { duracaoDaTurmaHoras, LIMITES_CADASTRO, modalidadePadrao, salasPresenciais, type TurmaFormularioUI } from "@/lib/treinamentos-cadastro.rules";
import { rotuloDuracao } from "@/lib/treinamentos-formato";
import { MAX_TURMAS_AGENDAMENTO } from "@/lib/treinamentos.rules";
import type { DadosFormularioAgendamento } from "@/lib/treinamentos-responsavel.functions";
import { MODALIDADES_TURMA, SALA_SO_ONLINE, type DepartamentoOpcao } from "@/lib/treinamentos-types";

const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground";

/** A chave só existe na tela: mantém busca e campos de cada turma presos a ela quando outra é removida. */
type TurmaNaTela = TurmaFormularioUI & { chave: string };
const turmaVazia = (): TurmaNaTela => ({ chave: criarIdCliente(), data: "", inicio: "", fim: "", sala: "", participantes: [] });

function SeletorDepartamentos({ opcoes, selecionados, onChange }: { opcoes: readonly DepartamentoOpcao[]; selecionados: string[]; onChange: (ids: string[]) => void }) {
  const [filtro, setFiltro] = useState("");
  const termo = filtro.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const visiveis = opcoes.filter((d) => !termo || d.nome.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().includes(termo));
  const marcados = new Set(selecionados);
  return (
    <fieldset className="space-y-2">
      <legend className="text-[13px] font-bold">Departamentos (opcional)</legend>
      <Input type="search" placeholder="Filtrar departamentos" value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar departamentos" />
      <div className="max-h-44 overflow-y-auto rounded-md border border-border bg-card p-2 text-sm">
        {visiveis.length ? (
          visiveis.map((d) => (
            <label key={d.id} className="flex items-center gap-2 rounded px-2 py-1 hover:bg-muted">
              <input
                type="checkbox"
                checked={marcados.has(d.id)}
                onChange={(e) => onChange(e.target.checked ? [...selecionados, d.id] : selecionados.filter((id) => id !== d.id))}
              />
              {d.nome}
            </label>
          ))
        ) : (
          <p className="px-2 py-1 text-muted-foreground">Nenhum departamento encontrado.</p>
        )}
      </div>
      <p className="text-[13px] text-muted-foreground">
        {selecionados.length ? `${selecionados.length} selecionado${selecionados.length > 1 ? "s" : ""}: ${opcoes.filter((d) => marcados.has(d.id)).map((d) => d.nome).join(", ")}.` : "Nenhum departamento selecionado."}
      </p>
    </fieldset>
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
  const inicial = existente?.formulario;
  const editavel = existente ? existente.editavel.pode : true;

  const [treinamentoId, setTreinamentoId] = useState(inicial?.treinamentoId ?? (dados.treinamentos.some((t) => t.id === treinamentoInicial) ? treinamentoInicial! : ""));
  const [turmas, setTurmas] = useState<TurmaNaTela[]>(inicial?.turmas.length ? inicial.turmas.map((t) => ({ ...t, chave: criarIdCliente() })) : [turmaVazia()]);
  const [modalidade, setModalidade] = useState<string>(inicial?.modalidade ?? "");
  const [mensagem, setMensagem] = useState(inicial?.mensagemVideoAula ?? "");
  const [prazoVideo, setPrazoVideo] = useState(inicial?.prazoVideoData ?? "");
  const [todaEmpresa, setTodaEmpresa] = useState(inicial?.todaEmpresa ?? false);
  const [analise, setAnalise] = useState(inicial?.analiseConhecimento ?? "Não");
  const [reciclagem, setReciclagem] = useState(inicial?.necessitaReciclagem ?? "Não");
  const [dataReciclagem, setDataReciclagem] = useState(inicial?.dataReciclagem ?? "");
  const [departamentos, setDepartamentos] = useState<string[]>(inicial?.departamentosIds ?? []);
  const [erros, setErros] = useState<string[]>([]);

  const treinamento = dados.treinamentos.find((t) => t.id === treinamentoId);
  const video = treinamento?.formato === "Vídeo aula";
  const modalidadeEfetiva = modalidade || (treinamento ? modalidadePadrao(treinamento.formato) : "nao");
  const soOnline = modalidadeEfetiva === "online";
  const mudar = (chave: string, parte: Partial<TurmaFormularioUI>) => setTurmas((atual) => atual.map((t) => (t.chave === chave ? { ...t, ...parte } : t)));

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
          turmas: (video ? turmas.slice(0, 1) : turmas).map(({ chave: _chave, ...t }) => ({ ...t, participantes: video && todaEmpresa ? [] : t.participantes.map((p) => p.email) })),
          modalidade: video ? "nao" : modalidadeEfetiva,
          mensagemVideoAula: video ? mensagem : "",
          prazoVideoData: video ? prazoVideo : "",
          todaEmpresa: video && todaEmpresa,
          analiseConhecimento: analise,
          necessitaReciclagem: reciclagem,
          dataReciclagem: reciclagem === "Sim" ? dataReciclagem : "",
          departamentosIds: departamentos,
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
        <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Campo rotulo="Treinamento">
            <select className={SELECT} value={treinamentoId} disabled={!!existente} onChange={(e) => { setTreinamentoId(e.target.value); setModalidade(""); }}>
              <option value="">Escolha um treinamento aprovado</option>
              {dados.treinamentos.map((opcao) => <option key={opcao.id} value={opcao.id}>{opcao.titulo} ({opcao.meta})</option>)}
            </select>
          </Campo>
          {treinamento && !video ? (
            <Campo rotulo="Tipo de turma" ajuda={soOnline ? `Sem sala: o local fica “${SALA_SO_ONLINE}”.` : modalidadeEfetiva === "hibrido" ? "Sala e link do Teams." : "Só sala, sem link do Teams."}>
              <select className={SELECT} value={modalidadeEfetiva} onChange={(e) => setModalidade(e.target.value)}>
                {MODALIDADES_TURMA.map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>)}
              </select>
            </Campo>
          ) : null}
        </div>
        {!existente && dados.treinamentos.length === 0 ? (
          <Aviso tom="alerta" titulo="Nenhum treinamento aprovado para agendar">
            Cadastre um treinamento e espere a aprovação da Gestão de Pessoas, ou escolha um do <Link to="/treinamentos/gerenciar/catalogo" className="font-bold underline">Catálogo</Link>.
          </Aviso>
        ) : null}

        {treinamento && !video ? (
          <>
            {turmas.map((turma, indice) => {
              const duracao = duracaoDaTurmaHoras(turma.inicio, turma.fim);
              return (
                <section key={turma.chave} className="glass-card space-y-4 rounded-lg p-6" aria-label={`Turma ${indice + 1}`}>
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-bold">Turma {indice + 1}{turma.codigo ? <span className="ml-2 text-sm font-normal text-muted-foreground">({turma.codigo})</span> : null}</h2>
                    {turmas.length > 1 && editavel ? (
                      <button type="button" className="text-[13px] font-bold text-destructive underline-offset-4 hover:underline" onClick={() => setTurmas((atual) => atual.filter((t) => t.chave !== turma.chave))}>
                        Remover turma
                      </button>
                    ) : null}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Campo rotulo="Data"><Input type="date" value={turma.data} onChange={(e) => mudar(turma.chave, { data: e.target.value })} /></Campo>
                    <Campo rotulo="Início"><Input type="time" value={turma.inicio} onChange={(e) => mudar(turma.chave, { inicio: e.target.value })} /></Campo>
                    <Campo rotulo="Fim" ajuda={duracao ? `Duração: ${rotuloDuracao(duracao)}` : undefined}>
                      <Input type="time" value={turma.fim} onChange={(e) => mudar(turma.chave, { fim: e.target.value })} />
                    </Campo>
                    {soOnline ? (
                      <div className="flex flex-col justify-end text-[13px] text-muted-foreground">{SALA_SO_ONLINE}: o convite sai depois da aprovação.</div>
                    ) : (
                      <Campo rotulo="Sala">
                        <select className={SELECT} value={turma.sala} onChange={(e) => mudar(turma.chave, { sala: e.target.value })}>
                          <option value="">Escolha a sala</option>
                          {salasPresenciais(dados.salas ?? []).map((sala) => <option key={sala.id} value={sala.id}>{sala.nome}</option>)}
                        </select>
                      </Campo>
                    )}
                  </div>
                  <SeletorPessoas
                    userId={userId}
                    rotulo="Participantes"
                    selecionados={turma.participantes}
                    foraDaBusca={turmas.flatMap((outra) => (outra.chave === turma.chave ? [] : outra.participantes.map((p) => p.email)))}
                    onChange={(participantes) => mudar(turma.chave, { participantes })}
                    contagem={(n) => (n === 1 ? "1 participante." : `${n} participantes.`)}
                  />
                </section>
              );
            })}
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
            {treinamento.linkVideo ? (
              <p className="text-sm">
                Link do vídeo (do cadastro):{" "}
                <a className="break-all font-bold text-secondary underline" href={treinamento.linkVideo} target="_blank" rel="noreferrer">{treinamento.linkVideo}</a>
              </p>
            ) : (
              <Aviso tom="alerta" titulo="Cadastro sem link do vídeo">Peça à Gestão de Pessoas para incluir o link no cadastro antes de agendar.</Aviso>
            )}
            <Campo rotulo="Mensagem aos participantes (opcional)" ajuda="Vai junto com o link do vídeo no aviso.">
              <Textarea rows={3} maxLength={LIMITES_CADASTRO.mensagemVideo} value={mensagem} onChange={(e) => setMensagem(e.target.value)} />
            </Campo>
            <Campo rotulo="Prazo para assistir (opcional)" ajuda="Sem prazo, os participantes têm 7 dias depois da aprovação." className="max-w-xs">
              <Input type="date" value={prazoVideo} onChange={(e) => setPrazoVideo(e.target.value)} />
            </Campo>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={todaEmpresa} onChange={(e) => setTodaEmpresa(e.target.checked)} />
              <span>
                <span className="font-bold">Aplicar a toda a empresa</span>
                <span className="block text-[13px] text-muted-foreground">O fluxo inclui todos os profissionais ativos, menos os sócios. Não precisa escolher participantes.</span>
              </span>
            </label>
            {todaEmpresa ? null : (
              <SeletorPessoas
                userId={userId}
                rotulo="Participantes"
                selecionados={turmas[0]?.participantes ?? []}
                foraDaBusca={[]}
                onChange={(participantes) => turmas[0] && mudar(turmas[0].chave, { participantes })}
                contagem={(n) => (n === 1 ? "1 participante." : `${n} participantes.`)}
              />
            )}
          </section>
        ) : null}

        {treinamento ? (
          <section className="glass-card grid gap-4 rounded-lg p-6 md:grid-cols-2" aria-label="Análise, reciclagem e departamentos">
            <Campo rotulo="Há necessidade de análise de conhecimento?">
              <select className={SELECT} value={analise} onChange={(e) => setAnalise(e.target.value)}>
                <option value="Não">Não</option>
                <option value="Sim">Sim</option>
              </select>
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo rotulo="Necessidade de reciclagem">
                <select className={SELECT} value={reciclagem} onChange={(e) => setReciclagem(e.target.value)}>
                  <option value="Não">Não</option>
                  <option value="Sim">Sim</option>
                </select>
              </Campo>
              {reciclagem === "Sim" ? (
                <Campo rotulo="Data prevista">
                  <Input type="date" value={dataReciclagem} onChange={(e) => setDataReciclagem(e.target.value)} />
                </Campo>
              ) : null}
            </div>
            <div className="md:col-span-2">
              <SeletorDepartamentos opcoes={dados.departamentos} selecionados={departamentos} onChange={setDepartamentos} />
            </div>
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
