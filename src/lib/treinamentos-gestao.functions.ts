import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { avisoDeAgendamentoDevolvido, avisoDeDecisaoCadastro, avisosDeAgendamentoAprovado, avisosDeFinalizacao } from "./treinamentos-avisos.rules";
import {
  aprovarAgendamento,
  decidirCadastro,
  devolverAgendamento,
  finalizarTurma,
  lembrarResponsavel,
  MAX_MOTIVO_GP,
  montarPainelGestao,
  type PainelGestao,
} from "./treinamentos-gestao.rules";
import { montarRelatorioPresenca, type RelatorioPresenca } from "./treinamentos-relatorios.rules";
import {
  acionarDepoisDeGravar,
  acionarFluxo,
  agoraUtc,
  dadosTreinamentos,
  diretorioProfissionais,
  gravarAgendamento,
  gravarAvisos,
  gravarTreinamento,
  gravarFinalizacao,
  gravarLembrete,
  proximoId,
} from "./treinamentos-fonte";
import { comIdsDefinitivos } from "./treinamentos-sharepoint.rules";
import { escopoRelatorios, menusTreinamento } from "./treinamentos.rules";

type Contexto = Parameters<typeof import("./treinamentos-contexto.server").carregarContextoTreinamentos>[0];

/** Identidade e perfil calculados no servidor; só entra quem tem o menu "Gestão de Pessoas". */
async function contextoDaGestao(context: Contexto) {
  const { carregarContextoTreinamentos } = await import("./treinamentos-contexto.server");
  const ctx = await carregarContextoTreinamentos(context);
  if (!menusTreinamento(ctx.perfil).gestaoPessoas) throw new Error("Você não tem acesso à Gestão de Pessoas.");
  return ctx;
}

const idSchema = z.string().trim().min(1).max(80);
const motivoSchema = z.string().max(MAX_MOTIVO_GP + 200);

export type ResultadoAcaoGestao = { mensagem: string };

// ---------------------------------------------------------------------------
// T10 · Painel
// ---------------------------------------------------------------------------

export const painelGestao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<PainelGestao> => {
    await contextoDaGestao(context);
    return montarPainelGestao(await dadosTreinamentos(), await diretorioProfissionais(), await agoraUtc());
  });

export const decidirCadastroGp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ treinamentoId: idSchema, decisao: z.enum(["aprovar", "reprovar"]), motivo: motivoSchema.optional() }).parse(input),
  )
  .handler(async ({ data, context }): Promise<ResultadoAcaoGestao> => {
    const ctx = await contextoDaGestao(context);
    const resultado = decidirCadastro(
      await dadosTreinamentos(),
      ctx.perfil,
      data.treinamentoId,
      data.decisao === "aprovar" ? { tipo: "aprovar" } : { tipo: "reprovar", motivo: data.motivo ?? "" },
    );
    if ("erro" in resultado) throw new Error(resultado.erro);
    const id = await gravarTreinamento(resultado.treinamento);
    await gravarAvisos([avisoDeDecisaoCadastro({ treinamento: resultado.treinamento, agoraUtc: await agoraUtc(), novoId: proximoId })]);
    const decisao = data.decisao === "aprovar" ? "aprovado" : "reprovado";
    await acionarDepoisDeGravar({ fluxo: "aprovacaoCadastro", treinamentoId: id, email: ctx.email }, `O cadastro foi ${decisao}`);
    return { mensagem: data.decisao === "aprovar" ? "Cadastro aprovado. O responsável já pode agendar turmas e recebe o e-mail de aprovação." : "Cadastro reprovado. O responsável vê o motivo e recebe o e-mail." };
  });

export const aprovarAgendamentoGp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ agendamentoId: idSchema }).parse(input))
  .handler(async ({ data, context }): Promise<ResultadoAcaoGestao> => {
    const ctx = await contextoDaGestao(context);
    const agora = await agoraUtc();
    const dados = await dadosTreinamentos();
    const resultado = aprovarAgendamento(dados, ctx.perfil, await diretorioProfissionais(), data.agendamentoId, agora, proximoId);
    if ("erro" in resultado) throw new Error(resultado.erro);
    const geradas = resultado.geradas ? comIdsDefinitivos(resultado.geradas) : undefined;
    await gravarAgendamento(resultado.agendamento, geradas);
    const treinamento = dados.treinamentos.find((t) => t.id === resultado.agendamento.treinamentoId);
    if (treinamento && geradas) {
      await gravarAvisos(
        avisosDeAgendamentoAprovado({
          agendamento: resultado.agendamento,
          treinamento,
          turmas: geradas.turmas,
          presencas: geradas.presencas,
          agoraUtc: agora,
          novoId: proximoId,
        }),
      );
    }
    return { mensagem: "Agendamento aprovado. As turmas foram criadas." };
  });

