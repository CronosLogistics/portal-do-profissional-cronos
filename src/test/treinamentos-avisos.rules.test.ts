import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVISOS, PESSOAS, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import {
  avisoDeAgendamentoDevolvido,
  avisoDeDecisaoCadastro,
  avisosDeAgendamentoAprovado,
  avisosDeFinalizacao,
  avisosDeListaConfirmada,
  destinoDoAviso,
  marcarAvisosComoLidos,
  montarCentralAvisos,
  rotuloQuandoAviso,
} from "@/lib/treinamentos-avisos.rules";
import { aplicarConfirmacaoParticipantes } from "@/lib/treinamentos-responsavel.rules";
import { aprovarAgendamento, finalizarTurma } from "@/lib/treinamentos-gestao.rules";
import type { DadosTreinamentos } from "@/lib/treinamentos-colaborador.rules";
import type { AvisoTreinamento, PerfilTreinamento } from "@/lib/treinamentos-types";

const AGORA = AGORA_REFERENCIA_UTC;
const ANA = PESSOAS.ana.email;
const DIRETORIO = Object.values(PESSOAS);
const NOMES = Object.fromEntries(DIRETORIO.map((p) => [p.email.toLowerCase(), p.nome]));
const DADOS: DadosTreinamentos = { treinamentos: TREINAMENTOS, agendamentos: AGENDAMENTOS, turmas: TURMAS, presencas: PRESENCAS, avaliacoes: [], pontuacoes: [], nomes: NOMES };
const GP: PerfilTreinamento = { lider: false, gestaoPessoas: true, admin: false, responsavelEmAlgum: false, instrutorEmAlgum: false };
const RESP: PerfilTreinamento = { ...GP, gestaoPessoas: false, responsavelEmAlgum: true };

let contador = 0;
const novoId = (prefixo: string) => `${prefixo}-${++contador}`;

describe("central de avisos (T12)", () => {
  it("lista os avisos da pessoa do mais novo ao mais antigo", () => {
    const central = montarCentralAvisos(AVISOS, ANA, AGORA);
    expect(central.itens.map((i) => i.id)).toEqual(["av-001", "av-003", "av-004", "av-002", "av-005"]);
  });

  it("formata a data como o protótipo: hoje, ontem ou dia/mês", () => {
    expect(rotuloQuandoAviso("2026-12-04T11:00:00.000Z", AGORA)).toBe("Hoje, 08h00");
    expect(rotuloQuandoAviso("2026-12-03T17:20:00.000Z", AGORA)).toBe("Ontem, 14h20");
    expect(rotuloQuandoAviso("2026-12-02T13:05:00.000Z", AGORA)).toBe("02/12, 10h05");
  });

  it("conta os não lidos e traduz cada tipo", () => {
    const central = montarCentralAvisos(AVISOS, ANA, AGORA);
    expect(central.naoLidos).toBe(2);
    const porId = Object.fromEntries(central.itens.map((i) => [i.id, i]));
    expect(porId["av-001"]).toMatchObject({ tag: "PRESENÇA", cta: "Confirmar", quando: "Hoje, 08h00", naoLido: true, destino: { tipo: "presenca", turmaId: "tur-001" } });
    expect(porId["av-002"]).toMatchObject({ tag: "VÍDEO AULA", cta: "Assistir", destino: { tipo: "video", turmaId: "tur-005" } });
    expect(porId["av-003"]).toMatchObject({ tag: "AVALIAÇÃO", cta: "Avaliar", destino: { tipo: "avaliacao", turmaId: "tur-006" } });
    expect(porId["av-004"]).toMatchObject({ tag: "AGENDA", cta: "Ver", destino: { tipo: "rota", to: "/treinamentos/meus" } });
    expect(porId["av-005"]).toMatchObject({ tag: "PONTOS", cta: "Ver pontos", destino: { tipo: "rota", to: "/treinamentos/meus/historico" } });
  });

  it("ninguém vê o aviso de outra pessoa", () => {
    const helena = montarCentralAvisos(AVISOS, PESSOAS.helena.email, AGORA);
    expect(helena.itens.map((i) => i.id)).toEqual(["av-006"]);
    expect(montarCentralAvisos(AVISOS, PESSOAS.bruno.email, AGORA).itens).toEqual([]);
    expect(montarCentralAvisos(AVISOS, ANA.toUpperCase(), AGORA).itens).toHaveLength(5);
  });

  it("aviso lido some 90 dias depois de lido; o não lido nunca expira", () => {
    const base: AvisoTreinamento = { id: "x", destinatarioEmail: ANA, tipo: "PONTOS", titulo: "t", texto: "t", linkPortal: "/treinamentos/meus", lido: true, enviarEmail: false, criadoEmUtc: "2026-01-01T12:00:00.000Z" };
    const lidoRecente = { ...base, id: "a", lidoEmUtc: "2026-10-10T12:00:00.000Z" };
    const lidoAntigo = { ...base, id: "b", lidoEmUtc: "2026-08-01T12:00:00.000Z" };
    const naoLidoAntigo = { ...base, id: "c", lido: false };
    const semDataDeLeitura = { ...base, id: "d" };
    expect(montarCentralAvisos([lidoRecente, lidoAntigo, naoLidoAntigo, semDataDeLeitura], ANA, AGORA).itens.map((i) => i.id).sort()).toEqual(["a", "c"]);
  });

  it("destino aceita só rotas internas conhecidas", () => {
    expect(destinoDoAviso("/treinamentos/gerenciar/lista/tur-009")).toEqual({ tipo: "lista", turmaId: "tur-009" });
    expect(destinoDoAviso("/treinamentos/gerenciar/agendamento/agd-1")).toEqual({ tipo: "agendamento", agendamentoId: "agd-1" });
    expect(destinoDoAviso("/treinamentos/gerenciar/cadastro/trn-9")).toEqual({ tipo: "cadastro", treinamentoId: "trn-9" });
    expect(destinoDoAviso("/treinamentos/gestao")).toEqual({ tipo: "rota", to: "/treinamentos/gestao" });
    for (const estranho of ["https://malicioso.example/x", "//malicioso.example", "javascript:alert(1)", "/admin/usuarios", "/treinamentos/presenca/a/b", ""]) {
      expect(destinoDoAviso(estranho)).toEqual({ tipo: "rota", to: "/treinamentos/meus" });
    }
  });
});

