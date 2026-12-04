import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { Aviso, Selo } from "@/components/treinamentos/comuns";
import { Campo, CabecalhoTela, CarregandoTela, ListaDeErros, NaoEncontrado, VoltarParaGerenciar } from "@/components/treinamentos/TelaDeAcao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCurrentUser } from "@/hooks/useAuth";
import { cadastroQuery, useCadastrarTreinamento } from "@/hooks/useTreinamentosResponsavel";
import { CLASSIFICACOES_CADASTRO, LIMITES_CADASTRO, type FormularioCadastro } from "@/lib/treinamentos-cadastro.rules";
import { FORMATOS_TREINAMENTO } from "@/lib/treinamentos-types";

const SELECT = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm font-normal text-foreground";

const VAZIO: FormularioCadastro = {
  titulo: "",
  classificacao: CLASSIFICACOES_CADASTRO[0]!,
  formato: "Presencial",
  duracao: "",
  instrutor: "",
  objetivo: "",
  conteudoProgramatico: "",
  linkVideoValidacao: "",
  materialApoioUrl: "",
};

/** T7 · Etapa 1: cadastrar treinamento. A Gestão de Pessoas aprova antes de o responsável agendar turmas. */
export function CadastrarTreinamento() {
  const me = useCurrentUser();
  const userId = me.data?.id ?? "";
  const navigate = useNavigate();
  const salvar = useCadastrarTreinamento(userId);
  const [form, setForm] = useState<FormularioCadastro>(VAZIO);
  const [erros, setErros] = useState<string[]>([]);
  const video = form.formato === "Vídeo aula";
  const atualizar = <Chave extends keyof FormularioCadastro>(chave: Chave, valor: FormularioCadastro[Chave]) => setForm((atual) => ({ ...atual, [chave]: valor }));

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setErros([]);
    try {
      const resultado = await salvar.mutateAsync(form);
      if (resultado.ok) {
        await navigate({ to: "/treinamentos/gerenciar/cadastro/$treinamentoId", params: { treinamentoId: resultado.id } });
      } else {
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
        subtitulo="Depois de enviar, a Gestão de Pessoas aprova o cadastro e você recebe o aviso para agendar as turmas."
      />

      <section className="glass-card grid gap-4 rounded-lg p-6 md:grid-cols-2">
        <Campo rotulo="Nome do treinamento" className="md:col-span-2">
          <Input required maxLength={LIMITES_CADASTRO.titulo} placeholder="Ex.: Excel Avançado" value={form.titulo} onChange={(e) => atualizar("titulo", e.target.value)} />
        </Campo>
        <Campo rotulo="Classificação">
          <select className={SELECT} value={form.classificacao} onChange={(e) => atualizar("classificacao", e.target.value)}>
            {CLASSIFICACOES_CADASTRO.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Formato">
          <select className={SELECT} value={form.formato} onChange={(e) => atualizar("formato", e.target.value)}>
            {FORMATOS_TREINAMENTO.map((opcao) => <option key={opcao} value={opcao}>{opcao}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Duração (horas)" ajuda="Pode escrever 2h30, 1,5 ou 40min.">
          <Input required inputMode="text" placeholder="Ex.: 2h30" value={form.duracao} onChange={(e) => atualizar("duracao", e.target.value)} />
        </Campo>
        <Campo rotulo="Instrutor (e-mail ou nome, se externo)" ajuda="E-mail corporativo busca o nome na lista de profissionais. Instrutor externo não acessa o portal.">
          <Input required maxLength={LIMITES_CADASTRO.instrutor} placeholder="nome@cronoslogistics.com.br" value={form.instrutor} onChange={(e) => atualizar("instrutor", e.target.value)} />
        </Campo>
        <Campo rotulo="Objetivo do treinamento" className="md:col-span-2">
          <Textarea required rows={3} maxLength={LIMITES_CADASTRO.texto} value={form.objetivo} onChange={(e) => atualizar("objetivo", e.target.value)} />
        </Campo>
        <Campo rotulo="Conteúdo programático" className="md:col-span-2">
          <Textarea required rows={3} maxLength={LIMITES_CADASTRO.texto} value={form.conteudoProgramatico} onChange={(e) => atualizar("conteudoProgramatico", e.target.value)} />
        </Campo>
        {video ? (
          <Campo
            rotulo="Link do vídeo para validação da GP"
            ajuda="A Gestão de Pessoas assiste o vídeo antes de aprovar. Confira se o vídeo está compartilhado com a GP."
            className="md:col-span-2"
          >
            <Input type="url" required placeholder="https://cronoslogisticscombr.sharepoint.com/…" value={form.linkVideoValidacao} onChange={(e) => atualizar("linkVideoValidacao", e.target.value)} />
          </Campo>
        ) : null}
        <Campo rotulo="Material de apoio (opcional)" ajuda="Cole o link (https) do arquivo no SharePoint." className="md:col-span-2">
          <Input type="url" placeholder="https://cronoslogisticscombr.sharepoint.com/…" value={form.materialApoioUrl} onChange={(e) => atualizar("materialApoioUrl", e.target.value)} />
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
          <dt className="text-muted-foreground">Instrutor</dt><dd>{cadastro.instrutor}{cadastro.instrutorExterno ? " (externo)" : ""}</dd>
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
      </section>
    </div>
  );
}
