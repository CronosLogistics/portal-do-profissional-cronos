import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import { montarHistorico, montarVisaoMeusTreinamentos, type DadosTreinamentos } from "@/lib/treinamentos-colaborador.rules";
import {
  agendamentoAntesDaData,
  aplicarConfirmacaoParticipantes,
  aplicarEnvioParaGp,
  montarListaTurma,
  montarVisaoResponsavel,
  presencaEfetiva,
  statusListaEfetivo,
} from "@/lib/treinamentos-responsavel.rules";
import type { PerfilTreinamento } from "@/lib/treinamentos-types";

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
const CARLA = PESSOAS.carla.email;

const aplicar = (dados: DadosTreinamentos, resultado: { turma: DadosTreinamentos["turmas"][number]; presencas: DadosTreinamentos["presencas"] }): DadosTreinamentos => ({
  ...dados,
  turmas: dados.turmas.map((t) => (t.id === resultado.turma.id ? resultado.turma : t)),
  presencas: dados.presencas.map((p) => resultado.presencas.find((nova) => nova.id === p.id) ?? p),
});

describe("status efetivo da lista (o tempo move a lista)", () => {
  it("turma presencial que terminou passa a aguardar o responsável", () => {
    expect(statusListaEfetivo({ statusLista: "Aguardando turma", formato: "Presencial", fimUtc: "2026-12-04T14:00:00.000Z", prazoConfirmacaoUtc: "2026-12-07T14:00:00.000Z" }, AGORA)).toBe("Aguardando responsável");
    expect(statusListaEfetivo({ statusLista: "Aguardando turma", formato: "Presencial", fimUtc: "2026-12-10T14:00:00.000Z", prazoConfirmacaoUtc: "2026-12-11T14:00:00.000Z" }, AGORA)).toBe("Aguardando turma");
  });

  it("prazo vencido leva a lista confirmada a aguardar o envio; vídeo aula nunca aguarda marcação", () => {
    expect(statusListaEfetivo({ statusLista: "Aguardando participantes", formato: "Presencial", fimUtc: "2026-11-25T18:30:00.000Z", prazoConfirmacaoUtc: "2026-11-26T18:30:00.000Z" }, AGORA)).toBe("Aguardando envio");
    expect(statusListaEfetivo({ statusLista: "Aguardando turma", formato: "Vídeo aula", fimUtc: "2026-11-01T12:00:00.000Z", prazoConfirmacaoUtc: "2026-12-30T12:00:00.000Z" }, AGORA)).toBe("Aguardando turma");
  });

  it("presença efetiva: sem resposta depois do prazo é Faltou; antes do prazo segue Pendente", () => {
    const aberta = { statusLista: "Aguardando participantes", formato: "Presencial", prazoConfirmacaoUtc: "2026-12-05T18:00:00.000Z" } as const;
    const marcado = { presenca: "Pendente", marcadoPeloResponsavel: true, respostaParticipante: "Sem resposta" } as const;
    expect(presencaEfetiva(aberta, marcado, AGORA)).toBe("Pendente");
    expect(presencaEfetiva({ ...aberta, prazoConfirmacaoUtc: "2026-12-04T10:00:00.000Z" }, marcado, AGORA)).toBe("Faltou");
    expect(presencaEfetiva(aberta, { ...marcado, marcadoPeloResponsavel: false }, AGORA)).toBe("Faltou");
  });
});

