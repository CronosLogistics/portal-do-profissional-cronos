import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import { calcularPontosSemestre } from "@/lib/treinamentos.rules";
import { montarHistorico, type DadosTreinamentos } from "@/lib/treinamentos-colaborador.rules";
import { montarVisaoResponsavel } from "@/lib/treinamentos-responsavel.rules";
import {
  aprovarAgendamento,
  decidirCadastro,
  devolverAgendamento,
  faltasParaAprovarAgendamento,
  finalizarTurma,
  haQuantoTempo,
  lembrarResponsavel,
  montarPainelGestao,
  textoFaltasAgendamento,
  type FinalizacaoGravada,
} from "@/lib/treinamentos-gestao.rules";
import type { PerfilTreinamento, PresencaHistorico, TurmaPresenca } from "@/lib/treinamentos-types";

const AGORA = AGORA_REFERENCIA_UTC;
const DIRETORIO = Object.values(PESSOAS);
const NOMES = Object.fromEntries(DIRETORIO.map((pessoa) => [pessoa.email.toLowerCase(), pessoa.nome]));
const DADOS: DadosTreinamentos = {
  treinamentos: TREINAMENTOS, agendamentos: AGENDAMENTOS, turmas: TURMAS, presencas: PRESENCAS,
  avaliacoes: AVALIACOES, pontuacoes: PONTUACOES, nomes: NOMES,
};

const SEM_PAPEL: PerfilTreinamento = { lider: false, gestaoPessoas: false, admin: false, responsavelEmAlgum: false, instrutorEmAlgum: false };
const GP: PerfilTreinamento = { ...SEM_PAPEL, gestaoPessoas: true };
const ADMIN: PerfilTreinamento = { ...SEM_PAPEL, admin: true };
const RESPONSAVEL: PerfilTreinamento = { ...SEM_PAPEL, responsavelEmAlgum: true };
const AUTOR = { email: PESSOAS.gabriela.email, nome: PESSOAS.gabriela.nome };
const novoId = (prefixo: string) => `${prefixo}-novo`;

