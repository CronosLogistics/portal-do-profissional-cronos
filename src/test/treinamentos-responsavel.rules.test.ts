import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import type { DadosTreinamentos } from "@/lib/treinamentos-colaborador.rules";
import {
  agendamentoAntesDaData,
  aplicarEnvioParaGp,
  montarListaTurma,
  montarVisaoResponsavel,
  pedidoDaListaDoResponsavel,
  presencaEfetiva,
  statusListaEfetivo,
} from "@/lib/treinamentos-responsavel.rules";
import type { PerfilTreinamento, TurmaPresenca } from "@/lib/treinamentos-types";

const AGORA = AGORA_REFERENCIA_UTC;
const NOMES = Object.fromEntries(Object.values(PESSOAS).map((pessoa) => [pessoa.email.toLowerCase(), pessoa.nome]));
const DADOS: DadosTreinamentos = {
  treinamentos: TREINAMENTOS, agendamentos: AGENDAMENTOS, turmas: TURMAS, presencas: PRESENCAS,
  avaliacoes: AVALIACOES, pontuacoes: PONTUACOES, nomes: NOMES,
};

const SEM_PAPEL: PerfilTreinamento = { lider: false, gestaoPessoas: false, admin: false, responsavelEmAlgum: false, instrutorEmAlgum: false };
const RESPONSAVEL: PerfilTreinamento = { ...SEM_PAPEL, responsavelEmAlgum: true };
const INSTRUTOR: PerfilTreinamento = { ...SEM_PAPEL, instrutorEmAlgum: true };
const GP: PerfilTreinamento = { ...SEM_PAPEL, gestaoPessoas: true };

const HELENA = PESSOAS.helena.email;
const DIEGO = PESSOAS.diego.email;
const BRUNO = PESSOAS.bruno.email;
const ANA = PESSOAS.ana.email;

const comTurma = (turmaId: string, mudancas: Partial<TurmaPresenca>): DadosTreinamentos => ({
  ...DADOS,
  turmas: DADOS.turmas.map((t) => (t.id === turmaId ? { ...t, ...mudancas } : t)),
});
const semAnexo = (turmaId: string): DadosTreinamentos => ({
  ...DADOS,
  turmas: DADOS.turmas.map((t) => (t.id === turmaId ? (({ anexoId: _anexo, ...resto }) => resto)(t) : t)),
});
/** Vídeo aula com o prazo já vencido: a conferência do responsável está liberada. */
const VIDEO_VENCIDO = comTurma("tur-005", { prazoConfirmacaoUtc: "2026-12-01T02:59:00.000Z" });

describe("status efetivo da lista (presencial segue o Anexos; vídeo aula segue o prazo)", () => {
  it("presencial e Teams mostram exatamente o Status do item em Anexos: só os fluxos o mudam", () => {
    expect(statusListaEfetivo({ statusLista: "Pendente", formato: "Presencial", fimUtc: "2026-12-04T14:00:00.000Z", prazoConfirmacaoUtc: "2026-12-07T14:00:00.000Z" }, AGORA)).toBe("Pendente");
    expect(statusListaEfetivo({ statusLista: "Aguardando participantes", formato: "Híbrido", fimUtc: "2026-11-25T18:30:00.000Z", prazoConfirmacaoUtc: "2026-11-26T18:30:00.000Z" }, AGORA)).toBe("Aguardando participantes");
  });

  it("Aguardando responsável só vale depois do horário de fim da turma", () => {
    const turma = { statusLista: "Aguardando responsável" as const, formato: "Presencial" as const, fimUtc: "2026-12-04T18:00:00.000Z", prazoConfirmacaoUtc: "2026-12-07T14:00:00.000Z" };
    expect(statusListaEfetivo(turma, AGORA)).toBe("Pendente");
    expect(statusListaEfetivo(turma, "2026-12-04T18:00:00.000Z")).toBe("Aguardando responsável");
    const listaAntes = montarListaTurma(comTurma("tur-011", { fimUtc: "2026-12-04T18:00:00.000Z" }), RESPONSAVEL, HELENA, "tur-011", AGORA)!;
    expect(listaAntes.banner.texto).toContain("Depois que ela passar");
    expect(listaAntes.banner.texto).not.toContain("A turma passou");
    expect(listaAntes.acao).toBe("nenhuma");
  });

  it("vídeo aula: vencido o prazo, a lista aguarda a conferência do responsável", () => {
    const video = { statusLista: "Aguardando participantes", formato: "Vídeo aula", fimUtc: "2026-11-01T12:00:00.000Z" } as const;
    expect(statusListaEfetivo({ ...video, prazoConfirmacaoUtc: "2026-12-01T12:00:00.000Z" }, AGORA)).toBe("Aguardando conferência");
    expect(statusListaEfetivo({ ...video, prazoConfirmacaoUtc: "2026-12-30T12:00:00.000Z" }, AGORA)).toBe("Aguardando participantes");
  });

  it("presença efetiva: presencial vale o que o fluxo gravou; vídeo aula sem resposta depois do prazo é Faltou", () => {
    const presencial = { statusLista: "Aguardando participantes", formato: "Presencial", prazoConfirmacaoUtc: "2026-12-04T10:00:00.000Z" } as const;
    expect(presencaEfetiva(presencial, { presenca: "Compareceu", marcadoPeloResponsavel: true, respostaParticipante: "Sem resposta" }, AGORA)).toBe("Compareceu");
    const video = { statusLista: "Aguardando participantes", formato: "Vídeo aula", prazoConfirmacaoUtc: "2026-12-05T18:00:00.000Z" } as const;
    const semResposta = { presenca: "Pendente", marcadoPeloResponsavel: false, respostaParticipante: "Sem resposta" } as const;
    expect(presencaEfetiva(video, semResposta, AGORA)).toBe("Pendente");
    expect(presencaEfetiva({ ...video, prazoConfirmacaoUtc: "2026-12-04T10:00:00.000Z" }, semResposta, AGORA)).toBe("Faltou");
  });
});