describe("T6 · Meus treinamentos como responsável", () => {
  it("Helena: uma linha por agendamento, na ordem de urgência", () => {
    const visao = montarVisaoResponsavel(DADOS, HELENA, AGORA);
    expect(visao.linhas.map((l) => [l.titulo, l.situacao.chave, l.acao.rotulo])).toEqual([
      ["Comunicação Assertiva", "voce", "Marcar participantes"],
      ["Procedimento de Expedição", "envio", "Enviar à GP"],
      ["Excel Avançado", "part", "Acompanhar"],
      ["Liderança Situacional", "finalizado", "Ver lista"],
    ]);
  });

  it("mostra turmas e datas como no protótipo", () => {
    const linhas = montarVisaoResponsavel(DADOS, HELENA, AGORA).linhas;
    expect(linhas.find((l) => l.titulo === "Excel Avançado")).toMatchObject({ turmas: "2 turmas", proximaData: "T1: 03/12 · T2: 17/12" });
    expect(linhas.find((l) => l.titulo === "Liderança Situacional")).toMatchObject({ turmas: "1 turma", proximaData: "25/11" });
  });

  it("avisa que há turma aguardando o responsável, com o link da lista", () => {
    const aviso = montarVisaoResponsavel(DADOS, HELENA, AGORA).aguardandoVoce;
    expect(aviso).toEqual({
      titulo: "1 turma aguarda você.",
      texto: "Comunicação Assertiva · Turma 1 terminou hoje às 11h00: marque quem participou.",
      turmaId: "tur-011",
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

describe("T9 · Lista de participantes", () => {
  it("etapa 1: tudo marcado por padrão, sem resposta, e o responsável pode confirmar", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-011", AGORA)!;
    expect(lista.titulo).toBe("Comunicação Assertiva · Turma 1");
    expect(lista.subtitulo).toBe("04/12 · 09h00 às 11h00 · Sala de Reuniões 1 · 3 participantes");
    expect(lista.status).toEqual({ rotulo: "Aguardando você", tom: "alerta" });
    expect(lista.acao).toBe("confirmar");
    expect(lista.podeAgir).toBe(true);
    expect(lista.linhas.every((l) => l.marcado && l.resposta.rotulo === "—")).toBe(true);
    expect(lista.etapas.map((e) => e.estado)).toEqual(["atual", "futura", "futura", "futura"]);
    expect(lista.banner.texto).toContain("A turma terminou hoje às 11h00.");
  });

  it("etapa 2: respostas dos marcados e prazo para o envio", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-001", AGORA)!;
    expect(lista.status.rotulo).toBe("Participantes confirmando");
    expect(lista.acao).toBe("aguardar-prazo");
    expect(lista.liberaEm).toBe("O envio libera em 04/12, 15h00.");
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toMatchObject({ "Ana Souza": "Aguardando", "Carla Mendes": "Sim", "Elisa Prado": "Não" });
    expect(lista.etapas.map((e) => e.estado)).toEqual(["feita", "atual", "futura", "futura"]);
  });

  it("etapa 3: prazo vencido libera o envio e mostra o resultado final de cada pessoa", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-009", AGORA)!;
    expect(lista.acao).toBe("enviar");
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toMatchObject({ "Ana Souza": "Compareceu", "Carla Mendes": "Faltou (sem resposta)" });
  });

  it("finalizada: desmarcado e respondeu não aparecem como Faltou, sem ação", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, HELENA, "tur-006", AGORA)!;
    const respostas = Object.fromEntries(lista.linhas.map((l) => [l.nome, l.resposta.rotulo]));
    expect(respostas).toMatchObject({ "Diego Rocha": "Faltou (desmarcado)", "Carla Mendes": "Faltou (respondeu não)", "Ana Souza": "Compareceu" });
    expect(lista.status.rotulo).toBe("Finalizado");
    expect(lista.acao).toBe("nenhuma");
    expect(lista.etapas.every((e) => e.estado === "feita")).toBe(true);
  });

  it("vídeo aula tem três etapas e não tem marcação", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, DIEGO, "tur-005", AGORA)!;
    expect(lista.video).toBe(true);
    expect(lista.etapas).toHaveLength(3);
    expect(lista.acao).toBe("aguardar-prazo");
    expect(lista.subtitulo).toBe("Vídeo aula · Prazo até 12/12 · 4 participantes");
  });

  it("turma futura é só consulta", () => {
    const lista = montarListaTurma(DADOS, RESPONSAVEL, BRUNO, "tur-003", AGORA)!;
    expect(lista.status.rotulo).toBe("Aguardando a turma");
    expect(lista.acao).toBe("nenhuma");
  });

  it("quem não é responsável, instrutor, GP ou admin não vê a lista; instrutor só consulta; GP vê todas", () => {
    expect(montarListaTurma(DADOS, SEM_PAPEL, ANA, "tur-011", AGORA)).toBeNull();
    expect(montarListaTurma(DADOS, RESPONSAVEL, BRUNO, "tur-011", AGORA)).toBeNull();
    const instrutor = montarListaTurma(DADOS, INSTRUTOR, PESSOAS.juliana.email, "tur-011", AGORA)!;
    expect(instrutor.podeAgir).toBe(false);
    expect(instrutor.acao).toBe("nenhuma");
    expect(montarListaTurma(DADOS, GP, PESSOAS.gabriela.email, "tur-011", AGORA)).not.toBeNull();
    expect(montarListaTurma(DADOS, RESPONSAVEL, HELENA, "inexistente", AGORA)).toBeNull();
  });
});