describe("marcar como lido", () => {
  it("marca um aviso, vários ou todos, e devolve só o que mudou", () => {
    const um = marcarAvisosComoLidos(AVISOS, ANA, ["av-001"], AGORA);
    expect(um).toEqual([expect.objectContaining({ id: "av-001", lido: true, lidoEmUtc: AGORA })]);
    expect(marcarAvisosComoLidos(AVISOS, ANA, "todos", AGORA).map((a) => a.id).sort()).toEqual(["av-001", "av-003"]);
    expect(marcarAvisosComoLidos(AVISOS, ANA, ["av-002"], AGORA)).toEqual([]);
  });

  it("não mexe nos avisos de outra pessoa nem em ids inexistentes", () => {
    expect(marcarAvisosComoLidos(AVISOS, PESSOAS.bruno.email, ["av-001"], AGORA)).toEqual([]);
    expect(marcarAvisosComoLidos(AVISOS, PESSOAS.bruno.email, "todos", AGORA)).toEqual([]);
    expect(marcarAvisosComoLidos(AVISOS, ANA, ["inexistente"], AGORA)).toEqual([]);
  });

  it("depois de marcar, o contador cai e o aviso continua na central", () => {
    const atualizado = AVISOS.map((a) => marcarAvisosComoLidos(AVISOS, ANA, "todos", AGORA).find((m) => m.id === a.id) ?? a);
    const central = montarCentralAvisos(atualizado, ANA, AGORA);
    expect(central.naoLidos).toBe(0);
    expect(central.itens).toHaveLength(5);
  });
});

