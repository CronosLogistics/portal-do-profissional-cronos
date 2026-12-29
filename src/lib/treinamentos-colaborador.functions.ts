import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { normalizarEmail } from "./departamentos.rules";
import {
  montarCatalogo,
  montarDetalheAvaliacao,
  montarDetalhePresenca,
  montarHistorico,
  montarVisaoMeusTreinamentos,
  pedidoDoParticipante,
  type CartaoCatalogo,
  type DetalheAvaliacao,
  type DetalhePresenca,
  type VisaoHistorico,
  type VisaoMeusTreinamentos,
} from "./treinamentos-colaborador.rules";
import { acionarFluxo, atualizarAvisos, agoraUtc, avisosTreinamento, dadosTreinamentos, emailEfetivo, gravarAvaliacao, proximoId } from "./treinamentos-fonte";
import { marcarAvisosComoLidos, montarCentralAvisos, type CentralAvisos } from "./treinamentos-avisos.rules";
import { dataBrasilia, validarAvaliacao } from "./treinamentos.rules";
import { AVALIACAO_GERAL, ESCALA_CONCORDANCIA, type AvaliacaoTreinamento } from "./treinamentos-types";

type ContextoServidor = { supabase: SupabaseClient<Database>; userId: string };

/** E-mail (efetivo) do profissional ativo autenticado: a única identidade que as telas de colaborador aceitam. */
async function emailDoColaborador(context: ContextoServidor): Promise<string> {
  const { exigirAcessoTreinamentos } = await import("./treinamentos-acesso.server");
  await exigirAcessoTreinamentos(context.supabase);
  const { data, error } = await context.supabase.from("profiles").select("email,is_active").eq("id", context.userId).maybeSingle();
  if (error || data?.is_active !== true || !data.email) throw new Error("Profissional não disponível.");
  return emailEfetivo(String(data.email));
}

const turmaSchema = z.object({ turmaId: z.string().min(1).max(60) });

export const visaoMeusTreinamentos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<VisaoMeusTreinamentos> => {
    const email = await emailDoColaborador(context);
    return montarVisaoMeusTreinamentos(await dadosTreinamentos(), email, await agoraUtc());
  });

export const historicoTreinamentos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ ano: z.number().int().min(2000).max(2100).optional(), semestre: z.union([z.literal(1), z.literal(2)]).optional() }).parse(input ?? {}))
  .handler(async ({ data, context }): Promise<VisaoHistorico> => {
    const email = await emailDoColaborador(context);
    const agora = await agoraUtc();
    const alvo = data.ano !== undefined && data.semestre !== undefined ? { ano: data.ano, semestre: data.semestre } : undefined;
    return montarHistorico(await dadosTreinamentos(), email, agora, alvo);
  });

/** Catálogo para todos os profissionais ativos: só treinamentos aprovados que já aconteceram, nunca certificações. */
export const catalogoParaColaborador = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CartaoCatalogo[]> => {
    await emailDoColaborador(context);
    return montarCatalogo(await dadosTreinamentos(), await agoraUtc());
  });

export const detalhePresenca = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => turmaSchema.parse(input))
  .handler(async ({ data, context }): Promise<DetalhePresenca | null> => {
    const email = await emailDoColaborador(context);
    return montarDetalhePresenca(await dadosTreinamentos(), email, data.turmaId, await agoraUtc());
  });

export type RespostaRegistrada = { detalhe: DetalhePresenca; mensagem: string };

/**
 * Assinar a presença (presencial e presencial + Teams) ou confirmar a vídeo aula. O e-mail enviado ao fluxo é o da
 * sessão, que vale como assinatura; prazo, etapa da lista e convite são conferidos aqui e de novo pelo fluxo.
 */
export const responderPresenca = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => turmaSchema.extend({ resposta: z.enum(["Sim", "Nao"]) }).parse(input))
  .handler(async ({ data, context }): Promise<RespostaRegistrada> => {
    const email = await emailDoColaborador(context);
    const agora = await agoraUtc();
    const resultado = pedidoDoParticipante(await dadosTreinamentos(), email, data.turmaId, data.resposta, agora);
    if ("erro" in resultado) throw new Error(resultado.erro);
    if (resultado.tipo === "assinar") await acionarFluxo({ fluxo: "presencaTurma", pedido: resultado.pedido });
    else await acionarFluxo({ fluxo: "confirmacaoVideo", email: resultado.email, agendamentoId: resultado.agendamentoId, assistiu: resultado.assistiu, treinamento: resultado.treinamento });
    const atualizado = montarDetalhePresenca(await dadosTreinamentos(), email, data.turmaId, agora);
    if (!atualizado) throw new Error("Não foi possível confirmar sua resposta.");
    return {
      detalhe: atualizado,
      mensagem: resultado.tipo === "assinar" ? "Assinatura enviada. Ela aparece na lista de presença em instantes." : "Resposta enviada. Ela aparece aqui em instantes.",
    };
  });