describe("Confirmar participantes", () => {
  const ids = (turmaId: string) => PRESENCAS.filter((p) => p.turmaId === turmaId).map((p) => p.id);

  it("marcados passam a responder; desmarcado vira Faltou com auditoria; a lista passa a aguardar os participantes", () => {
    const resultado = aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, HELENA, "tur-011", ["pre-036", "pre-037"], AGORA);
    if ("erro" in resultado) throw new Error(resultado.erro);
    expect(resultado.turma).toMatchObject({ statusLista: "Aguardando participantes", marcadoEmUtc: AGORA });
    const porId = Object.fromEntries(resultado.presencas.map((p) => [p.id, p]));
    expect(porId["pre-036"]).toMatchObject({ marcadoPeloResponsavel: true, presenca: "Pendente", respostaParticipante: "Sem resposta" });
    expect(porId["pre-038"]).toMatchObject({ marcadoPeloResponsavel: false, presenca: "Faltou" });
    expect(porId["pre-038"]!.auditoria.at(-1)).toMatchObject({ acao: "Desmarcado da lista", autorNome: "Helena Costa" });
  });

  it("integra com o colaborador: só o marcado recebe a pendência de confirmação", () => {
    const resultado = aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, HELENA, "tur-011", ["pre-036"], AGORA);
    if ("erro" in resultado) throw new Error(resultado.erro);
    const depois = aplicar(DADOS, resultado);
    const carla = montarVisaoMeusTreinamentos(depois, CARLA, AGORA);
    expect(carla.pendencias.some((p) => p.turmaId === "tur-011")).toBe(true);
    const diego = montarVisaoMeusTreinamentos(depois, DIEGO, AGORA);
    expect(diego.pendencias.some((p) => p.turmaId === "tur-011")).toBe(false);
    expect(montarHistorico(depois, DIEGO, AGORA).linhas.find((l) => l.titulo === "Comunicação Assertiva" && l.data === "04/12/2026")?.situacao).toBe("aguardando-finalizacao");
    expect(montarListaTurma(depois, RESPONSAVEL, HELENA, "tur-011", AGORA)!.status.rotulo).toBe("Participantes confirmando");
  });

  it("antes de o responsável marcar, o participante vê 'aguardando o responsável' e nenhuma pendência", () => {
    expect(montarVisaoMeusTreinamentos(DADOS, CARLA, AGORA).pendencias.some((p) => p.turmaId === "tur-011")).toBe(false);
    expect(montarHistorico(DADOS, CARLA, AGORA).linhas.find((l) => l.data === "04/12/2026" && l.titulo === "Comunicação Assertiva")?.situacao).toBe("aguardando-responsavel");
  });

  it("recusa: ninguém marcado, id de outra turma, quem não é responsável, turma futura, lista já confirmada e vídeo aula", () => {
    const erro = (r: ReturnType<typeof aplicarConfirmacaoParticipantes>) => ("erro" in r ? r.erro : null);
    expect(erro(aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, HELENA, "tur-011", [], AGORA))).toContain("Marque ao menos uma pessoa");
    expect(erro(aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, HELENA, "tur-011", ["pre-001"], AGORA))).toContain("A lista mudou");
    expect(erro(aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, BRUNO, "tur-011", ids("tur-011"), AGORA))).toContain("responsável");
    expect(erro(aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, BRUNO, "tur-003", ids("tur-003"), AGORA))).toContain("depois que a turma terminar");
    expect(erro(aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, HELENA, "tur-001", ids("tur-001"), AGORA))).toContain("já foi confirmada");
    expect(erro(aplicarConfirmacaoParticipantes(DADOS, RESPONSAVEL, DIEGO, "tur-005", ids("tur-005"), AGORA))).toContain("Vídeo aula");
  });

  it("a GP marca no lugar do responsável", () => {
    const resultado = aplicarConfirmacaoParticipantes(DADOS, GP, PESSOAS.gabriela.email, "tur-011", ids("tur-011"), AGORA);
    expect("erro" in resultado).toBe(false);
  });
});

