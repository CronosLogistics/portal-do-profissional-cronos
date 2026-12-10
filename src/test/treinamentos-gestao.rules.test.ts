import { describe, expect, it } from "vitest";

import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, AVALIACOES, PESSOAS, PONTUACOES, PRESENCAS, TREINAMENTOS, TURMAS } from "@/lib/mocks/treinamentos-mock";
import { calcularPontosSemestre } from "@/lib/treinamentos.rules";
import { montarHistorico, type DadosTreinamentos } from "@/lib/treinamentos-colaborador.rules";
import { montarVisaoResponsavel } from "@/lib/treinamentos-responsavel.rules";
import {
  aprovarAgendamento,
  decidirCadastro,
  devolverAgendamento,
  finalizarTurma,
  lembrarResponsavel,
  montarPainelGestao,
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

  it("conta o que espera por ação em cada fila", () => {
    expect(painel.contagens).toEqual({ cadastros: 2, agendamentos: 1, listas: 1, atrasadas: 1 });
  });

  it("cadastros pendentes: o mais antigo primeiro, com o link do vídeo só em vídeo aula", () => {
    expect(painel.cadastros.map((c) => c.id)).toEqual(["trn-010", "trn-009"]);
    expect(painel.cadastros[0]).toMatchObject({ titulo: "Integração de Segurança 2027 (vídeo aula)" });
    expect(painel.cadastros[0]!.linkVideoValidacao).toMatch(/^https:\/\//);
    expect(painel.cadastros[1]!.linkVideoValidacao).toBeNull();
    expect(painel.cadastros[1]!.meta).toBe("Treinamento Interno (entre setores) · Presencial · 2h · enviado por Diego Rocha em 03/12");
  });

  it("agendamento pendente resume datas, local, participantes e responsável", () => {
    expect(painel.agendamentos).toEqual([
      { id: "agd-009", titulo: "Atendimento ao Cliente", meta: "16/12 · Sala de Reuniões 1 · 2 participantes · Bruno Lima" },
    ]);
  });

  it("lista com a GP aparece para finalizar, com contagem e observação; finalizadas recentes ficam depois", () => {
    expect(painel.listas[0]).toEqual({
      turmaId: "tur-012",
      titulo: "LGPD na Prática · Turma 1",
      responsavel: "Elisa Prado",
      enviadaEm: "03/12, 17h00",
      situacao: "para-finalizar",
      compareceram: 2,
      faltaram: 1,
      observacao: "Fábio saiu antes do fim da turma por um chamado urgente.",
      finalizacao: null,
    });
    const finalizadaRecente = painel.listas.find((l) => l.turmaId === "tur-006");
    expect(finalizadaRecente).toMatchObject({ situacao: "finalizada", finalizacao: "Finalizada em 01/12 por Gabriela Torres" });
    expect(painel.listas.some((l) => l.turmaId === "tur-007")).toBe(false);
  });

  it("atrasada: prazo dos participantes venceu há mais de 3 dias úteis e a lista não foi enviada", () => {
    expect(painel.atrasadas).toHaveLength(1);
    expect(painel.atrasadas[0]).toMatchObject({ turmaId: "tur-009", responsavel: "Helena Costa", podeFinalizarDireto: true, motivoBloqueio: null, ultimoLembrete: null });
    expect(painel.atrasadas[0]!.texto).toContain("O prazo dos participantes venceu em 26/11");
  });

  it("turma que terminou há pouco e ainda aguarda o responsável não é atrasada", () => {
    expect(painel.atrasadas.some((a) => a.turmaId === "tur-011")).toBe(false);
  });
});