describe("avisos gerados pelas ações", () => {
  it("GP aprova agendamento presencial: convite de agenda para cada participante e aviso ao responsável", () => {
    const r = aprovarAgendamento(DADOS, GP, DIRETORIO, "agd-009", AGORA, novoId);
    if ("erro" in r) throw new Error(r.erro);
    const avisos = avisosDeAgendamentoAprovado({ agendamento: r.agendamento, treinamento: TREINAMENTOS.find((t) => t.id === "trn-002")!, turmas: r.geradas!.turmas, presencas: r.geradas!.presencas, agoraUtc: AGORA, novoId });
    const agenda = avisos.filter((a) => a.tipo === "AGENDA");
    expect(agenda.map((a) => a.destinatarioEmail).sort()).toEqual([PESSOAS.ana.email, PESSOAS.bruno.email].sort());
    expect(agenda[0]).toMatchObject({ titulo: "Convite para Atendimento ao Cliente", texto: "16/12, 09h00 às 11h00, Sala de Reuniões 1. O convite está na sua agenda do Teams.", lido: false });
    expect(avisos.find((a) => a.tipo === "RESPONSAVEL")).toMatchObject({ destinatarioEmail: PESSOAS.bruno.email, linkPortal: "/treinamentos/gerenciar/agendamento/agd-009" });
  });

  it("vídeo aula aprovada libera o vídeo com o prazo para cada convidado", () => {
    const video = { ...AGENDAMENTOS[3]!, id: "agd-video", statusAprovacao: "Aguardando aprovação GP" as const, situacao: "Pendente" as const };
    const dados = { ...DADOS, agendamentos: [...AGENDAMENTOS, video] };
    const r = aprovarAgendamento(dados, GP, DIRETORIO, "agd-video", AGORA, novoId);
    if ("erro" in r) throw new Error(r.erro);
    const avisos = avisosDeAgendamentoAprovado({ agendamento: r.agendamento, treinamento: TREINAMENTOS.find((t) => t.id === "trn-004")!, turmas: r.geradas!.turmas, presencas: r.geradas!.presencas, agoraUtc: AGORA, novoId });
    const videos = avisos.filter((a) => a.tipo === "VIDEO_AULA");
    expect(videos).toHaveLength(4);
    expect(videos[0]).toMatchObject({ titulo: "Vídeo aula liberada: Integração de Segurança", linkPortal: `/treinamentos/video/${r.geradas!.turmas[0]!.id}`, enviarEmail: true });
  });

  it("confirmar a lista avisa só quem ficou marcado", () => {
    const turmaId = "tur-011";
    const marcados = PRESENCAS.filter((p) => p.turmaId === turmaId && p.participanteEmail !== PESSOAS.elisa.email).map((p) => p.id);
    const r = aplicarConfirmacaoParticipantes(DADOS, RESP, PESSOAS.helena.email, turmaId, marcados, AGORA);
    if ("erro" in r) throw new Error(r.erro);
    const avisos = avisosDeListaConfirmada({ turma: r.turma, treinamento: TREINAMENTOS.find((t) => t.id === "trn-008")!, presencas: r.presencas, agoraUtc: AGORA, novoId });
    expect(avisos.map((a) => a.destinatarioEmail).sort()).toEqual([PESSOAS.carla.email, PESSOAS.diego.email].sort());
    expect(avisos[0]).toMatchObject({ tipo: "PRESENCA", titulo: "Confirme sua presença em Comunicação Assertiva", linkPortal: `/treinamentos/presenca/${turmaId}` });
    expect(avisos[0]!.texto).toBe("O responsável marcou você como participante da Turma 1. Prazo: 07/12, 11h00.");
  });

  it("finalizar avisa quem compareceu para avaliar, e ninguém mais", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, { email: PESSOAS.gabriela.email, nome: "Gabriela Torres" }, "tur-012", AGORA, false);
    if ("erro" in r) throw new Error(r.erro);
    const avisos = avisosDeFinalizacao({ turma: r.turma, treinamento: TREINAMENTOS.find((t) => t.id === "trn-003")!, presencas: r.presencas, agoraUtc: AGORA, novoId });
    expect(avisos.map((a) => a.destinatarioEmail).sort()).toEqual([PESSOAS.carla.email, PESSOAS.diego.email].sort());
    expect(avisos[0]).toMatchObject({ tipo: "AVALIACAO", titulo: "LGPD na Prática foi finalizado", linkPortal: "/treinamentos/avaliacao/tur-012" });
  });

  it("decisão sobre cadastro e devolução de agendamento chegam ao responsável com o motivo", () => {
    const reprovado = { ...TREINAMENTOS.find((t) => t.id === "trn-009")!, status: "Reprovado" as const, motivoReprovacao: "Conteúdo duplicado." };
    expect(avisoDeDecisaoCadastro({ treinamento: reprovado, agoraUtc: AGORA, novoId })).toMatchObject({
      destinatarioEmail: PESSOAS.diego.email, tipo: "RESPONSAVEL", titulo: "Cadastro reprovado: Gestão do Tempo", texto: "Conteúdo duplicado.", linkPortal: "/treinamentos/gerenciar/cadastro/trn-009",
    });
    expect(avisoDeDecisaoCadastro({ treinamento: { ...reprovado, status: "Aprovado" }, agoraUtc: AGORA, novoId })).toMatchObject({ titulo: "Cadastro aprovado: Gestão do Tempo", texto: "Você já pode agendar turmas deste treinamento." });

    const devolvido = { ...AGENDAMENTOS.find((a) => a.id === "agd-009")!, statusAprovacao: "Pendente" as const, motivoReprovacaoOuCancelamento: "Troque a sala." };
    expect(avisoDeAgendamentoDevolvido({ agendamento: devolvido, treinamento: TREINAMENTOS.find((t) => t.id === "trn-002")!, agoraUtc: AGORA, novoId })).toMatchObject({
      destinatarioEmail: PESSOAS.bruno.email, titulo: "Agendamento devolvido: Atendimento ao Cliente", texto: "Troque a sala.", enviarEmail: true,
    });
  });

  it("todo link gerado vira uma rota tipada conhecida", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, { email: PESSOAS.gabriela.email, nome: "G" }, "tur-012", AGORA, false);
    if ("erro" in r) throw new Error(r.erro);
    const todos = avisosDeFinalizacao({ turma: r.turma, treinamento: TREINAMENTOS[2]!, presencas: r.presencas, agoraUtc: AGORA, novoId });
    for (const aviso of todos) expect(destinoDoAviso(aviso.linkPortal).tipo).not.toBe("rota");
  });
});
