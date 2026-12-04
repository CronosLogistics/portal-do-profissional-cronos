import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizarEmail } from "./departamentos.rules";
import { avisosDeListaConfirmada } from "./treinamentos-avisos.rules";
import {
  avaliarEdicaoAgendamento,
  buscarPessoas,
  formularioDoAgendamento,
  gerarTurmasEPresencas,
  montarAgendamento,
  montarNovoTreinamento,
  podeAgendarTreinamento,
  treinamentosAgendaveis,
  type FormularioAgendamentoUI,
  type OpcaoTreinamento,
  type PessoaOpcao,
} from "./treinamentos-cadastro.rules";
import { rotuloDuracao } from "./treinamentos-formato";
import { comIdsDefinitivos } from "./treinamentos-sharepoint.rules";
import {
  aplicarConfirmacaoParticipantes,
  aplicarEnvioParaGp,
  montarListaTurma,
  montarVisaoResponsavel,
  type DetalheLista,
  type VisaoResponsavel,
} from "./treinamentos-responsavel.rules";
import {
  agoraUtc,
  dadosTreinamentos,
  diretorioProfissionais,
  gravarAgendamento,
  gravarAvisos,
  gravarLista,
  gravarTreinamento,
  proximoId,
} from "./treinamentos-fonte";
import { menusTreinamento, podeCadastrarEAgendar } from "./treinamentos.rules";
import type { FormatoTreinamento, PerfilTreinamento, StatusAprovacaoAgendamento, StatusCadastroTreinamento } from "./treinamentos-types";

type Contexto = Parameters<typeof import("./treinamentos-contexto.server").carregarContextoTreinamentos>[0];

/** Identidade e perfil calculados no servidor; só entra quem tem o menu "Gerenciar treinamentos". */
async function contextoDoResponsavel(context: Contexto) {
  const { carregarContextoTreinamentos } = await import("./treinamentos-contexto.server");
  const ctx = await carregarContextoTreinamentos(context);
  if (!menusTreinamento(ctx.perfil).gerenciarTreinamentos) throw new Error("Você não tem acesso a Gerenciar treinamentos.");
  return ctx;
}

const idSchema = z.string().trim().min(1).max(80);

// ---------------------------------------------------------------------------
// T6 · Visão do responsável
// ---------------------------------------------------------------------------

export const visaoResponsavel = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VisaoResponsavel> => {
    const { email } = await contextoDoResponsavel(context);
    return montarVisaoResponsavel(await dadosTreinamentos(), email, await agoraUtc());
  });

// ---------------------------------------------------------------------------
// T7 · Cadastro de treinamento
// ---------------------------------------------------------------------------

const cadastroSchema = z.object({
  titulo: z.string().max(300),
  classificacao: z.string().max(120),
  formato: z.string().max(40),
  duracao: z.string().max(40),
  instrutor: z.string().max(300),
  objetivo: z.string().max(4000),
  conteudoProgramatico: z.string().max(4000),
  linkVideoValidacao: z.string().max(700),
  materialApoioUrl: z.string().max(700),
});

export type ResultadoGravacao = { ok: true; id: string } | { ok: false; erros: string[] };

export const cadastrarTreinamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => cadastroSchema.parse(input))
  .handler(async ({ data, context }): Promise<ResultadoGravacao> => {
    const ctx = await contextoDoResponsavel(context);
    if (!podeCadastrarEAgendar(ctx.perfil)) return { ok: false, erros: ["Só líderes e a Gestão de Pessoas cadastram treinamentos."] };
    const resultado = montarNovoTreinamento({
      formulario: data,
      id: proximoId("trn"),
      responsavelEmail: ctx.email,
      setor: ctx.departamento,
      agoraUtc: await agoraUtc(),
      diretorio: await diretorioProfissionais(),
    });
    if ("erros" in resultado) return { ok: false, erros: resultado.erros };
    return { ok: true, id: await gravarTreinamento(resultado.treinamento) };
  });

export type DetalheCadastro = {
  id: string;
  titulo: string;
  classificacao: string;
  formato: FormatoTreinamento;
  duracao: string;
  setor: string;
  instrutor: string;
  instrutorExterno: boolean;
  responsavel: string;
  objetivo: string;
  conteudoProgramatico: string;
  linkVideoValidacao: string | null;
  materialApoioUrl: string | null;
  status: StatusCadastroTreinamento;
  motivoReprovacao: string | null;
  /** Aprovado e apto a receber turmas por esta pessoa. */
  podeAgendar: boolean;
};