describe("painel da GP: filas", () => {
  const painel = montarPainelGestao(DADOS, DIRETORIO, AGORA);

  it("cada contador diz o que conta: cadastros, agendamentos e turmas", () => {
    expect(painel.contagens).toEqual({ cadastros: 2, agendamentos: 1, turmas: 1, responsavel: 2 });
  });

  it("cadastros pendentes: o mais antigo primeiro, com o link do vídeo só em vídeo aula", () => {
    expect(painel.cadastros.map((c) => c.id)).toEqual(["trn-010", "trn-009"]);
    expect(painel.cadastros[0]).toMatchObject({ titulo: "Integração de Segurança 2027 (vídeo aula)" });
    expect(painel.cadastros[0]!.linkVideoValidacao).toMatch(/^https:\/\//);
    expect(painel.cadastros[1]!.linkVideoValidacao).toBeNull();
    expect(painel.cadastros[1]!.meta).toBe("Treinamento (entre setores) · Presencial · 2h · enviado por Diego Rocha em 03/12");
  });

  it("agendamento pendente resume datas, local, participantes e responsável", () => {
    expect(painel.agendamentos).toEqual([
      { id: "agd-009", titulo: "Atendimento ao Cliente", meta: "16/12 · Sala de Reuniões 1 · 2 participantes · Bruno Lima", podeAprovar: true, impedimento: null },
    ]);
  });

  it("Finalizar turmas: só as que estão em Aguardando GP, com presentes, faltas e observação; finalizadas recentes ficam depois", () => {
    expect(painel.turmas[0]).toEqual({
      turmaId: "tur-012",
      titulo: "LGPD na Prática · Turma 1",
      responsavel: "Elisa Prado",
      quando: "01/12, 09h00",
      situacao: "para-finalizar",
      compareceram: 2,
      faltaram: 1,
      assinaram: null,
      observacao: "Fábio saiu antes do fim da turma por um chamado urgente.",
      finalizacao: null,
    });
    expect(painel.turmas.find((t) => t.turmaId === "tur-006")).toMatchObject({ situacao: "finalizada", finalizacao: "Finalizada em 01/12 por Gabriela Torres", assinaram: 3 });
    const comInstrutor = {
      ...DADOS,
      presencas: [...PRESENCAS, {
        id: "pre-instrutor-gp", agendamentoId: "agd-011", turmaId: "tur-012", codigoTurma: "T1" as const,
        participanteEmail: PESSOAS.elisa.email, participanteNome: PESSOAS.elisa.nome, departamento: PESSOAS.elisa.departamento,
        marcadoPeloResponsavel: true, respostaParticipante: "Sim" as const, presenca: "Compareceu" as const, validadoPelaGp: false, avaliacaoRespondida: false, auditoria: [],
      }],
    };
    expect(montarPainelGestao(comInstrutor, DIRETORIO, AGORA).turmas.find((t) => t.turmaId === "tur-012")).toMatchObject({ compareceram: 2, faltaram: 1, assinaram: null });
    expect(painel.turmas.some((t) => t.turmaId === "tur-007")).toBe(false);
    expect(painel.turmas.some((t) => t.turmaId === "tur-009" || t.turmaId === "tur-001")).toBe(false);
  });

  it("Aguardando ação do responsável: marcação e conferência, da mais antiga para a mais recente, com há quanto tempo", () => {
    expect(painel.aguardandoResponsavel).toEqual([
      { turmaId: "tur-009", titulo: "Procedimento de Expedição · Turma 2", etapa: "Concluir a conferência", desde: "há 7 dias", desdeUtc: "2026-11-26T18:30:00.000Z", responsavel: "Helena Costa", ultimoLembrete: null },
      { turmaId: "tur-011", titulo: "Comunicação Assertiva · Turma 1", etapa: "Marcar quem participou", desde: "há 3 horas", desdeUtc: "2026-12-04T14:00:00.000Z", responsavel: "Helena Costa", ultimoLembrete: null },
    ]);
  });

  it("turma com os participantes assinando ou ainda futura não depende do responsável", () => {
    const ids = painel.aguardandoResponsavel.map((a) => a.turmaId);
    expect(ids).not.toContain("tur-001");
    expect(ids).not.toContain("tur-002");
  });

  it("há quanto tempo: minutos, horas e dias", () => {
    expect(haQuantoTempo("2026-12-04T17:00:00.000Z", AGORA)).toBe("há 8 minutos");
    expect(haQuantoTempo("2026-12-04T16:00:00.000Z", AGORA)).toBe("há 1 hora");
    expect(haQuantoTempo("2026-12-03T17:00:00.000Z", AGORA)).toBe("há 1 dia");
    expect(haQuantoTempo(AGORA, AGORA)).toBe("há 1 minuto");
  });
});


describe("aprovar ou reprovar cadastro", () => {
  it("só GP e administradores decidem", () => {
    for (const perfil of [SEM_PAPEL, RESPONSAVEL]) {
      expect(decidirCadastro(DADOS, perfil, "trn-009", { tipo: "aprovar" })).toEqual({ erro: "Só a Gestão de Pessoas ou administradores aprovam cadastros." });
    }
    expect(decidirCadastro(DADOS, ADMIN, "trn-009", { tipo: "aprovar" })).toMatchObject({ treinamento: { id: "trn-009", status: "Aprovado" } });
  });

  it("aprovar muda o status para Aprovado", () => {
    const r = decidirCadastro(DADOS, GP, "trn-009", { tipo: "aprovar" });
    expect(r).toMatchObject({ treinamento: { id: "trn-009", status: "Aprovado" } });
  });

  it("painel exibe a classificação oficial do SharePoint para Intradepartamental", () => {
    const pendenteIntra = { ...TREINAMENTOS[0]!, id: "trn-intra", status: "Pendente" as const, classificacao: "Intradepartamental" as const };
    const painel = montarPainelGestao({ ...DADOS, treinamentos: [...DADOS.treinamentos, pendenteIntra] }, DIRETORIO, AGORA);
    const item = painel.cadastros.find((c) => c.id === "trn-intra");
    expect(item?.meta).toContain("Treinamento (intrassetores)");
    expect(item?.meta).not.toContain("Intradepartamental");
  });

  it("reprovar exige motivo e o guarda no cadastro", () => {
    expect(decidirCadastro(DADOS, GP, "trn-009", { tipo: "reprovar", motivo: "  " })).toHaveProperty("erro");
    expect(decidirCadastro(DADOS, GP, "trn-009", { tipo: "reprovar", motivo: "x".repeat(501) })).toHaveProperty("erro");
    expect(decidirCadastro(DADOS, GP, "trn-009", { tipo: "reprovar", motivo: " Conteúdo duplicado " })).toMatchObject({
      treinamento: { status: "Reprovado", motivoReprovacao: "Conteúdo duplicado" },
    });
  });

  it("cadastro já analisado ou inexistente não é decidido de novo", () => {
    expect(decidirCadastro(DADOS, GP, "trn-001", { tipo: "aprovar" })).toEqual({ erro: "Este cadastro já foi analisado." });
    expect(decidirCadastro(DADOS, GP, "inexistente", { tipo: "aprovar" })).toEqual({ erro: "Treinamento não encontrado." });
  });
});

describe("aprovar ou devolver agendamento", () => {
  it("aprovar cria as turmas e as presenças e marca o agendamento como Agendado", () => {
    const r = aprovarAgendamento(DADOS, GP, DIRETORIO, "agd-009", AGORA, novoId);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.agendamento).toMatchObject({ statusAprovacao: "Aprovado", situacao: "Agendado", emailsInstrutor: [PESSOAS.juliana.email] });
    expect(r.geradas!.turmas).toHaveLength(1);
    expect(r.geradas!.turmas[0]).toMatchObject({ agendamentoId: "agd-009", codigoTurma: "T1", statusLista: "Pendente" });
    expect(r.geradas!.presencas.map((p) => p.participanteEmail).sort()).toEqual([PESSOAS.ana.email, PESSOAS.bruno.email].sort());
    expect(r.geradas!.presencas.every((p) => p.presenca === "Pendente" && !p.validadoPelaGp)).toBe(true);
  });

  it("vídeo aula conta o prazo a partir da aprovação", () => {
    const video = {
      ...AGENDAMENTOS[3]!,
      id: "agd-video", statusAprovacao: "Aguardando aprovação GP" as const, situacao: "Pendente" as const,
      turmas: [{ ...AGENDAMENTOS[3]!.turmas[0]!, inicioUtc: "2026-12-01T12:00:00.000Z", fimUtc: "2026-12-01T12:00:00.000Z" }],
    };
    const r = aprovarAgendamento({ ...DADOS, agendamentos: [...AGENDAMENTOS, video] }, GP, DIRETORIO, "agd-video", AGORA, novoId);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.agendamento.turmas[0]).toMatchObject({ inicioUtc: AGORA, fimUtc: AGORA });
    expect(r.geradas!.turmas[0]).toMatchObject({ formato: "Vídeo aula", statusLista: "Aguardando participantes" });
  });

  it("não aprova sem permissão, fora da fila ou com o cadastro do treinamento ainda pendente", () => {
    expect(aprovarAgendamento(DADOS, RESPONSAVEL, DIRETORIO, "agd-009", AGORA, novoId)).toEqual({ erro: "Só a Gestão de Pessoas ou administradores aprovam agendamentos." });
    expect(aprovarAgendamento(DADOS, ADMIN, DIRETORIO, "agd-009", AGORA, novoId)).toMatchObject({ agendamento: { statusAprovacao: "Aprovado" } });
    expect(aprovarAgendamento(DADOS, GP, DIRETORIO, "agd-001", AGORA, novoId)).toEqual({ erro: "Este agendamento não está aguardando aprovação." });
    const pendente = { ...DADOS, treinamentos: TREINAMENTOS.map((t) => (t.id === "trn-002" ? { ...t, status: "Pendente" as const } : t)) };
    expect(aprovarAgendamento(pendente, GP, DIRETORIO, "agd-009", AGORA, novoId)).toEqual({ erro: "Aprove o cadastro do treinamento antes de aprovar as turmas." });
  });

  it("agendamento incompleto permanece na fila, sem Aprovar, e o servidor recusa a aprovação", () => {
    const incompleto = {
      ...AGENDAMENTOS.find((a) => a.id === "agd-009")!,
      id: "agd-incompleto",
      turmas: [],
    };
    const dados = { ...DADOS, agendamentos: [...AGENDAMENTOS, incompleto] };
    expect(faltasParaAprovarAgendamento(incompleto)).toEqual(["data", "participantes", "sala"]);
    expect(textoFaltasAgendamento(["data", "participantes", "sala"])).toBe("Não é possível aprovar: faltam data, participantes e sala.");
    expect(montarPainelGestao(dados, DIRETORIO, AGORA).agendamentos.find((a) => a.id === "agd-incompleto")).toMatchObject({
      meta: "— · Local a definir · 0 participantes · Bruno Lima",
      podeAprovar: false,
      impedimento: "Não é possível aprovar: faltam data, participantes e sala.",
    });
    expect(aprovarAgendamento(dados, GP, DIRETORIO, "agd-incompleto", AGORA, novoId)).toEqual({
      erro: "Não é possível aprovar: faltam data, participantes e sala. Devolva ao responsável para ajustar.",
    });
    expect(devolverAgendamento(dados, GP, "agd-incompleto", "Informe data, sala e participantes.")).toMatchObject({
      agendamento: { statusAprovacao: "Pendente" },
    });
  });

  it("só online incompleto não exige sala; presencial sem sala ou sem participantes também bloqueia", () => {
    const base = AGENDAMENTOS.find((a) => a.id === "agd-009")!;
    const { sala: _sala, ...semSala } = base.turmas[0]!;
    expect(faltasParaAprovarAgendamento({ ...base, formato: "Online (Teams)", turmas: [] })).toEqual(["data", "participantes"]);
    expect(faltasParaAprovarAgendamento({ ...base, turmas: [{ ...semSala, participantesEmails: [] }] })).toEqual(["participantes", "sala"]);
    expect(faltasParaAprovarAgendamento({ ...base, formato: "Online (Teams)", turmas: [{ ...semSala, modalidadeTeams: "online" }] })).toEqual([]);
  });

  it("devolver exige motivo, volta para Pendente e o responsável vê o agendamento como devolvido", () => {
    expect(devolverAgendamento(DADOS, GP, "agd-009", " ")).toHaveProperty("erro");
    const r = devolverAgendamento(DADOS, GP, "agd-009", "Troque a sala: ela está reservada.");
    if ("erro" in r) throw new Error(r.erro);
    expect(r.agendamento).toMatchObject({ statusAprovacao: "Pendente", situacao: "Pendente", motivoReprovacaoOuCancelamento: "Troque a sala: ela está reservada." });

    const depois = { ...DADOS, agendamentos: AGENDAMENTOS.map((a) => (a.id === "agd-009" ? r.agendamento : a)) };
    const linha = montarVisaoResponsavel(depois, PESSOAS.bruno.email, AGORA).linhas.find((l) => l.chave === "agd-009");
    expect(linha).toMatchObject({ situacao: { chave: "devolvido", tom: "alerta" }, acao: { rotulo: "Ajustar e reenviar" } });
    expect(depois.agendamentos.find((a) => a.id === "agd-009")!.statusAprovacao).toBe("Pendente");
    expect(montarPainelGestao(depois, DIRETORIO, AGORA).contagens.agendamentos).toBe(0);
  });
});