describe("aprovar ou reprovar cadastro", () => {
  it("só a GP decide", () => {
    for (const perfil of [SEM_PAPEL, ADMIN, RESPONSAVEL]) {
      expect(decidirCadastro(DADOS, perfil, "trn-009", { tipo: "aprovar" })).toEqual({ erro: "Só a Gestão de Pessoas aprova cadastros." });
    }
  });

  it("aprovar muda o status para Aprovado", () => {
    const r = decidirCadastro(DADOS, GP, "trn-009", { tipo: "aprovar" });
    expect(r).toMatchObject({ treinamento: { id: "trn-009", status: "Aprovado" } });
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
    expect(r.agendamento).toMatchObject({ statusAprovacao: "Aprovado", situacao: "Agendado" });
    expect(r.geradas!.turmas).toHaveLength(1);
    expect(r.geradas!.turmas[0]).toMatchObject({ agendamentoId: "agd-009", codigoTurma: "T1", statusLista: "Aguardando turma" });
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
    expect(aprovarAgendamento(DADOS, RESPONSAVEL, DIRETORIO, "agd-009", AGORA, novoId)).toEqual({ erro: "Só a Gestão de Pessoas aprova agendamentos." });
    expect(aprovarAgendamento(DADOS, GP, DIRETORIO, "agd-001", AGORA, novoId)).toEqual({ erro: "Este agendamento não está aguardando aprovação." });
    const pendente = { ...DADOS, treinamentos: TREINAMENTOS.map((t) => (t.id === "trn-002" ? { ...t, status: "Pendente" as const } : t)) };
    expect(aprovarAgendamento(pendente, GP, DIRETORIO, "agd-009", AGORA, novoId)).toEqual({ erro: "Aprove o cadastro do treinamento antes de aprovar as turmas." });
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

function aplicar(dados: DadosTreinamentos, r: Exclude<ReturnType<typeof finalizarTurma>, { erro: string }>): DadosTreinamentos {
  return {
    ...dados,
    turmas: dados.turmas.map((t) => (t.id === r.turma.id ? r.turma : t)),
    presencas: dados.presencas.map((p) => r.presencas.find((nova) => nova.id === p.id) ?? p),
    agendamentos: dados.agendamentos.map((a) => (r.agendamento && a.id === r.agendamento.id ? r.agendamento : a)),
  };
}

describe("finalizar treinamento", () => {
  it("só a GP finaliza", () => {
    for (const perfil of [SEM_PAPEL, ADMIN, RESPONSAVEL]) {
      expect(finalizarTurma(DADOS, perfil, DIRETORIO, AUTOR, "tur-012", AGORA, false)).toEqual({ erro: "Só a Gestão de Pessoas finaliza treinamentos." });
    }
  });

  it("valida presenças, lança pontos só para quem compareceu e registra quem finalizou", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-012", AGORA, false);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.turma).toMatchObject({ statusLista: "Finalizada", finalizadoPorEmail: PESSOAS.gabriela.email, finalizadoEmUtc: AGORA });
    expect(r.turma.auditoria.at(-1)).toMatchObject({ acao: "Finalizou o treinamento", autorNome: "Gabriela Torres" });
    expect(r.presencas.every((p) => p.validadoPelaGp)).toBe(true);
    expect(r.presencas.map((p) => [p.participanteNome, p.presenca])).toEqual([["Carla Mendes", "Compareceu"], ["Diego Rocha", "Compareceu"], ["Fábio Nunes", "Faltou"]]);
    expect(r.pontos).toEqual([
      { email: PESSOAS.carla.email, ano: 2026, semestre: 2, pontos: 60 },
      { email: PESSOAS.diego.email, ano: 2026, semestre: 2, pontos: 60 },
    ]);
  });

  it("o agendamento só fecha com a última turma finalizada", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-012", AGORA, false);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.agendamento).toMatchObject({ id: "agd-011", situacao: "Finalizado" });

    // Procedimento de Expedição tem duas turmas e a T1 já foi finalizada: finalizar a T2 fecha o agendamento.
    const direto = finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-009", AGORA, true);
    if ("erro" in direto) throw new Error(direto.erro);
    expect(direto.agendamento).toMatchObject({ id: "agd-007", situacao: "Finalizado" });
  });

  it("depois de finalizada, a pessoa recebe a avaliação e a lista sai das pendências da GP", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-012", AGORA, false);
    if ("erro" in r) throw new Error(r.erro);
    const depois = aplicar(DADOS, r);
    const historicoCarla = montarHistorico(depois, PESSOAS.carla.email, AGORA).linhas.find((linha) => linha.turmaId === "tur-012");
    expect(historicoCarla).toMatchObject({ pontos: 60 });
    expect(montarPainelGestao(depois, DIRETORIO, AGORA).contagens.listas).toBe(0);
    expect(finalizarTurma(depois, GP, DIRETORIO, AUTOR, "tur-012", AGORA, false)).toEqual({ erro: "Este treinamento já foi finalizado." });
  });

  it("pontos conferem com a regra semestral das presenças validadas", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-012", AGORA, false);
    if ("erro" in r) throw new Error(r.erro);
    const depois = aplicar(DADOS, r);
    const registros = depois.presencas
      .filter((p) => p.participanteEmail === PESSOAS.carla.email)
      .map((p) => {
        const turma = depois.turmas.find((t) => t.id === p.turmaId)!;
        const agendamento = depois.agendamentos.find((a) => a.id === turma.agendamentoId)!;
        const treinamento = depois.treinamentos.find((t) => t.id === agendamento.treinamentoId)!;
        return { presenca: p.presenca, validadoPelaGp: p.validadoPelaGp, classificacao: treinamento.classificacao, inicioUtc: turma.inicioUtc };
      });
    expect(calcularPontosSemestre(registros, { ano: 2026, semestre: 2 })).toBe(180);
  });

  it("lista que o responsável não enviou só é finalizada direto se estiver atrasada e confirmada", () => {
    expect(finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-009", AGORA, false)).toEqual({ erro: "A lista ainda não foi enviada pelo responsável." });
    expect(finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-001", AGORA, true)).toEqual({ erro: "A lista ainda está dentro do prazo do responsável." });
  });

  it("finalizar direto converte quem ainda estava sem resposta em Faltou", () => {
    const r = finalizarTurma(DADOS, GP, DIRETORIO, AUTOR, "tur-009", AGORA, true);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.turma.auditoria.at(-1)?.acao).toBe("Finalizou direto, sem o envio do responsável");
    expect(r.presencas.map((p) => [p.participanteNome, p.presenca, p.validadoPelaGp])).toEqual([
      ["Ana Souza", "Compareceu", true],
      ["Carla Mendes", "Faltou", true],
      ["Elisa Prado", "Faltou", true],
    ]);
  });

  it("não finaliza direto se o responsável nem marcou a lista (e a turma está atrasada)", () => {
    const atrasada: TurmaPresenca = { ...TURMAS.find((t) => t.id === "tur-011")!, id: "tur-atrasada", fimUtc: "2026-11-20T14:00:00.000Z", prazoConfirmacaoUtc: "2026-11-21T14:00:00.000Z" };
    const dados = {
      ...DADOS,
      turmas: [...TURMAS, atrasada],
      presencas: [...PRESENCAS, ...PRESENCAS.filter((p) => p.turmaId === "tur-011").map((p): PresencaHistorico => ({ ...p, id: `${p.id}-x`, turmaId: "tur-atrasada" }))],
    };
    const painel = montarPainelGestao(dados, DIRETORIO, AGORA);
    expect(painel.atrasadas.find((a) => a.turmaId === "tur-atrasada")).toMatchObject({ podeFinalizarDireto: false });
    expect(finalizarTurma(dados, GP, DIRETORIO, AUTOR, "tur-atrasada", AGORA, true)).toEqual({ erro: "O responsável ainda não marcou a lista: lembre-o antes de finalizar." });
  });
});

describe("lembrar o responsável", () => {
  it("cria o aviso do responsável com link para a lista e registra na auditoria", () => {
    const r = lembrarResponsavel(DADOS, GP, DIRETORIO, AUTOR, "tur-009", AGORA, novoId);
    if ("erro" in r) throw new Error(r.erro);
    expect(r.aviso).toMatchObject({
      id: "av-novo",
      destinatarioEmail: PESSOAS.helena.email,
      tipo: "RESPONSAVEL",
      linkPortal: "/treinamentos/gerenciar/lista/tur-009",
      lido: false,
    });
    expect(r.aviso.titulo).toContain("Envie a lista: Procedimento de Expedição · Turma 2");
    expect(r.turma.auditoria.at(-1)).toMatchObject({ acao: "Lembrou o responsável de enviar a lista", autorNome: "Gabriela Torres" });
  });

  it("limita a um lembrete por turma a cada 24 horas e mostra o último na fila", () => {
    const primeiro = lembrarResponsavel(DADOS, GP, DIRETORIO, AUTOR, "tur-009", AGORA, novoId);
    if ("erro" in primeiro) throw new Error(primeiro.erro);
    const dados = { ...DADOS, turmas: TURMAS.map((t) => (t.id === "tur-009" ? primeiro.turma : t)) };
    expect(lembrarResponsavel(dados, GP, DIRETORIO, AUTOR, "tur-009", "2026-12-05T12:00:00.000Z", novoId)).toHaveProperty("erro");
    expect(lembrarResponsavel(dados, GP, DIRETORIO, AUTOR, "tur-009", "2026-12-05T17:09:00.000Z", novoId)).toHaveProperty("aviso");
    expect(montarPainelGestao(dados, DIRETORIO, AGORA).atrasadas[0]!.ultimoLembrete).toBe("Lembrado em 04/12, 14h08");
  });

  it("administradores também lembram responsáveis e registram a autoria", () => {
    const autor = { email: "admin@cronoslogistics.com.br", nome: "Administrador" };
    const resultado = lembrarResponsavel(DADOS, ADMIN, DIRETORIO, autor, "tur-009", AGORA, novoId);
    if ("erro" in resultado) throw new Error(resultado.erro);
    expect(resultado.aviso.destinatarioEmail).toBe(PESSOAS.helena.email);
    expect(resultado.turma.auditoria.at(-1)).toMatchObject({ autorEmail: autor.email, autorNome: autor.nome });
    const dados = { ...DADOS, turmas: TURMAS.map((t) => t.id === resultado.turma.id ? resultado.turma : t) };
    expect(lembrarResponsavel(dados, ADMIN, DIRETORIO, autor, "tur-009", AGORA, novoId)).toHaveProperty("erro");
    expect(lembrarResponsavel(DADOS, ADMIN, DIRETORIO, autor, "tur-001", AGORA, novoId)).toEqual({ erro: "Esta lista não está atrasada." });
  });

  it("bloqueia quem não é administrador nem GP e listas sem atraso", () => {
    for (const perfil of [SEM_PAPEL, RESPONSAVEL, { ...SEM_PAPEL, lider: true }]) {
      expect(lembrarResponsavel(DADOS, perfil, DIRETORIO, AUTOR, "tur-009", AGORA, novoId)).toEqual({ erro: "Só administradores e Gestão de Pessoas lembram responsáveis." });
    }
    expect(lembrarResponsavel(DADOS, GP, DIRETORIO, AUTOR, "tur-001", AGORA, novoId)).toEqual({ erro: "Esta lista não está atrasada." });
  });
});
