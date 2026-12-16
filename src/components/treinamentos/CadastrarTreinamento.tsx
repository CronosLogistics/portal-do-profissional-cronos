import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { Aviso, Selo } from "@/components/treinamentos/comuns";
import { SeletorPessoas } from "@/components/treinamentos/SeletorPessoas";
import { Campo, CabecalhoTela, CarregandoTela, ListaDeErros, NaoEncontrado, VoltarParaGerenciar } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/hooks/useAuth";
import { cadastroQuery, useCadastrarTreinamento } from "@/hooks/useTreinamentosResponsavel";
import {
  LIMITES_CADASTRO,
  OPCOES_CLASSIFICACAO_CADASTRO,
  type CampoCadastro,
  type FormularioCadastro,
  type PessoaOpcao,
} from "@/lib/treinamentos-cadastro.rules";
import { ANALISES_CONHECIMENTO, FORMATOS_TREINAMENTO, METODOLOGIAS_CADASTRO } from "@/lib/treinamentos-types";

const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground aria-[invalid=true]:border-destructive";

const VAZIO: FormularioCadastro = {
  titulo: "",
  classificacao: "",
  formato: "Presencial",
  duracao: "",
  tipoInstrutor: "Interno",
  instrutoresInternos: [],
  instrutoresExternos: "",
  objetivo: "",
  conteudoProgramatico: "",
  resultadoEsperado: "",
  localInstituicao: "Cronos Logistics",
  localRealizacao: "",
  metodologia: "",
  possuiPreRequisito: "Não",
  preRequisitos: "",
  analiseConhecimento: "Pendente de validação",
  necessitaReciclagem: "Não",
  prazoReciclagem: "",
  linkVideoValidacao: "",
  materialApoioUrl: "",
};

const FORMATO_ONLINE = new Set(["Online (Teams)", "Vídeo aula"]);