describe("T6 · Meus treinamentos como responsável", () => {
  it("Helena: uma linha por agendamento, na ordem de urgência", () => {
    const visao = montarVisaoResponsavel(DADOS, HELENA, AGORA);
    expect(visao.linhas.map((l) => [l.titulo, l.situacao.chave, l.acao.rotulo])).toEqual([
      ["Comunicação Assertiva", "voce", "Marcar participantes"],
      ["Procedimento de Expedição", "conferencia", "Concluir conferência"],
      ["Excel Avançado", "part", "Acompanhar"],
      ["Liderança Situacional", "finalizado", "Ver lista"],
    ]);
  });

  it("mostra turmas e datas como no protótipo", () => {
    const linhas = montarVisaoResponsavel(DADOS, HELENA, AGORA).linhas;
    expect(linhas.find((l) => l.titulo === "Excel Avançado")).toMatchObject({ turmas: "2 turmas", proximaData: "T1: 03/12 · T2: 17/12" });
    expect(linhas.find((l) => l.titulo === "Liderança Situacional")).toMatchObject({ turmas: "1 turma", proximaData: "25/11" });
  });

  it("avisa as turmas que aguardam o responsável (marcação e conferência), com o link da mais antiga", () => {
    const aviso = montarVisaoResponsavel(DADOS, HELENA, AGORA).aguardandoVoce;
    expect(aviso).toEqual({
      titulo: "2 turmas aguardam você.",
      texto: "Procedimento de Expedição · Turma 2: o prazo das assinaturas venceu. Confira a lista e conclua. E mais 1.",
      turmaId: "tur-009",
    });
    expect(montarVisaoResponsavel(DADOS, BRUNO, AGORA).aguardandoVoce).toBeNull();
  });

  it("Diego: vídeo aula acompanhando e cadastros ainda sem aprovação, sem agendamento", () => {
    const linhas = montarVisaoResponsavel(DADOS, DIEGO, AGORA).linhas;
    expect(linhas.map((l) => [l.titulo, l.situacao.chave, l.acao.rotulo])).toEqual([
      ["Integração de Segurança (vídeo aula)", "part", "Acompanhar"],
      ["Gestão do Tempo", "aguardando-gp", "Ver cadastro"],
      ["Integração de Segurança 2027 (vídeo aula)", "aguardando-gp", "Ver cadastro"],
    ]);
    expect(linhas[0]).toMatchObject({ turmas: "Vídeo", proximaData: "Prazo: 12/12" });
    expect(linhas[1]).toMatchObject({ turmas: "—", proximaData: "—" });
  });

  it("Bruno: agendado edita, aguardando aprovação edita, finalizado só consulta", () => {
    const linhas = montarVisaoResponsavel(DADOS, BRUNO, AGORA).linhas;
    expect(linhas.map((l) => [l.situacao.chave, l.acao.rotulo, l.acao.destino.tipo])).toEqual([
      ["agendado", "Editar", "agendamento"],
      ["aguardando-gp", "Editar", "agendamento"],
      ["finalizado", "Ver lista", "lista"],
    ]);
  });

  it("quem não organiza nada não vê linhas", () => {
    expect(montarVisaoResponsavel(DADOS, ANA, AGORA)).toEqual({ aguardandoVoce: null, linhas: [] });
  });

  it("aprovado sem agendamento oferece agendar; reprovado só consulta", () => {
    const dados: DadosTreinamentos = {
      ...DADOS,
      treinamentos: [
        ...TREINAMENTOS,
        { ...TREINAMENTOS[0]!, id: "trn-x1", titulo: "Novo aprovado", responsavelEmail: ANA },
        { ...TREINAMENTOS[0]!, id: "trn-x2", titulo: "Novo reprovado", responsavelEmail: ANA, status: "Reprovado", motivoReprovacao: "Duplicado" },
      ],
    };
    expect(montarVisaoResponsavel(dados, ANA, AGORA).linhas.map((l) => [l.titulo, l.situacao.chave, l.acao.destino.tipo])).toEqual([
      ["Novo aprovado", "sem-agendamento", "agendar"],
      ["Novo reprovado", "reprovado", "cadastro"],
    ]);
  });

  it("edição só antes da data da turma", () => {
    const excel = AGENDAMENTOS.find((a) => a.id === "agd-001")!;
    const atendimento = AGENDAMENTOS.find((a) => a.id === "agd-002")!;
    expect(agendamentoAntesDaData(excel, AGORA)).toBe(false);
    expect(agendamentoAntesDaData(atendimento, AGORA)).toBe(true);
  });
});