export const detalheAvaliacao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => turmaSchema.parse(input))
  .handler(async ({ data, context }): Promise<DetalheAvaliacao | null> => {
    const email = await emailDoColaborador(context);
    return montarDetalheAvaliacao(await dadosTreinamentos(), email, data.turmaId);
  });

const concordancia = z.enum(ESCALA_CONCORDANCIA);
const textoLivre = z.string().trim().max(2000).optional();

export const enviarAvaliacao = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    turmaSchema
      .extend({
        P06ConteudoRelevante: concordancia, P07DominioInstrutor: concordancia, P08DidaticaInstrutor: concordancia,
        P09CargaHoraria: concordancia, P11PreparadoAplicar: concordancia, P12AvaliacaoGeral: z.enum(AVALIACAO_GERAL),
        P13MaisGostou: textoLivre, P14PoderiaMelhorar: textoLivre, P15TemasFuturos: textoLivre,
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<DetalheAvaliacao> => {
    const email = await emailDoColaborador(context);
    const agora = await agoraUtc();
    const dados = await dadosTreinamentos();
    const detalhe = montarDetalheAvaliacao(dados, email, data.turmaId);
    if (!detalhe) throw new Error("Treinamento não encontrado para você.");
    if (detalhe.estado === "respondida") throw new Error("Você já respondeu a esta avaliação.");
    if (detalhe.estado !== "aberta") throw new Error("A avaliação só fica disponível depois que a Gestão de Pessoas finaliza o treinamento.");
    const erros = validarAvaliacao(data);
    if (erros.length) throw new Error(erros[0]);

    const turma = dados.turmas.find((item) => item.id === data.turmaId);
    const presenca = dados.presencas.find((item) => item.turmaId === data.turmaId && normalizarEmail(item.participanteEmail) === email);
    if (!turma || !presenca) throw new Error("Treinamento não encontrado para você.");
    const opcional = <Campo extends string>(campo: Campo, valor: string | undefined) => (valor ? ({ [campo]: valor } as Record<Campo, string>) : {});
    const avaliacao: AvaliacaoTreinamento = {
      id: proximoId("ava"),
      Treinamento: detalhe.treinamento.split(" · ")[0] ?? detalhe.treinamento,
      Agendamento: turma.agendamentoId, Turma: turma.codigoTurma, Participante: email, Instrutor: detalhe.instrutor,
      DataTreinamento: dataBrasilia(turma.inicioUtc), DataResposta: agora,
      P06ConteudoRelevante: data.P06ConteudoRelevante, P07DominioInstrutor: data.P07DominioInstrutor, P08DidaticaInstrutor: data.P08DidaticaInstrutor,
      P09CargaHoraria: data.P09CargaHoraria, P11PreparadoAplicar: data.P11PreparadoAplicar, P12AvaliacaoGeral: data.P12AvaliacaoGeral,
      ...opcional("P13MaisGostou", data.P13MaisGostou),
      ...opcional("P14PoderiaMelhorar", data.P14PoderiaMelhorar),
      ...opcional("P15TemasFuturos", data.P15TemasFuturos),
    };
    await gravarAvaliacao(avaliacao, { ...presenca, avaliacaoRespondida: true });
    const atualizado = montarDetalheAvaliacao(await dadosTreinamentos(), email, data.turmaId);
    if (!atualizado) throw new Error("Não foi possível registrar sua avaliação.");
    return atualizado;
  });

// ---------------------------------------------------------------------------
// T12 · Central de avisos
// ---------------------------------------------------------------------------

/** Só os avisos da própria pessoa: o destinatário é sempre o e-mail autenticado, nunca um parâmetro. */
export const centralAvisosTreinamento = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<CentralAvisos> => {
    const email = await emailDoColaborador(context);
    return montarCentralAvisos(await avisosTreinamento(email), email, await agoraUtc());
  });

export const marcarAvisosTreinamentoLidos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ ids: z.union([z.literal("todos"), z.array(z.string().min(1).max(80)).min(1).max(200)]) }).parse(input))
  .handler(async ({ data, context }): Promise<CentralAvisos> => {
    const email = await emailDoColaborador(context);
    const agora = await agoraUtc();
    await atualizarAvisos(marcarAvisosComoLidos(await avisosTreinamento(email), email, data.ids, agora));
    return montarCentralAvisos(await avisosTreinamento(email), email, agora);
  });