/** T7 · Etapa 1: cadastrar treinamento. A Gestão de Pessoas aprova antes de o responsável agendar turmas. */
export function CadastrarTreinamento() {
  const me = useCurrentUser();
  const userId = me.data?.id ?? "";
  const navigate = useNavigate();
  const salvar = useCadastrarTreinamento(userId);
  const [form, setForm] = useState<FormularioCadastro>(VAZIO);
  const [internos, setInternos] = useState<PessoaOpcao[]>([]);
  const [erros, setErros] = useState<string[]>([]);
  const [porCampo, setPorCampo] = useState<Partial<Record<CampoCadastro, string>>>({});
  const video = form.formato === "Vídeo aula";

  const atualizar = <Chave extends CampoCadastro>(chave: Chave, valor: FormularioCadastro[Chave]) => {
    setForm((atual) => ({ ...atual, [chave]: valor }));
    setPorCampo(({ [chave]: _resolvido, ...resto }) => resto);
  };
  const invalido = (campo: CampoCadastro) => (porCampo[campo] ? true : undefined);

  function mudarFormato(formato: string) {
    // Sem local digitado, turma online e vídeo aula já levam "Online", como no SharePoint.
    setForm((atual) => ({
      ...atual,
      formato,
      localRealizacao: !atual.localRealizacao.trim() || atual.localRealizacao === "Online" ? (FORMATO_ONLINE.has(formato) ? "Online" : "") : atual.localRealizacao,
    }));
    setPorCampo(({ formato: _f, localRealizacao: _l, linkVideoValidacao: _v, ...resto }) => resto);
  }

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setErros([]);
    setPorCampo({});
    try {
      const resultado = await salvar.mutateAsync({ ...form, instrutoresInternos: internos.map((p) => p.email) });
      if (resultado.ok) {
        await navigate({ to: "/treinamentos/gerenciar/cadastro/$treinamentoId", params: { treinamentoId: resultado.id } });
      } else {
        setPorCampo(resultado.porCampo);
        setErros(resultado.erros);
      }
    } catch (erro) {
      setErros([erro instanceof Error && erro.message ? erro.message : "Não foi possível enviar o cadastro. Tente novamente."]);
    }
  }

  return (
    <form onSubmit={(evento) => void enviar(evento)} className="max-w-3xl space-y-6" noValidate>
      <VoltarParaGerenciar />
      <CabecalhoTela
        rotulo="Etapa 01"
        titulo="Cadastrar treinamento"
        subtitulo="Os campos são os mesmos do formulário do SharePoint. Depois de enviar, a Gestão de Pessoas aprova o cadastro e você recebe o aviso para agendar as turmas."
      />

      <section className="glass-card grid gap-4 rounded-lg p-6 md:grid-cols-2" aria-label="Treinamento">
        <Campo rotulo="Nome do treinamento" className="md:col-span-2" erro={porCampo.titulo}>
          <Input required aria-invalid={invalido("titulo")} maxLength={LIMITES_CADASTRO.titulo} placeholder="Ex.: Excel Avançado" value={form.titulo} onChange={(e) => atualizar("titulo", e.target.value)} />
        </Campo>
        <Campo rotulo="Classificação" erro={porCampo.classificacao}>
          <select className={SELECT} aria-invalid={invalido("classificacao")} value={form.classificacao} onChange={(e) => atualizar("classificacao", e.target.value)}>
            <option value="">Escolha a classificação</option>
            {OPCOES_CLASSIFICACAO_CADASTRO.map((opcao) => <option key={opcao.valor} value={opcao.valor}>{opcao.rotulo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Formato" erro={porCampo.formato}>
          <select className={SELECT} aria-invalid={invalido("formato")} value={form.formato} onChange={(e) => mudarFormato(e.target.value)}>
            {FORMATOS_TREINAMENTO.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Duração (horas)" ajuda="Pode escrever 2h30, 1,5 ou 40min." erro={porCampo.duracao}>
          <Input required aria-invalid={invalido("duracao")} inputMode="text" placeholder="Ex.: 2h30" value={form.duracao} onChange={(e) => atualizar("duracao", e.target.value)} />
        </Campo>
        <Campo rotulo="Metodologia" erro={porCampo.metodologia}>
          <select className={SELECT} aria-invalid={invalido("metodologia")} value={form.metodologia} onChange={(e) => atualizar("metodologia", e.target.value)}>
            <option value="">Escolha a metodologia</option>
            {METODOLOGIAS_CADASTRO.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Objetivo instrucional" className="md:col-span-2" erro={porCampo.objetivo}>
          <Textarea required aria-invalid={invalido("objetivo")} rows={3} maxLength={LIMITES_CADASTRO.texto} value={form.objetivo} onChange={(e) => atualizar("objetivo", e.target.value)} />
        </Campo>
        <Campo rotulo="Principais tópicos" className="md:col-span-2" erro={porCampo.conteudoProgramatico}>
          <Textarea required aria-invalid={invalido("conteudoProgramatico")} rows={3} maxLength={LIMITES_CADASTRO.texto} value={form.conteudoProgramatico} onChange={(e) => atualizar("conteudoProgramatico", e.target.value)} />
        </Campo>
        <Campo rotulo="Resultado esperado" className="md:col-span-2" erro={porCampo.resultadoEsperado}>
          <Textarea required aria-invalid={invalido("resultadoEsperado")} rows={2} maxLength={LIMITES_CADASTRO.texto} value={form.resultadoEsperado} onChange={(e) => atualizar("resultadoEsperado", e.target.value)} />
        </Campo>
      </section>

      <section className="glass-card grid gap-4 rounded-lg p-6 md:grid-cols-2" aria-label="Instrutores">
        <Campo rotulo="O treinamento será interno ou externo?" className="md:col-span-2" erro={porCampo.tipoInstrutor}>
          <select className={SELECT} aria-invalid={invalido("tipoInstrutor")} value={form.tipoInstrutor} onChange={(e) => atualizar("tipoInstrutor", e.target.value)}>
            <option value="Interno">Interno (entre profissionais Cronos)</option>
            <option value="Externo">Externo (terceiro)</option>
          </select>
        </Campo>
        <div className="md:col-span-2">
          <SeletorPessoas
            userId={userId}
            rotulo={form.tipoInstrutor === "Interno" ? "Instrutores internos" : "Instrutores internos (opcional)"}
            selecionados={internos}
            foraDaBusca={[]}
            onChange={(pessoas) => {
              setInternos(pessoas);
              setPorCampo(({ instrutoresInternos: _i, ...resto }) => resto);
            }}
            contagem={(n) => (n === 1 ? "1 instrutor interno." : `${n} instrutores internos.`)}
            erro={porCampo.instrutoresInternos}
          />
        </div>
        <Campo
          rotulo={form.tipoInstrutor === "Externo" ? "Instrutores externos (e-mails)" : "Instrutores externos (e-mails, opcional)"}
          ajuda="Separe os e-mails com ponto e vírgula (;). Instrutor externo não acessa o portal."
          className="md:col-span-2"
          erro={porCampo.instrutoresExternos}
        >
          <Input aria-invalid={invalido("instrutoresExternos")} maxLength={LIMITES_CADASTRO.externos} placeholder="consultor@empresa.com.br; outra@empresa.com.br" value={form.instrutoresExternos} onChange={(e) => atualizar("instrutoresExternos", e.target.value)} />
        </Campo>
      </section>

      <section className="glass-card grid gap-4 rounded-lg p-6 md:grid-cols-2" aria-label="Local, requisitos e reciclagem">
        <Campo rotulo="Local/Instituição" erro={porCampo.localInstituicao}>
          <Input required aria-invalid={invalido("localInstituicao")} maxLength={LIMITES_CADASTRO.local} value={form.localInstituicao} onChange={(e) => atualizar("localInstituicao", e.target.value)} />
        </Campo>
        <Campo rotulo="Local de realização" erro={porCampo.localRealizacao}>
          <Input required aria-invalid={invalido("localRealizacao")} maxLength={LIMITES_CADASTRO.local} placeholder="Ex.: Itajaí ou Online" value={form.localRealizacao} onChange={(e) => atualizar("localRealizacao", e.target.value)} />
        </Campo>
        <Campo rotulo="Possui pré-requisito?" erro={porCampo.possuiPreRequisito}>
          <select className={SELECT} aria-invalid={invalido("possuiPreRequisito")} value={form.possuiPreRequisito} onChange={(e) => atualizar("possuiPreRequisito", e.target.value)}>
            <option value="Não">Não</option>
            <option value="Sim">Sim</option>
          </select>
        </Campo>
        <Campo rotulo="Necessita análise de conhecimento?" erro={porCampo.analiseConhecimento}>
          <select className={SELECT} aria-invalid={invalido("analiseConhecimento")} value={form.analiseConhecimento} onChange={(e) => atualizar("analiseConhecimento", e.target.value)}>
            {ANALISES_CONHECIMENTO.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
          </select>
        </Campo>
        {form.possuiPreRequisito === "Sim" ? (
          <Campo rotulo="Quais pré-requisitos?" className="md:col-span-2" erro={porCampo.preRequisitos}>
            <Textarea aria-invalid={invalido("preRequisitos")} rows={2} maxLength={LIMITES_CADASTRO.texto} value={form.preRequisitos} onChange={(e) => atualizar("preRequisitos", e.target.value)} />
          </Campo>
        ) : null}
        <Campo rotulo="Necessita reciclagem?" erro={porCampo.necessitaReciclagem}>
          <select className={SELECT} aria-invalid={invalido("necessitaReciclagem")} value={form.necessitaReciclagem} onChange={(e) => atualizar("necessitaReciclagem", e.target.value)}>
            <option value="Não">Não</option>
            <option value="Sim">Sim</option>
          </select>
        </Campo>
        {form.necessitaReciclagem === "Sim" ? (
          <Campo rotulo="Prazo de reciclagem (meses)" erro={porCampo.prazoReciclagem}>
            <Input aria-invalid={invalido("prazoReciclagem")} inputMode="numeric" placeholder="Ex.: 12" value={form.prazoReciclagem} onChange={(e) => atualizar("prazoReciclagem", e.target.value)} />
          </Campo>
        ) : null}
      </section>

      <section className="glass-card grid gap-4 rounded-lg p-6" aria-label="Vídeo e material">
        {video ? (
          <Campo
            rotulo="Link do vídeo"
            ajuda="A Gestão de Pessoas assiste antes de aprovar, e o mesmo link vai para os participantes quando você agendar. Compartilhe o vídeo com “Pessoas da Cronos”."
            erro={porCampo.linkVideoValidacao}
          >
            <Input type="url" required aria-invalid={invalido("linkVideoValidacao")} placeholder="https://cronoslogisticscombr.sharepoint.com/…" value={form.linkVideoValidacao} onChange={(e) => atualizar("linkVideoValidacao", e.target.value)} />
          </Campo>
        ) : null}
        <Campo
          rotulo="Material de apoio (opcional)"
          ajuda={<>Cole o link (https) do arquivo no SharePoint. <strong className="font-bold text-foreground">O arquivo precisa estar compartilhado com “Pessoas da Cronos”</strong>, senão os participantes não conseguem abrir.</>}
          erro={porCampo.materialApoioUrl}
        >
          <Input type="url" aria-invalid={invalido("materialApoioUrl")} placeholder="https://cronoslogisticscombr.sharepoint.com/…" value={form.materialApoioUrl} onChange={(e) => atualizar("materialApoioUrl", e.target.value)} />
        </Campo>
      </section>

      <ListaDeErros erros={erros} />

      <div className="flex flex-wrap justify-end gap-3">
        <Button asChild variant="outline" size="lg"><Link to="/treinamentos/gerenciar">Cancelar</Link></Button>
        <Button type="submit" size="lg" disabled={salvar.isPending || !userId}>{salvar.isPending ? "Enviando…" : "Enviar para aprovação da GP"}</Button>
      </div>
    </form>
  );
}

const SELO_STATUS = { Pendente: "alerta", Aprovado: "sucesso", Reprovado: "erro" } as const;
const TEXTO_STATUS = {
  Pendente: "Aguardando aprovação da Gestão de Pessoas",
  Aprovado: "Aprovado",
  Reprovado: "Reprovado",
} as const;

/** Cadastro enviado: situação e dados, somente leitura. Aprovado leva direto ao agendamento. */
export function CadastroEnviado({ treinamentoId }: { treinamentoId: string }) {
  const me = useCurrentUser();
  const userId = me.data?.id;
  const consulta = useQuery({ ...cadastroQuery(userId ?? "", treinamentoId), enabled: !!userId });
  const cadastro = consulta.data;

  if (consulta.isPending) return <CarregandoTela rotulo="Carregando o cadastro" />;
  if (!cadastro) return <NaoEncontrado titulo="Cadastro não encontrado">Este treinamento não existe ou você não tem acesso ao cadastro dele.</NaoEncontrado>;

  return (
    <div className="max-w-3xl space-y-6">
      <VoltarParaGerenciar />
      <CabecalhoTela
        rotulo="Cadastro do treinamento"
        titulo={cadastro.titulo}
        subtitulo={`${cadastro.classificacao} · ${cadastro.formato} · ${cadastro.duracao}`}
        direita={<Selo tom={SELO_STATUS[cadastro.status]} className="px-3 py-1.5 text-[13px]">{TEXTO_STATUS[cadastro.status]}</Selo>}
      />

      {cadastro.status === "Pendente" ? (
        <Aviso tom="marca" titulo="Cadastro enviado">
          A Gestão de Pessoas analisa o cadastro. Quando for aprovado, você recebe o aviso e pode agendar as turmas.
        </Aviso>
      ) : null}
      {cadastro.status === "Reprovado" ? (
        <Aviso tom="erro" titulo="Cadastro reprovado">{cadastro.motivoReprovacao ?? "A Gestão de Pessoas não informou o motivo. Fale com a equipe para entender o que ajustar."}</Aviso>
      ) : null}
      {cadastro.status === "Aprovado" && cadastro.podeAgendar ? (
        <Aviso tom="sucesso" titulo="Cadastro aprovado">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>Agora você pode agendar as turmas.</span>
            <Button asChild><Link to="/treinamentos/gerenciar/agendar" search={{ treinamento: cadastro.id }}>Agendar turmas</Link></Button>
          </div>
        </Aviso>
      ) : null}

      <section className="glass-card space-y-5 rounded-lg p-6">
        <dl className="grid grid-cols-[150px_minmax(0,1fr)] gap-y-3 text-sm">
          <dt className="text-muted-foreground">Setor</dt><dd>{cadastro.setor}</dd>
          <dt className="text-muted-foreground">Responsável</dt><dd>{cadastro.responsavel}</dd>
          <dt className="text-muted-foreground">Instrutores</dt><dd>{cadastro.instrutor}{cadastro.instrutorExterno ? " (externo)" : ""}</dd>
          {cadastro.detalhes ? (
            <>
              <dt className="text-muted-foreground">Local</dt><dd>{[cadastro.detalhes.localInstituicao, cadastro.detalhes.localRealizacao].filter(Boolean).join(" · ") || "—"}</dd>
              <dt className="text-muted-foreground">Metodologia</dt><dd>{cadastro.detalhes.metodologia}</dd>
              <dt className="text-muted-foreground">Pré-requisitos</dt><dd className="whitespace-pre-line">{cadastro.detalhes.preRequisitos ?? "Não"}</dd>
              <dt className="text-muted-foreground">Análise de conhecimento</dt><dd>{cadastro.detalhes.analiseConhecimento}</dd>
              <dt className="text-muted-foreground">Reciclagem</dt><dd>{cadastro.detalhes.prazoReciclagem ? `A cada ${cadastro.detalhes.prazoReciclagem} meses` : "Não"}</dd>
            </>
          ) : null}
          {cadastro.linkVideoValidacao ? (
            <>
              <dt className="text-muted-foreground">Vídeo para validação</dt>
              <dd className="break-all"><a className="font-bold text-secondary underline" href={cadastro.linkVideoValidacao} target="_blank" rel="noreferrer">Abrir vídeo</a></dd>
            </>
          ) : null}
          {cadastro.materialApoioUrl ? (
            <>
              <dt className="text-muted-foreground">Material de apoio</dt>
              <dd className="break-all"><a className="font-bold text-secondary underline" href={cadastro.materialApoioUrl} target="_blank" rel="noreferrer">Abrir material</a></dd>
            </>
          ) : null}
        </dl>
        <section>
          <h2 className="text-sm font-bold">Objetivo</h2>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{cadastro.objetivo}</p>
        </section>
        <section>
          <h2 className="text-sm font-bold">Conteúdo programático</h2>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{cadastro.conteudoProgramatico}</p>
        </section>
        {cadastro.detalhes?.resultadoEsperado ? (
          <section>
            <h2 className="text-sm font-bold">Resultado esperado</h2>
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{cadastro.detalhes.resultadoEsperado}</p>
          </section>
        ) : null}
      </section>
    </div>
  );
}
