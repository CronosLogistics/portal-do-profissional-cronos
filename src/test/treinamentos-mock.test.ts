import { describe, expect, it } from "vitest";
import {
  AGENDAMENTOS,
  AGORA_REFERENCIA_UTC,
  AVALIACOES,
  AVISOS,
  CONFIRMACOES_VIDEO,
  PESSOAS,
  PONTUACOES,
  PRESENCAS,
  TREINAMENTOS,
  TURMAS,
} from "@/lib/mocks/treinamentos-mock";
import {
  agendamentoDeveFinalizar,
  calcularPontosSemestre,
  calcularPrazoEfetivoTurmaUtc,
  elegivelParaAvaliacao,
  podeAcessarPortal,
  resolverPresencaFinal,
  validarCadastroTreinamento,
} from "@/lib/treinamentos.rules";
import type { ClassificacaoTreinamento, PresencaHistorico, StatusListaTurma, TurmaPresenca } from "@/lib/treinamentos-types";

const LISTAS_CONFIRMADAS: StatusListaTurma[] = ["Aguardando participantes", "Aguardando conferência", "Aguardando GP", "Finalizado"];
const agora = Date.parse(AGORA_REFERENCIA_UTC);

const porEmail = (email: string) => Object.values(PESSOAS).find((p) => p.email === email);
const turmaDe = (presenca: PresencaHistorico): TurmaPresenca => TURMAS.find((t) => t.id === presenca.turmaId)!;
const agendamentoDe = (turma: TurmaPresenca) => AGENDAMENTOS.find((a) => a.id === turma.agendamentoId)!;
const classificacaoDe = (turma: TurmaPresenca): ClassificacaoTreinamento => {
  const treinamentoId = agendamentoDe(turma).treinamentoId;
  return TREINAMENTOS.find((t) => t.id === treinamentoId)!.classificacao;
};