describe("T9 · Lista de presença", () => {
  it("Aguardando responsável: todos começam marcados e o responsável envia a lista para assinatura", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-011", AGORA)!;
    expect(lista.titulo).toBe("Comunicação Assertiva · Turma 1");
    expect(lista.subtitulo).toBe("04/12 · 09h00 às 11h00 · Sala de Reuniões 1 · 3 participantes");
    expect(lista.status).toEqual({ rotulo: "Aguardando você", tom: "alerta" });
    expect(lista.acao).toBe("enviar-assinatura");
    expect(lista.podeAgir).toBe(true);
    expect(lista.soOnline).toBe(false);
    expect(lista.linhas.every((l) => l.marcado && l.resposta.rotulo === "—")).toBe(true);
    expect(lista.etapas.map((e) => e.estado)).toEqual(["atual", "futura", "futura", "futura"]);
    expect(lista.banner.texto).toContain("Enviar lista para assinatura");
  });

  it("Aguardando participantes: presentes assinando, faltas desmarcadas e prazo das assinaturas", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-001", AGORA)!;
    expect(lista.status.rotulo).toBe("Participantes assinando");
    expect(lista.acao).toBe("aguardar-prazo");
    expect(lista.liberaEm).toBe("As assinaturas vão até 04/12, 15h00.");
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toMatchObject({ "Ana Souza": "Aguardando assinatura", "Carla Mendes": "Assinou", "Elisa Prado": "Faltou" });
    expect(lista.linhas.find((l) => l.nome === "Elisa Prado")!.marcado).toBe(false);
    expect(lista.linhas.find((l) => l.nome === "Fábio Nunes")).toMatchObject({ instrutor: true, marcado: false, resposta: { rotulo: "Instrutor" } });
    expect(lista.subtitulo).toContain("5 participantes");
    expect(lista.etapas.map((e) => e.estado)).toEqual(["feita", "atual", "futura", "futura"]);
  });

  it("Aguardando conferência: mostra quem assinou e quem não, e o responsável conclui", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-009", AGORA)!;
    expect(lista.acao).toBe("concluir-conferencia");
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toEqual({ "Ana Souza": "Assinou", "Carla Mendes": "Não assinou", "Elisa Prado": "Faltou" });
    expect(lista.linhas.filter((l) => l.marcado).map((l) => l.nome)).toEqual(["Ana Souza", "Carla Mendes"]);
    expect(lista.etapas.map((e) => e.estado)).toEqual(["feita", "feita", "atual", "futura"]);
  });

  it("finalizada: só consulta, com quem assinou e quem faltou", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-006", AGORA)!;
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toMatchObject({ "Diego Rocha": "Faltou", "Carla Mendes": "Faltou", "Ana Souza": "Assinou" });
    expect(lista.status.rotulo).toBe("Finalizado");
    expect(lista.acao).toBe("nenhuma");
    expect(lista.etapas.every((e) => e.estado === "feita")).toBe(true);
  });

  it("só online: o texto da lista não pede assinatura, mesmo se o cadastro for presencial", () => {
    const dados = {
      ...DADOS,
      turmas: DADOS.turmas.map((t) => (t.id === "tur-011" ? { ...t, formato: "Presencial" as const, sala: "Online – Microsoft Teams" } : t)),
    };
    const lista = montarListaTurma(dados, RESPONSAVEL, HELENA, "tur-011", AGORA)!;
    expect(lista.soOnline).toBe(true);
    expect(lista.banner.texto).toContain("Turma só online vai direto para a Gestão de Pessoas.");
    expect(lista.banner.texto).not.toContain("Os presentes assinam");
  });

  it("só online: duas etapas, sem assinatura", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, PESSOAS.elisa.email, "tur-012", AGORA)!;
    expect(lista.soOnline).toBe(true);
    expect(lista.etapas.map((e) => [e.rotulo, e.estado])).toEqual([["Marcar quem participou", "feita"], ["Finalização pela GP", "atual"]]);
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toEqual({ "Carla Mendes": "Compareceu", "Diego Rocha": "Compareceu", "Fábio Nunes": "Faltou" });
  });

  it("vídeo aula tem três etapas, sem marcação, e a conferência libera no fim do prazo", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, DIEGO, "tur-005", AGORA)!;
    expect(lista.video).toBe(true);
    expect(lista.etapas).toHaveLength(3);
    expect(lista.acao).toBe("aguardar-prazo");
    expect(lista.subtitulo).toBe("Vídeo aula · Prazo até 12/12 · 4 participantes");
    expect(montarListaTurma(VIDEO_VENCIDO, RESPONSAVEL, DIEGO, "tur-005", AGORA)!.acao).toBe("enviar-gp");
  });

  it("sem item em Anexos - Treinamento não há ação e o responsável é orientado a avisar a GP", () => {
    const lista = montarListaTurma(semAnexo("tur-011"), RESPONSAVEL, HELENA, "tur-011", AGORA)!;
    expect(lista.acao).toBe("nenhuma");
    expect(lista.banner.texto).toContain("ainda não foi criada no SharePoint");
  });

  it("turma futura é só consulta", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, BRUNO, "tur-003", AGORA)!;
    expect(lista.status.rotulo).toBe("Aguardando a turma");
    expect(lista.acao).toBe("nenhuma");
  });

  it("quem não é responsável, instrutor, GP ou admin não vê a lista; instrutor e GP só consultam", () => {
    expect(montarListaTurma(DADOS, SEM_PAPEL, ANA, "tur-011", AGORA)).toBeNull();
    expect(montarListaTurma(DADOS, RESPONSAVEL, BRUNO, "tur-011", AGORA)).toBeNull();
    const instrutor = montarListaTurma(DADOS, INSTRUTOR, PESSOAS.juliana.email, "tur-011", AGORA)!;
    expect(instrutor.podeAgir).toBe(false);
    expect(instrutor.acao).toBe("nenhuma");
    expect(montarListaTurma(DADOS, GP, PESSOAS.gabriela.email, "tur-011", AGORA)).toMatchObject({ acao: "nenhuma" });
    expect(montarListaTurma(DADOS, RESPONSAVEL, HELENA, "inexistente", AGORA)).toBeNull();
  });
});