/** Vídeo aula (sem item em Anexos) que chegou à GP: Ana assistiu, Bruno não, Carla e Diego não responderam. */
function comVideoNaGp(): DadosTreinamentos {
  return {
    ...DADOS,
    turmas: TURMAS.map((t) => (t.id === "tur-005" ? { ...t, statusLista: "Aguardando GP" as const, prazoConfirmacaoUtc: "2026-12-01T02:59:00.000Z" } : t)),
    presencas: PRESENCAS.map((p): PresencaHistorico => (p.id === "pre-014" ? { ...p, respostaParticipante: "Sim", presenca: "Compareceu" } : p)),
  };
}

function aplicar(dados: DadosTreinamentos, r: FinalizacaoGravada): DadosTreinamentos {
  return {
    ...dados,
    turmas: dados.turmas.map((t) => (t.id === r.turma.id ? r.turma : t)),
    presencas: dados.presencas.map((p) => r.presencas.find((nova) => nova.id === p.id) ?? p),
    agendamentos: dados.agendamentos.map((a) => (r.agendamento && a.id === r.agendamento.id ? r.agendamento : a)),
  };
}

describe("finalizar turma", () => {
  it("só a GP ou administradores finalizam", () => {
    for (const perfil of [SEM_PAPEL, RESPONSAVEL]) {
      expect(finalizarTurma(DADOS, perfil, AUTOR, "tur-012", AGORA)).toEqual({ erro: "Só a Gestão de Pessoas ou administradores finalizam turmas." });
    }
    const admin = finalizarTurma(DADOS, ADMIN, AUTOR, "tur-012", AGORA);
    expect(admin).toMatchObject({ tipo: "fluxo", pedido: { acao: "finalizar", anexoId: "anx-012" } });
  });

  it("turma com item em Anexos vira o pedido finalizar ao fluxo, com o e-mail de quem clicou", () => {
    const r = finalizarTurma(DADOS, GP, { ...AUTOR, email: " Gabriela.Torres@cronoslogistics.com.br " }, "tur-012", AGORA);
    if ("erro" in r) throw new Error(r.erro);
    expect(r).toMatchObject({ tipo: "fluxo", pedido: { acao: "finalizar", anexoId: "anx-012", email: PESSOAS.gabriela.email } });
    if (r.tipo !== "fluxo") throw new Error("esperava fluxo");
    expect(r.presencas.map((p) => p.participanteNome)).toEqual(["Carla Mendes", "Diego Rocha", "Fábio Nunes"]);
  });

  it("só finaliza o que está em Aguardando GP; finalizada não volta; sem item em Anexos não chama o fluxo", () => {
    expect(finalizarTurma(DADOS, GP, AUTOR, "tur-009", AGORA)).toEqual({ erro: "A lista desta turma ainda não chegou à Gestão de Pessoas." });
    expect(finalizarTurma(DADOS, GP, AUTOR, "tur-006", AGORA)).toEqual({ erro: "Esta turma já foi finalizada." });
    const semAnexo = { ...DADOS, turmas: TURMAS.map((t): TurmaPresenca => (t.id === "tur-012" ? (({ anexoId: _anexo, ...resto }) => resto)(t) : t)) };
    expect(finalizarTurma(semAnexo, GP, AUTOR, "tur-012", AGORA)).toEqual({ erro: "A lista de presença desta turma não está no SharePoint (Anexos - Treinamento)." });
  });

  it("vídeo aula: valida as presenças, quem não respondeu vira Faltou e o agendamento fecha com a última turma", () => {
    const r = finalizarTurma(comVideoNaGp(), GP, AUTOR, "tur-005", AGORA);
    if ("erro" in r || r.tipo !== "gravacao") throw new Error("esperava gravação");
    expect(r.turma).toMatchObject({ statusLista: "Finalizado", finalizadoPorEmail: PESSOAS.gabriela.email, finalizadoEmUtc: AGORA });
    expect(r.turma.auditoria.at(-1)).toMatchObject({ acao: "Finalizou a turma", autorNome: "Gabriela Torres" });
    expect(r.presencas.map((p) => [p.participanteNome, p.presenca, p.validadoPelaGp])).toEqual([
      ["Ana Souza", "Compareceu", true],
      ["Bruno Lima", "Faltou", true],
      ["Carla Mendes", "Faltou", true],
      ["Diego Rocha", "Faltou", true],
    ]);
    expect(r.agendamento).toMatchObject({ id: "agd-004", situacao: "Finalizado" });
    expect(r.pontos).toEqual([]);
  });

  it("depois de finalizada, quem compareceu tem a avaliação e a turma sai da fila da GP", () => {
    const dados = comVideoNaGp();
    const r = finalizarTurma(dados, GP, AUTOR, "tur-005", AGORA);
    if ("erro" in r || r.tipo !== "gravacao") throw new Error("esperava gravação");
    const depois = aplicar(dados, r);
    expect(montarPainelGestao(depois, DIRETORIO, AGORA).turmas.find((t) => t.turmaId === "tur-005")).toMatchObject({ situacao: "finalizada" });
    expect(montarHistorico(depois, PESSOAS.ana.email, AGORA).linhas.find((l) => l.turmaId === "tur-005")).toBeDefined();
    expect(finalizarTurma(depois, GP, AUTOR, "tur-005", AGORA)).toEqual({ erro: "Esta turma já foi finalizada." });
  });

  it("pontos conferem com a regra semestral das presenças validadas", () => {
    const dados = { ...comVideoNaGp(), treinamentos: TREINAMENTOS.map((t) => (t.id === "trn-004" ? { ...t, classificacao: "Treinamento Interno (entre setores)" as const } : t)) };
    const r = finalizarTurma(dados, GP, AUTOR, "tur-005", AGORA);
    if ("erro" in r || r.tipo !== "gravacao") throw new Error("esperava gravação");
    expect(r.pontos).toEqual([{ email: PESSOAS.ana.email, ano: 2026, semestre: 2, pontos: 60 }]);
    const depois = aplicar(dados, r);
    const registros = depois.presencas
      .filter((p) => p.participanteEmail === PESSOAS.ana.email && p.turmaId === "tur-005")
      .map((p) => ({ presenca: p.presenca, validadoPelaGp: p.validadoPelaGp, classificacao: "Treinamento Interno (entre setores)" as const, inicioUtc: "2026-11-28T12:00:00.000Z" }));
    expect(calcularPontosSemestre(registros, { ano: 2026, semestre: 2 })).toBe(60);
  });
});