describe("Mock: identificadores e referências", () => {
  it("ids são únicos em cada lista", () => {
    for (const lista of [TREINAMENTOS, AGENDAMENTOS, TURMAS, PRESENCAS, CONFIRMACOES_VIDEO, AVALIACOES, AVISOS]) {
      const ids = lista.map((item) => item.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("todo agendamento aponta para um treinamento aprovado", () => {
    const aprovados = new Set(TREINAMENTOS.filter((t) => t.status === "Aprovado").map((t) => t.id));
    for (const agendamento of AGENDAMENTOS) expect(aprovados.has(agendamento.treinamentoId)).toBe(true);
  });

  it("agendamentos aguardando aprovação da GP ainda não têm turmas (turmas nascem da aprovação)", () => {
    for (const agendamento of AGENDAMENTOS.filter((a) => a.statusAprovacao === "Aguardando aprovação GP")) {
      expect(TURMAS.some((t) => t.agendamentoId === agendamento.id)).toBe(false);
      expect(agendamento.situacao).toBe("Pendente");
    }
  });

  it("cada turma existe na proposta do agendamento, com o mesmo horário", () => {
    for (const turma of TURMAS) {
      const proposta = agendamentoDe(turma).turmas.find((p) => p.codigo === turma.codigoTurma);
      expect(proposta, `${turma.id} sem proposta`).toBeDefined();
      expect(proposta!.inicioUtc).toBe(turma.inicioUtc);
      expect(proposta!.fimUtc).toBe(turma.fimUtc);
    }
  });

  it("cada presença referencia uma turma e grava o ID do agendamento (não do catálogo)", () => {
    for (const presenca of PRESENCAS) {
      const turma = turmaDe(presenca);
      expect(presenca.agendamentoId).toBe(turma.agendamentoId);
      expect(presenca.codigoTurma).toBe(turma.codigoTurma);
      expect(AGENDAMENTOS.some((a) => a.id === presenca.agendamentoId)).toBe(true);
    }
  });

  it("participantes da presença estão na proposta da turma e com dados da Profissionais Brasil", () => {
    for (const presenca of PRESENCAS) {
      const turma = turmaDe(presenca);
      const proposta = agendamentoDe(turma).turmas.find((p) => p.codigo === turma.codigoTurma)!;
      expect(proposta.participantesEmails).toContain(presenca.participanteEmail);
      const pessoa = porEmail(presenca.participanteEmail);
      expect(pessoa?.departamento).toBe(presenca.departamento);
    }
  });

  it("confirmações de vídeo aula batem com a presença registrada", () => {
    for (const confirmacao of CONFIRMACOES_VIDEO) {
      const presenca = PRESENCAS.find((p) => p.turmaId === confirmacao.turmaId && p.participanteEmail === confirmacao.participanteEmail)!;
      expect(presenca.presenca).toBe(confirmacao.assistiuIntegralmente ? "Compareceu" : "Faltou");
    }
  });

  it("todo treinamento do mock passa na validação de cadastro (inclui vídeo aula com link https)", () => {
    for (const treinamento of TREINAMENTOS) {
      expect(validarCadastroTreinamento(treinamento), treinamento.id).toEqual([]);
    }
  });

  it("instrutor externo é o único sem acesso ao portal", () => {
    for (const treinamento of TREINAMENTOS) {
      expect(treinamento.instrutorExterno).toBe(!podeAcessarPortal(treinamento.instrutorEmail));
    }
  });
});

describe("Mock: prazos e status coerentes com as regras", () => {
  it("o prazo de cada turma é o prazo efetivo calculado pelas unidades dos participantes", () => {
    for (const turma of TURMAS) {
      const agendamento = agendamentoDe(turma);
      if (agendamento.formato === "Vídeo aula") {
        expect(turma.prazoConfirmacaoUtc).toBe(agendamento.prazoVideoAulaUtc);
        continue;
      }
      const escritorios = PRESENCAS.filter((p) => p.turmaId === turma.id).map((p) => porEmail(p.participanteEmail)!.escritorio);
      expect(turma.prazoConfirmacaoUtc, turma.id).toBe(calcularPrazoEfetivoTurmaUtc(turma.fimUtc, escritorios));
    }
  });

  it("o status de cada presença é o resultado das regras (lista enviada e marcação; vídeo aula pela resposta e prazo)", () => {
    for (const presenca of PRESENCAS) {
      const turma = turmaDe(presenca);
      const esperado = resolverPresencaFinal({
        formato: turma.formato,
        listaConfirmada: LISTAS_CONFIRMADAS.includes(turma.statusLista),
        marcadoPeloResponsavel: presenca.marcadoPeloResponsavel,
        resposta: presenca.respostaParticipante,
        prazoEncerrado: Date.parse(turma.prazoConfirmacaoUtc) <= agora,
      });
      expect(presenca.presenca, presenca.id).toBe(esperado);
    }
  });

  it("só presenças de turmas finalizadas foram validadas pela GP", () => {
    for (const presenca of PRESENCAS.filter((p) => p.validadoPelaGp)) {
      expect(turmaDe(presenca).statusLista, presenca.id).toBe("Finalizado");
    }
  });

  it("agendamento está Finalizado exatamente quando todas as suas turmas estão finalizadas", () => {
    for (const agendamento of AGENDAMENTOS) {
      const turmas = TURMAS.filter((t) => t.agendamentoId === agendamento.id);
      if (turmas.length === 0) continue;
      expect(agendamento.situacao === "Finalizado", agendamento.id).toBe(agendamentoDeveFinalizar(turmas));
    }
  });

  it("prazo informado do vídeo aula é posterior à aprovação", () => {
    for (const agendamento of AGENDAMENTOS.filter((a) => a.formato === "Vídeo aula")) {
      expect(Date.parse(agendamento.prazoVideoAulaUtc!)).toBeGreaterThan(Date.parse(agendamento.criadoEmUtc));
    }
  });
});

describe("Mock: pontuação e avaliação", () => {
  it("pontuação semestral confere com o cálculo das regras a partir das presenças", () => {
    for (const linha of PONTUACOES) {
      const registros = PRESENCAS.filter((p) => p.participanteEmail === linha.emailProfissional).map((p) => {
        const turma = turmaDe(p);
        return { presenca: p.presenca, validadoPelaGp: p.validadoPelaGp, classificacao: classificacaoDe(turma), inicioUtc: turma.inicioUtc };
      });
      expect(calcularPontosSemestre(registros, { ano: linha.ano, semestre: linha.semestre }), linha.emailProfissional).toBe(linha.totalPontos);
    }
  });

  it("toda pessoa com pontos no semestre aparece na lista de pontuação", () => {
    const comPontos = new Set(
      PRESENCAS.filter((p) => {
        const turma = turmaDe(p);
        return calcularPontosSemestre([{ presenca: p.presenca, validadoPelaGp: p.validadoPelaGp, classificacao: classificacaoDe(turma), inicioUtc: turma.inicioUtc }], { ano: 2026, semestre: 2 }) > 0;
      }).map((p) => p.participanteEmail),
    );
    expect(new Set(PONTUACOES.map((p) => p.emailProfissional))).toEqual(comPontos);
  });

  it("avaliações registradas batem com as presenças marcadas como avaliação respondida", () => {
    const respondidas = PRESENCAS.filter((p) => p.avaliacaoRespondida).map((p) => p.participanteEmail).sort();
    const registradas = AVALIACOES.map((a) => a.Participante).sort();
    expect(registradas).toEqual(respondidas);
  });

  it("quem ainda não avaliou pode avaliar; quem avaliou não pode de novo", () => {
    const liderancaT1 = TURMAS.find((t) => t.id === "tur-006")!;
    for (const presenca of PRESENCAS.filter((p) => p.turmaId === liderancaT1.id)) {
      const elegivel = elegivelParaAvaliacao({
        presenca: presenca.presenca,
        validadoPelaGp: presenca.validadoPelaGp,
        turmaFinalizada: liderancaT1.statusLista === "Finalizado",
        jaRespondeu: presenca.avaliacaoRespondida,
      });
      if (presenca.presenca === "Compareceu" && !presenca.avaliacaoRespondida) expect(elegivel, presenca.id).toBe(true);
      else expect(elegivel, presenca.id).toBe(false);
    }
  });
});

describe("Mock: avisos", () => {
  it("central de avisos da Ana tem pelo menos um aviso não lido e cada um tem link para a tela", () => {
    const avisosAna = AVISOS.filter((a) => a.destinatarioEmail === PESSOAS.ana.email);
    expect(avisosAna.some((a) => !a.lido)).toBe(true);
    for (const aviso of avisosAna) expect(aviso.linkPortal.startsWith("/treinamentos/")).toBe(true);
  });
});