describe("pedido do responsável ao fluxo de presença", () => {
  const ids = (turmaId: string) => PRESENCAS.filter((p) => p.turmaId === turmaId).map((p) => p.id);

  it("Aguardando responsável vira enviar_assinatura: marcados participaram, os demais faltaram", () => {
    const r = pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, ` ${HELENA.toUpperCase()} `, "tur-011", ["pre-036", "pre-037"], AGORA);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.pedido).toEqual({ acao: "enviar_assinatura", anexoId: "anx-011", email: HELENA, participaram: ["pre-036", "pre-037"], faltaram: ["pre-038"] });
  });

  it("Aguardando conferência vira concluir_conferencia", () => {
    const r = pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, HELENA, "tur-009", ["pre-030"], AGORA);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.pedido).toMatchObject({ acao: "concluir_conferencia", anexoId: "anx-009", participaram: ["pre-030"], faltaram: ["pre-031", "pre-032"] });
  });

  it("ninguém marcado é aceito: todos faltaram e o fluxo manda direto para a GP", () => {
    const r = pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, HELENA, "tur-011", [], AGORA);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.pedido).toMatchObject({ participaram: [], faltaram: ids("tur-011") });
  });

  it("instrutor fica de fora de participaram e faltaram, mesmo se o id vier marcado", () => {
    const comInstrutor: DadosTreinamentos = {
      ...DADOS,
      presencas: [...PRESENCAS, {
        id: "pre-instrutor", agendamentoId: "agd-010", turmaId: "tur-011", codigoTurma: "T1",
        participanteEmail: PESSOAS.juliana.email, participanteNome: PESSOAS.juliana.nome, departamento: PESSOAS.juliana.departamento,
        marcadoPeloResponsavel: false, respostaParticipante: "Sem resposta", presenca: "Pendente", validadoPelaGp: false, avaliacaoRespondida: false, auditoria: [],
      }],
    };
    const r = pedidoDaListaDoResponsavel(comInstrutor, RESPONSAVEL, HELENA, "tur-011", ["pre-036", "pre-037", "pre-instrutor"], AGORA);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.pedido).toMatchObject({ participaram: ["pre-036", "pre-037"], faltaram: ["pre-038"] });
    expect(montarListaTurma(comInstrutor, RESPONSAVEL, HELENA, "tur-011", AGORA)?.linhas.find((l) => l.email === PESSOAS.juliana.email)).toMatchObject({ instrutor: true, marcado: false });
  });

  it("recusa: id de outra turma, quem não é responsável (nem a GP), turma futura, assinaturas abertas, vídeo aula e sem item em Anexos", () => {
    const erro = (r: ReturnType<typeof pedidoDaListaDoResponsavel>) => ("erro" in r ? r.erro : null);
    expect(erro(pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, HELENA, "tur-011", ["pre-001"], AGORA))).toContain("A lista mudou");
    expect(erro(pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, BRUNO, "tur-011", ids("tur-011"), AGORA))).toContain("Só o responsável");
    expect(erro(pedidoDaListaDoResponsavel(DADOS, GP, PESSOAS.gabriela.email, "tur-011", ids("tur-011"), AGORA))).toContain("Só o responsável");
    expect(erro(pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, BRUNO, "tur-003", ids("tur-003"), AGORA))).toContain("depois que a turma passar");
    expect(erro(pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, HELENA, "tur-001", ids("tur-001"), AGORA))).toContain("não aguarda você");
    expect(erro(pedidoDaListaDoResponsavel(DADOS, RESPONSAVEL, DIEGO, "tur-005", ids("tur-005"), AGORA))).toContain("Vídeo aula");
    expect(erro(pedidoDaListaDoResponsavel(semAnexo("tur-011"), RESPONSAVEL, HELENA, "tur-011", ids("tur-011"), AGORA))).toContain("ainda não foi criada");
  });
});