describe("Enviar à Gestão de Pessoas", () => {
  it("envia depois do prazo; observação fica registrada e a lista fica com a GP", () => {
    const resultado = aplicarEnvioParaGp(DADOS, RESPONSAVEL, HELENA, "tur-009", "  Elisa chegou atrasada.  ", AGORA);
    if ("erro" in resultado) throw new Error(resultado.erro);
    expect(resultado.turma).toMatchObject({ statusLista: "Com a GP", enviadoGpEmUtc: AGORA, observacaoResponsavel: "Elisa chegou atrasada." });
    expect(resultado.presencas.map((p) => p.presenca).sort()).toEqual(["Compareceu", "Faltou", "Faltou"]);
    const depois = aplicar(DADOS, resultado);
    expect(montarListaTurma(depois, RESPONSAVEL, HELENA, "tur-009", AGORA)).toMatchObject({ acao: "nenhuma", observacao: "Elisa chegou atrasada." });
    expect(montarVisaoResponsavel(depois, HELENA, AGORA).linhas.find((l) => l.titulo === "Procedimento de Expedição")?.situacao.chave).toBe("com-gp");
  });

  it("quem ainda estava Pendente vira Faltou no envio", () => {
    const dados: DadosTreinamentos = {
      ...DADOS,
      turmas: DADOS.turmas.map((t) => (t.id === "tur-009" ? { ...t, statusLista: "Aguardando participantes" } : t)),
      presencas: DADOS.presencas.map((p) => (p.id === "pre-031" ? { ...p, presenca: "Pendente", respostaParticipante: "Sem resposta", marcadoPeloResponsavel: true } : p)),
    };
    const resultado = aplicarEnvioParaGp(dados, RESPONSAVEL, HELENA, "tur-009", "", AGORA);
    if ("erro" in resultado) throw new Error(resultado.erro);
    expect(resultado.presencas.find((p) => p.id === "pre-031")?.presenca).toBe("Faltou");
    expect(resultado.turma.observacaoResponsavel).toBeUndefined();
  });

  it("recusa antes do prazo, de quem não é responsável, repetido e observação longa", () => {
    const erro = (r: ReturnType<typeof aplicarEnvioParaGp>) => ("erro" in r ? r.erro : null);
    expect(erro(aplicarEnvioParaGp(DADOS, RESPONSAVEL, HELENA, "tur-001", "", AGORA))).toContain("libera quando o prazo");
    expect(erro(aplicarEnvioParaGp(DADOS, RESPONSAVEL, BRUNO, "tur-009", "", AGORA))).toContain("responsável");
    expect(erro(aplicarEnvioParaGp(DADOS, GP, PESSOAS.gabriela.email, "tur-009", "", AGORA))).toContain("responsável");
    expect(erro(aplicarEnvioParaGp(DADOS, RESPONSAVEL, HELENA, "tur-006", "", AGORA))).toContain("já foi enviada");
    expect(erro(aplicarEnvioParaGp(DADOS, RESPONSAVEL, HELENA, "tur-009", "x".repeat(1001), AGORA))).toContain("1000");
  });
});