export const detalheCadastro = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ treinamentoId: idSchema }).parse(input))
  .handler(async ({ data, context }): Promise<DetalheCadastro | null> => {
    const ctx = await contextoDoResponsavel(context);
    const dados = await dadosTreinamentos();
    const treinamento = dados.treinamentos.find((t) => t.id === data.treinamentoId);
    const dono = treinamento && normalizarEmail(treinamento.responsavelEmail) === ctx.email;
    if (!treinamento || !(dono || ctx.perfil.gestaoPessoas || ctx.perfil.admin)) return null;
    return {
      id: treinamento.id,
      titulo: treinamento.titulo,
      classificacao: treinamento.classificacao,
      formato: treinamento.formato,
      duracao: rotuloDuracao(treinamento.duracaoHoras),
      setor: treinamento.setor,
      instrutor: treinamento.instrutorNome,
      instrutorExterno: treinamento.instrutorExterno,
      responsavel: dados.nomes[normalizarEmail(treinamento.responsavelEmail)] ?? treinamento.responsavelEmail,
      objetivo: treinamento.objetivo,
      conteudoProgramatico: treinamento.conteudoProgramatico,
      linkVideoValidacao: treinamento.linkVideoValidacao ?? null,
      materialApoioUrl: treinamento.materialApoioUrl ?? null,
      status: treinamento.status,
      motivoReprovacao: treinamento.motivoReprovacao ?? null,
      podeAgendar: podeAgendarTreinamento(ctx.perfil, ctx.email, treinamento),
    };
  });

// ---------------------------------------------------------------------------
// T8 · Agendamento
// ---------------------------------------------------------------------------

export type DadosFormularioAgendamento = {
  treinamentos: OpcaoTreinamento[];
  /** Nulo em um agendamento novo. */
  agendamento: {
    id: string;
    treinamentoTitulo: string;
    formato: FormatoTreinamento;
    status: StatusAprovacaoAgendamento;
    motivo: string | null;
    editavel: { pode: boolean; motivo: string | null };
    formulario: FormularioAgendamentoUI;
  } | null;
};

function podeVerAgendamento(perfil: PerfilTreinamento, email: string, responsavelEmail: string): boolean {
  return perfil.gestaoPessoas || perfil.admin || normalizarEmail(responsavelEmail) === email;
}

export const dadosFormularioAgendamento = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ agendamentoId: idSchema.optional() }).parse(input ?? {}))
  .handler(async ({ data, context }): Promise<DadosFormularioAgendamento | null> => {
    const ctx = await contextoDoResponsavel(context);
    const dados = await dadosTreinamentos();
    const opcoes = treinamentosAgendaveis(dados, ctx.perfil, ctx.email);
    if (!data.agendamentoId) return { treinamentos: opcoes, agendamento: null };

    const agendamento = dados.agendamentos.find((a) => a.id === data.agendamentoId);
    if (!agendamento || !podeVerAgendamento(ctx.perfil, ctx.email, agendamento.responsavelEmail)) return null;
    const treinamento = dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
    if (!treinamento) return null;
    const diretorio = await diretorioProfissionais();
    return {
      treinamentos: [{ id: treinamento.id, titulo: treinamento.titulo, formato: treinamento.formato, meta: `${treinamento.formato} · ${rotuloDuracao(treinamento.duracaoHoras)}`, instrutor: treinamento.instrutorNome }],
      agendamento: {
        id: agendamento.id,
        treinamentoTitulo: treinamento.titulo,
        formato: agendamento.formato,
        status: agendamento.statusAprovacao,
        motivo: agendamento.motivoReprovacaoOuCancelamento ?? null,
        editavel: avaliarEdicaoAgendamento(ctx.perfil, ctx.email, agendamento, await agoraUtc()),
        formulario: formularioDoAgendamento(agendamento, diretorio),
      },
    };
  });

const turmaSchema = z.object({
  data: z.string().max(10),
  inicio: z.string().max(5),
  fim: z.string().max(5),
  sala: z.string().max(200),
  participantes: z.array(z.string().max(200)).max(500),
});

const agendamentoSchema = z.object({
  agendamentoId: idSchema.optional(),
  formulario: z.object({
    treinamentoId: idSchema,
    turmas: z.array(turmaSchema).min(1).max(5),
    mensagemVideoAula: z.string().max(4000),
    prazoVideoData: z.string().max(10),
  }),
});