describe("lembrar o responsável", () => {
  it("cria o aviso só no portal, com o que falta fazer e link para a lista, e registra na auditoria", () => {
    const r = lembrarResponsavel(DADOS, GP, AUTOR, "tur-009", AGORA, novoId);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.aviso).toMatchObject({
      id: "av-novo",
      destinatarioEmail: PESSOAS.helena.email,
      tipo: "RESPONSAVEL",
      linkPortal: "/treinamentos/gerenciar/lista/tur-009",
      lido: false,
      enviarEmail: false,
    });
    expect(r.aviso.titulo).toBe("Concluir a conferência: Procedimento de Expedição · Turma 2");
    expect(r.turma.auditoria.at(-1)).toMatchObject({ acao: "Lembrou o responsável de enviar a lista", autorNome: "Gabriela Torres" });
    const marcacao = lembrarResponsavel(DADOS, GP, AUTOR, "tur-011", AGORA, novoId);
    if ("erro" in marcacao) throw new Error(marcacao.erro);
    expect(marcacao.aviso.titulo).toBe("Marcar quem participou: Comunicação Assertiva · Turma 1");
  });

  it("limita a um lembrete por turma a cada 24 horas e mostra o último na fila", () => {
    const primeiro = lembrarResponsavel(DADOS, GP, AUTOR, "tur-009", AGORA, novoId);
    if ("erro" in primeiro) throw new Error(primeiro.erro);
    const dados = { ...DADOS, turmas: TURMAS.map((t) => (t.id === "tur-009" ? primeiro.turma : t)) };
    expect(lembrarResponsavel(dados, GP, AUTOR, "tur-009", "2026-12-05T12:00:00.000Z", novoId)).toHaveProperty("erro");
    expect(lembrarResponsavel(dados, GP, AUTOR, "tur-009", "2026-12-05T17:09:00.000Z", novoId)).toHaveProperty("aviso");
    expect(montarPainelGestao(dados, DIRETORIO, AGORA).aguardandoResponsavel[0]!.ultimoLembrete).toBe("Lembrado em 04/12, 14h08");
  });

  it("administradores também lembram responsáveis e registram a autoria", () => {
    const autor = { email: "admin@cronoslogistics.com.br", nome: "Administrador" };
    const resultado = lembrarResponsavel(DADOS, ADMIN, autor, "tur-009", AGORA, novoId);
    if ("erro" in resultado) throw new Error(resultado.erro);
    expect(resultado.aviso.destinatarioEmail).toBe(PESSOAS.helena.email);
    expect(resultado.turma.auditoria.at(-1)).toMatchObject({ autorEmail: autor.email, autorNome: autor.nome });
  });

  it("bloqueia quem não é administrador nem GP e turmas que não esperam o responsável", () => {
    for (const perfil of [SEM_PAPEL, RESPONSAVEL, { ...SEM_PAPEL, lider: true }]) {
      expect(lembrarResponsavel(DADOS, perfil, AUTOR, "tur-009", AGORA, novoId)).toEqual({ erro: "Só administradores e Gestão de Pessoas lembram responsáveis." });
    }
    expect(lembrarResponsavel(DADOS, GP, AUTOR, "tur-001", AGORA, novoId)).toEqual({ erro: "Esta turma não aguarda o responsável." });
    expect(lembrarResponsavel(DADOS, GP, AUTOR, "tur-012", AGORA, novoId)).toEqual({ erro: "Esta turma não aguarda o responsável." });
  });
});