describe("vídeo aula: enviar à Gestão de Pessoas", () => {
  it("envia depois do prazo; quem não respondeu vira Faltou e a observação fica registrada", () => {
    const resultado = aplicarEnvioParaGp(VIDEO_VENCIDO, RESPONSAVEL, DIEGO, "tur-005", "  Bruno estava de férias.  ", AGORA);
    if ("erro" in resultado) throw new Error(resultado.erro);
    expect(resultado.turma).toMatchObject({ statusLista: "Aguardando GP", enviadoGpEmUtc: AGORA, observacaoResponsavel: "Bruno estava de férias." });
    expect(resultado.presencas.map((p) => p.presenca)).toEqual(["Faltou", "Faltou", "Faltou", "Faltou"]);
  });

  it("recusa turma presencial, antes do prazo, de quem não é responsável, repetido e observação longa", () => {
    const erro = (r: ReturnType<typeof aplicarEnvioParaGp>) => ("erro" in r ? r.erro : null);
    expect(erro(aplicarEnvioParaGp(DADOS, RESPONSAVEL, HELENA, "tur-009", "", AGORA))).toContain("Concluir conferência");
    expect(erro(aplicarEnvioParaGp(DADOS, RESPONSAVEL, DIEGO, "tur-005", "", AGORA))).toContain("quando o prazo do vídeo terminar");
    expect(erro(aplicarEnvioParaGp(VIDEO_VENCIDO, RESPONSAVEL, HELENA, "tur-005", "", AGORA))).toContain("Só o responsável");
    expect(erro(aplicarEnvioParaGp(comTurma("tur-005", { statusLista: "Aguardando GP" }), RESPONSAVEL, DIEGO, "tur-005", "", AGORA))).toContain("já foi enviada");
    expect(erro(aplicarEnvioParaGp(VIDEO_VENCIDO, RESPONSAVEL, DIEGO, "tur-005", "x".repeat(1001), AGORA))).toContain("1000");
  });
});