export const salvarAgendamento = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => agendamentoSchema.parse(input))
  .handler(async ({ data, context }): Promise<ResultadoGravacao> => {
    const ctx = await contextoDoResponsavel(context);
    const agora = await agoraUtc();
    const dados = await dadosTreinamentos();
    const diretorio = await diretorioProfissionais();

    const treinamento = dados.treinamentos.find((t) => t.id === data.formulario.treinamentoId);
    if (!treinamento || !podeAgendarTreinamento(ctx.perfil, ctx.email, treinamento)) {
      return { ok: false, erros: ["Você não pode agendar este treinamento."] };
    }
    const existente = data.agendamentoId ? dados.agendamentos.find((a) => a.id === data.agendamentoId) : undefined;
    if (data.agendamentoId && !existente) return { ok: false, erros: ["Agendamento não encontrado."] };
    if (existente) {
      if (!podeVerAgendamento(ctx.perfil, ctx.email, existente.responsavelEmail)) return { ok: false, erros: ["Agendamento não encontrado."] };
      const edicao = avaliarEdicaoAgendamento(ctx.perfil, ctx.email, existente, agora);
      if (!edicao.pode) return { ok: false, erros: [edicao.motivo ?? "Este agendamento não pode mais ser editado."] };
    }

    const resultado = montarAgendamento({
      formulario: data.formulario,
      treinamento,
      responsavelEmail: ctx.email,
      ...(existente ? { existente } : {}),
      diretorio,
      agoraUtc: agora,
      novoId: proximoId,
    });
    if ("erros" in resultado) return { ok: false, erros: resultado.erros };

    const { agendamento } = resultado;
    if (agendamento.statusAprovacao === "Aprovado") {
      return { ok: true, id: await gravarAgendamento(
        agendamento,
        comIdsDefinitivos(gerarTurmasEPresencas({
          agendamento,
          turmasExistentes: dados.turmas,
          presencasExistentes: dados.presencas,
          diretorio,
          agoraUtc: agora,
          novoId: proximoId,
        })),
      ) };
    }
    return { ok: true, id: await gravarAgendamento(agendamento) };
  });

/** Busca para o seletor de participantes: Profissionais Brasil, só quem acessa o portal. */
export const buscarProfissionais = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ termo: z.string().max(80), excluir: z.array(z.string().max(200)).max(500).optional() }).parse(input))
  .handler(async ({ data, context }): Promise<PessoaOpcao[]> => {
    await contextoDoResponsavel(context);
    return buscarPessoas(await diretorioProfissionais(), data.termo, data.excluir ?? []);
  });

// ---------------------------------------------------------------------------
// T9 · Lista de participantes
// ---------------------------------------------------------------------------

const turmaIdSchema = z.object({ turmaId: idSchema });

export const detalheLista = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => turmaIdSchema.parse(input))
  .handler(async ({ data, context }): Promise<DetalheLista | null> => {
    const ctx = await contextoDoResponsavel(context);
    return montarListaTurma(await dadosTreinamentos(), ctx.perfil, ctx.email, data.turmaId, await agoraUtc());
  });

export const confirmarParticipantes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => turmaIdSchema.extend({ marcados: z.array(idSchema).max(500) }).parse(input))
  .handler(async ({ data, context }): Promise<DetalheLista> => {
    const ctx = await contextoDoResponsavel(context);
    const agora = await agoraUtc();
    const dados = await dadosTreinamentos();
    const resultado = aplicarConfirmacaoParticipantes(dados, ctx.perfil, ctx.email, data.turmaId, data.marcados, agora);
    if ("erro" in resultado) throw new Error(resultado.erro);
    await gravarLista(resultado.turma, resultado.presencas);
    const agendamento = dados.agendamentos.find((a) => a.id === resultado.turma.agendamentoId);
    const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
    if (treinamento) await gravarAvisos(avisosDeListaConfirmada({ turma: resultado.turma, treinamento, presencas: resultado.presencas, agoraUtc: agora, novoId: proximoId }));
    const atualizada = montarListaTurma(await dadosTreinamentos(), ctx.perfil, ctx.email, data.turmaId, agora);
    if (!atualizada) throw new Error("Não foi possível confirmar a lista.");
    return atualizada;
  });

export const enviarListaParaGp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => turmaIdSchema.extend({ observacao: z.string().max(2000).optional() }).parse(input))
  .handler(async ({ data, context }): Promise<DetalheLista> => {
    const ctx = await contextoDoResponsavel(context);
    const agora = await agoraUtc();
    const resultado = aplicarEnvioParaGp(await dadosTreinamentos(), ctx.perfil, ctx.email, data.turmaId, data.observacao ?? "", agora);
    if ("erro" in resultado) throw new Error(resultado.erro);
    await gravarLista(resultado.turma, resultado.presencas);
    const atualizada = montarListaTurma(await dadosTreinamentos(), ctx.perfil, ctx.email, data.turmaId, agora);
    if (!atualizada) throw new Error("Não foi possível enviar a lista.");
    return atualizada;
  });