export const devolverAgendamentoGp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ agendamentoId: idSchema, motivo: motivoSchema }).parse(input))
  .handler(async ({ data, context }): Promise<ResultadoAcaoGestao> => {
    const ctx = await contextoDaGestao(context);
    const dados = await dadosTreinamentos();
    const resultado = devolverAgendamento(dados, ctx.perfil, data.agendamentoId, data.motivo);
    if ("erro" in resultado) throw new Error(resultado.erro);
    await gravarAgendamento(resultado.agendamento);
    const treinamento = dados.treinamentos.find((t) => t.id === resultado.agendamento.treinamentoId);
    if (treinamento) await gravarAvisos([avisoDeAgendamentoDevolvido({ agendamento: resultado.agendamento, treinamento, agoraUtc: await agoraUtc(), novoId: proximoId })]);
    return { mensagem: "Agendamento devolvido ao responsável com o motivo." };
  });

export const finalizarTurmaGp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ turmaId: idSchema }).parse(input))
  .handler(async ({ data, context }): Promise<ResultadoAcaoGestao> => {
    const ctx = await contextoDaGestao(context);
    const agora = await agoraUtc();
    const dados = await dadosTreinamentos();
    const resultado = finalizarTurma(dados, ctx.perfil, { email: ctx.email, nome: ctx.nome }, data.turmaId, agora);
    if ("erro" in resultado) throw new Error(resultado.erro);
    if (resultado.tipo === "fluxo") await acionarFluxo({ fluxo: "presencaTurma", pedido: resultado.pedido });
    else await gravarFinalizacao(resultado);
    const agendamento = dados.agendamentos.find((a) => a.id === resultado.turma.agendamentoId);
    const treinamento = agendamento && dados.treinamentos.find((t) => t.id === agendamento.treinamentoId);
    if (treinamento) await gravarAvisos(avisosDeFinalizacao({ turma: resultado.turma, treinamento, presencas: resultado.presencas, agoraUtc: agora, novoId: proximoId }));
    return {
      mensagem: resultado.tipo === "fluxo"
        ? "Turma enviada para finalização. O fluxo valida as presenças, gera o RQ-02-16 e muda a turma para Finalizado em instantes."
        : "Turma finalizada. A avaliação foi liberada e os pontos entram pela rotina de pontuação.",
    };
  });

export const lembrarResponsavelGp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ turmaId: idSchema }).parse(input))
  .handler(async ({ data, context }): Promise<ResultadoAcaoGestao> => {
    const ctx = await contextoDaGestao(context);
    const resultado = lembrarResponsavel(
      await dadosTreinamentos(),
      ctx.perfil,
      { email: ctx.email, nome: ctx.nome },
      data.turmaId,
      await agoraUtc(),
      proximoId,
    );
    if ("erro" in resultado) throw new Error(resultado.erro);
    await gravarLembrete(resultado.turma, resultado.aviso);
    return { mensagem: "Lembrete enviado ao responsável." };
  });

// ---------------------------------------------------------------------------
// T11 · Relatório de presença
// ---------------------------------------------------------------------------

const filtrosSchema = z.object({
  periodo: z.string().max(20).optional(),
  departamento: z.string().max(200).optional(),
  treinamentoId: z.string().max(80).optional(),
  classificacao: z.string().max(200).optional(),
});

/** Só a Gestão de Pessoas consulta o relatório (administradores sem o setor não). Os filtros nunca ampliam o escopo. */
export const relatorioPresenca = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => filtrosSchema.parse(input ?? {}))
  .handler(async ({ data, context }): Promise<RelatorioPresenca> => {
    const { carregarContextoTreinamentos } = await import("./treinamentos-contexto.server");
    const ctx = await carregarContextoTreinamentos(context);
    const escopo = escopoRelatorios(ctx.perfil);
    if (!escopo) throw new Error("Você não tem acesso aos relatórios de treinamentos.");
    const filtros = {
      ...(data.periodo ? { periodo: data.periodo } : {}),
      ...(data.departamento ? { departamento: data.departamento } : {}),
      ...(data.treinamentoId ? { treinamentoId: data.treinamentoId } : {}),
      ...(data.classificacao ? { classificacao: data.classificacao } : {}),
    };
    return montarRelatorioPresenca(await dadosTreinamentos(), escopo, ctx.email, filtros, await agoraUtc());
  });
