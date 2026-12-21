import { describe, expect, it } from "vitest";
import {
  agendamentoDeveFinalizar,
  alertaResponsavelDevido,
  calcularIndicadores,
  calcularPontosSemestre,
  calcularPrazoConfirmacaoUtc,
  calcularPrazoEfetivoTurmaUtc,
  calcularPrazoVideoAulaUtc,
  dataBrasilia,
  ehInstrutorDaTurma,
  elegivelParaAvaliacao,
  emailsInstrutoresDoCadastro,
  escopoRelatorios,
  listaAtrasada,
  lembreteVideoAulaUtc,
  menusTreinamento,
  podeAcessarPortal,
  podeAgirNaLista,
  podeAprovarCadastroEAgendamento,
  podeCadastrarEAgendar,
  podeEditarOuCancelarAgendamento,
  podeEnviarListaGp,
  podeFinalizarTreinamento,
  podeIncluirParticipante,
  podeReabrirPrazo,
  podeVerListaTurma,
  podeVerRespostasAvaliacao,
  pontosDaPresenca,
  pontosPorClassificacao,
  recalcularTurmaAposRemarcacao,
  removerCamposControleFluxo,
  resolverPresencaFinal,
  resumoCatalogo,
  rotuloPresencaParticipante,
  rotuloStatusLista,
  semestreDe,
  validarAgendamento,
  validarAvaliacao,
  textoEmailsInstrutor,
  validarCadastroTreinamento,
  verificarJanelaConfirmacao,
} from "@/lib/treinamentos.rules";
import { AGENDAMENTOS, AGORA_REFERENCIA_UTC, TURMAS } from "@/lib/mocks/treinamentos-mock";
import type { AvaliacaoGeral, Concordancia, PerfilTreinamento, PropostaTurma } from "@/lib/treinamentos-types";

const PARTICIPANTE: PerfilTreinamento = { lider: false, gestaoPessoas: false, admin: false, responsavelEmAlgum: false, instrutorEmAlgum: false };
const LIDER: PerfilTreinamento = { ...PARTICIPANTE, lider: true };
const RESPONSAVEL: PerfilTreinamento = { ...PARTICIPANTE, lider: true, responsavelEmAlgum: true };
const GP: PerfilTreinamento = { ...PARTICIPANTE, gestaoPessoas: true };
const ADMIN: PerfilTreinamento = { ...PARTICIPANTE, admin: true };

describe("Prazo de confirmação em horas úteis", () => {
  it("prototipo: turma de quinta 15h termina e o prazo vence sexta 15h (horário de Brasília)", () => {
    // Excel Avançado T1: 03/12/2026 às 15h BRT = 18h UTC.
    expect(calcularPrazoConfirmacaoUtc("2026-12-03T18:00:00.000Z", "Itajaí")).toBe("2026-12-04T18:00:00.000Z");
  });

  it("quarta 16h → quinta 16h quando não há feriado", () => {
    expect(calcularPrazoConfirmacaoUtc("2026-12-02T19:00:00.000Z", "São Paulo")).toBe("2026-12-03T19:00:00.000Z");
  });

  it("sexta 16h → segunda 16h (fim de semana fora da conta)", () => {
    expect(calcularPrazoConfirmacaoUtc("2026-12-04T19:00:00.000Z", "São Paulo")).toBe("2026-12-07T19:00:00.000Z");
  });

  it("quinta 16h com sexta feriado (Natal) → segunda 16h, como no PDF", () => {
    // 24/12/2026 é quinta; 25/12 (sexta) é feriado nacional; 26 e 27 são fim de semana.
    expect(calcularPrazoConfirmacaoUtc("2026-12-24T19:00:00.000Z", "Itajaí")).toBe("2026-12-28T19:00:00.000Z");
  });

  it("turma que termina no sábado só começa a contar na segunda: segunda inteira = 24 h → terça 00h", () => {
    // Sábado 05/12 às 16h BRT: sábado e domingo não contam; segunda 00h até 24h = 24 h úteis.
    expect(calcularPrazoConfirmacaoUtc("2026-12-05T19:00:00.000Z", "São Paulo")).toBe("2026-12-08T03:00:00.000Z");
  });

  it("feriado municipal só vale para a unidade do participante", () => {
    // 26/05/2026 (terça) é aniversário de Caxias do Sul (Caravaggio); em Itajaí não é feriado.
    // Turma segunda 25/05 às 16h BRT.
    expect(calcularPrazoConfirmacaoUtc("2026-05-25T19:00:00.000Z", "Itajaí")).toBe("2026-05-26T19:00:00.000Z");
    expect(calcularPrazoConfirmacaoUtc("2026-05-25T19:00:00.000Z", "Caxias do Sul")).toBe("2026-05-27T19:00:00.000Z");
  });

  it("turma da unidade com maior prazo define o prazo efetivo da lista", () => {
    expect(calcularPrazoEfetivoTurmaUtc("2026-05-25T19:00:00.000Z", ["Itajaí", "Caxias do Sul"])).toBe("2026-05-27T19:00:00.000Z");
  });

  it("sem participantes com unidade, usa somente o calendário nacional", () => {
    expect(calcularPrazoEfetivoTurmaUtc("2026-12-03T18:00:00.000Z", [])).toBe("2026-12-04T18:00:00.000Z");
  });

  it("classifica a data civil em Brasília, não em UTC", () => {
    // 04/12/2026 às 02h UTC ainda é 03/12 em Brasília.
    expect(dataBrasilia("2026-12-04T02:00:00.000Z")).toBe("2026-12-03");
  });
});

describe("Vídeo aula: prazo e lembrete", () => {
  it("usa 7 dias corridos após a aprovação quando não há prazo informado", () => {
    expect(calcularPrazoVideoAulaUtc("2026-11-28T12:00:00.000Z")).toBe("2026-12-05T12:00:00.000Z");
  });

  it("prefere o prazo informado no agendamento", () => {
    expect(calcularPrazoVideoAulaUtc("2026-11-28T12:00:00.000Z", "2026-12-13T02:59:00.000Z")).toBe("2026-12-13T02:59:00.000Z");
  });

  it("lembrete é enviado dois dias antes do prazo", () => {
    expect(lembreteVideoAulaUtc("2026-12-13T02:59:00.000Z")).toBe("2026-12-11T02:59:00.000Z");
  });
});

describe("Janela de confirmação e alertas", () => {
  it("faltando até 4 h para o prazo, a janela entra em alerta", () => {
    expect(verificarJanelaConfirmacao("2026-12-04T18:00:00.000Z", AGORA_REFERENCIA_UTC)).toBe("alerta");
    expect(verificarJanelaConfirmacao("2026-12-18T18:00:00.000Z", AGORA_REFERENCIA_UTC)).toBe("aberta");
    expect(verificarJanelaConfirmacao("2026-12-04T17:00:00.000Z", AGORA_REFERENCIA_UTC)).toBe("encerrada");
  });

  it("alerta ao responsável 1 h após o fim e depois a cada 2 h, até confirmar", () => {
    const fim = "2026-12-03T18:00:00.000Z";
    expect(alertaResponsavelDevido({ fimUtc: fim, agoraUtc: "2026-12-03T18:59:00.000Z", listaConfirmada: false })).toBe(false);
    expect(alertaResponsavelDevido({ fimUtc: fim, agoraUtc: "2026-12-03T19:00:00.000Z", listaConfirmada: false })).toBe(true);
    expect(alertaResponsavelDevido({ fimUtc: fim, agoraUtc: "2026-12-03T20:59:00.000Z", listaConfirmada: false, ultimoAlertaUtc: "2026-12-03T19:00:00.000Z" })).toBe(false);
    expect(alertaResponsavelDevido({ fimUtc: fim, agoraUtc: "2026-12-03T21:00:00.000Z", listaConfirmada: false, ultimoAlertaUtc: "2026-12-03T19:00:00.000Z" })).toBe(true);
    expect(alertaResponsavelDevido({ fimUtc: fim, agoraUtc: "2026-12-03T21:00:00.000Z", listaConfirmada: true })).toBe(false);
  });

  it("lista vira atrasada 3 dias úteis após o prazo sem envio à GP", () => {
    // Prazo quinta 26/11 às 18h30 UTC; três dias úteis depois = terça 01/12 18h30 UTC.
    const prazo = "2026-11-26T18:30:00.000Z";
    expect(listaAtrasada({ prazoUtc: prazo, agoraUtc: "2026-11-30T18:00:00.000Z", enviadaGp: false, escritorio: null })).toBe(false);
    expect(listaAtrasada({ prazoUtc: prazo, agoraUtc: "2026-12-01T18:30:00.000Z", enviadaGp: false, escritorio: null })).toBe(true);
    expect(listaAtrasada({ prazoUtc: prazo, agoraUtc: AGORA_REFERENCIA_UTC, enviadaGp: true, escritorio: null })).toBe(false);
  });
});

describe("Ciclo da lista de presença", () => {
  it("vídeo aula: envio à GP só depois do prazo do vídeo", () => {
    expect(podeEnviarListaGp({ statusLista: "Aguardando participantes", prazoUtc: "2026-12-04T18:00:00.000Z", agoraUtc: AGORA_REFERENCIA_UTC })).toBe(false);
    expect(podeEnviarListaGp({ statusLista: "Aguardando conferência", prazoUtc: "2026-11-26T18:30:00.000Z", agoraUtc: AGORA_REFERENCIA_UTC })).toBe(true);
    expect(podeEnviarListaGp({ statusLista: "Aguardando responsável", prazoUtc: "2026-11-26T18:30:00.000Z", agoraUtc: AGORA_REFERENCIA_UTC })).toBe(false);
  });

  it("agendamento só finaliza quando todas as turmas estão finalizadas", () => {
    expect(agendamentoDeveFinalizar([{ statusLista: "Finalizado" }, { statusLista: "Aguardando conferência" }])).toBe(false);
    expect(agendamentoDeveFinalizar([{ statusLista: "Finalizado" }, { statusLista: "Finalizado" }])).toBe(true);
    expect(agendamentoDeveFinalizar([])).toBe(false);
  });

  it("remarcação apaga marcações, volta a lista para Pendente e recalcula o prazo pela nova data", () => {
    const remarcada = recalcularTurmaAposRemarcacao({
      novoInicioUtc: "2026-12-10T12:00:00.000Z",
      novoFimUtc: "2026-12-10T14:00:00.000Z",
      escritorios: ["Itajaí"],
    });
    expect(remarcada).toEqual({
      inicioUtc: "2026-12-10T12:00:00.000Z",
      fimUtc: "2026-12-10T14:00:00.000Z",
      prazoConfirmacaoUtc: "2026-12-11T14:00:00.000Z",
      statusLista: "Pendente",
      marcacoesApagadas: true,
    });
  });
});

describe("Presença: dupla confirmação", () => {
  const base = { formato: "Presencial" as const, listaConfirmada: true, marcadoPeloResponsavel: true, prazoEncerrado: false };

  it("antes de o responsável enviar a lista a presença fica pendente", () => {
    expect(resolverPresencaFinal({ ...base, listaConfirmada: false, resposta: "Sim" })).toBe("Pendente");
  });

  it("presencial e Teams: a marcação do responsável decide, assinando ou não", () => {
    expect(resolverPresencaFinal({ ...base, marcadoPeloResponsavel: false, resposta: "Sim" })).toBe("Faltou");
    expect(resolverPresencaFinal({ ...base, resposta: "Sim" })).toBe("Compareceu");
    expect(resolverPresencaFinal({ ...base, resposta: "Sem resposta" })).toBe("Compareceu");
    expect(resolverPresencaFinal({ ...base, resposta: "Sem resposta", prazoEncerrado: true })).toBe("Compareceu");
  });

  it("vídeo aula ignora a marcação do responsável e segue a resposta do participante", () => {
    const video = { ...base, formato: "Vídeo aula" as const, listaConfirmada: false, marcadoPeloResponsavel: false };
    expect(resolverPresencaFinal({ ...video, resposta: "Sim" })).toBe("Compareceu");
    expect(resolverPresencaFinal({ ...video, resposta: "Nao" })).toBe("Faltou");
    expect(resolverPresencaFinal({ ...video, resposta: "Sem resposta" })).toBe("Pendente");
    expect(resolverPresencaFinal({ ...video, resposta: "Sem resposta", prazoEncerrado: true })).toBe("Faltou");
  });

  it("turma cancelada registra Treinamento Cancelado e nada é enviado", () => {
    expect(resolverPresencaFinal({ ...base, resposta: "Sim", turmaCancelada: true })).toBe("Treinamento Cancelado");
  });

  it("rótulos das telas: participante só vê Compareceu/Faltou depois da validação da GP", () => {
    expect(rotuloPresencaParticipante({ presenca: "Compareceu", validadoPelaGp: false })).toBe("Aguardando finalização");
    expect(rotuloPresencaParticipante({ presenca: "Compareceu", validadoPelaGp: true })).toBe("Compareceu");
    expect(rotuloPresencaParticipante({ presenca: "Pendente", validadoPelaGp: false })).toBe("Aguardando sua resposta");
    expect(rotuloStatusLista("Aguardando responsável")).toBe("Aguardando você marcar");
    expect(rotuloStatusLista("Aguardando participantes")).toBe("Participantes assinando");
  });
});

describe("Permissões", () => {
  it("apenas e-mails corporativos acessam o portal (instrutor externo não)", () => {
    expect(podeAcessarPortal("ana.souza@cronoslogistics.com.br")).toBe(true);
    expect(podeAcessarPortal("  Ana.Souza@CronosLogistics.com.br ")).toBe(true);
    expect(podeAcessarPortal("ricardo.alves@consultoria-externa.com.br")).toBe(false);
    expect(podeAcessarPortal("x@cronoslogistics.com.br.evil.com")).toBe(false);
  });

  it("menus: Como funciona e Meus treinamentos são de todos; Gerenciar só para quem organiza", () => {
    expect(menusTreinamento(PARTICIPANTE)).toEqual({ meusTreinamentos: true, gerenciarTreinamentos: false, gestaoPessoas: false, comoFunciona: true });
    expect(menusTreinamento(RESPONSAVEL).gerenciarTreinamentos).toBe(true);
    expect(menusTreinamento(GP)).toMatchObject({ gestaoPessoas: true, gerenciarTreinamentos: true });
  });

  it("cadastrar e agendar: líder, GP e Admin (participante comum não)", () => {
    expect([PARTICIPANTE, LIDER, GP, ADMIN].map(podeCadastrarEAgendar)).toEqual([false, true, true, true]);
  });

  it("aprovar e finalizar: GP e Admin; ver respostas: exclusivo da GP", () => {
    for (const perfil of [PARTICIPANTE, RESPONSAVEL]) {
      expect(podeAprovarCadastroEAgendamento(perfil)).toBe(false);
      expect(podeFinalizarTreinamento(perfil)).toBe(false);
      expect(podeVerRespostasAvaliacao(perfil)).toBe(false);
    }
    expect(podeAprovarCadastroEAgendamento(ADMIN)).toBe(true);
    expect(podeFinalizarTreinamento(ADMIN)).toBe(true);
    expect(podeVerRespostasAvaliacao(ADMIN)).toBe(false);
    expect(podeAprovarCadastroEAgendamento(GP) && podeFinalizarTreinamento(GP) && podeVerRespostasAvaliacao(GP)).toBe(true);
  });

  it("editar ou cancelar: responsável só os seus e só antes da data", () => {
    const seu = { ehResponsavelDoAgendamento: true, antesDaData: true };
    expect(podeEditarOuCancelarAgendamento(RESPONSAVEL, seu)).toBe(true);
    expect(podeEditarOuCancelarAgendamento(RESPONSAVEL, { ...seu, antesDaData: false })).toBe(false);
    expect(podeEditarOuCancelarAgendamento(RESPONSAVEL, { ...seu, ehResponsavelDoAgendamento: false })).toBe(false);
    expect(podeEditarOuCancelarAgendamento(ADMIN, { ehResponsavelDoAgendamento: false, antesDaData: false })).toBe(true);
  });

  it("marcar presença e enviar lista: só o responsável da turma, nem a GP no lugar dele", () => {
    expect(podeAgirNaLista({ ehResponsavelDaTurma: false })).toBe(false);
    expect(podeAgirNaLista({ ehResponsavelDaTurma: true })).toBe(true);
  });

  it("lista de participantes: responsável e instrutor só das suas turmas; GP e Admin de todas", () => {
    expect(podeVerListaTurma(RESPONSAVEL, { ehResponsavelDaTurma: false, ehInstrutorDaTurma: false })).toBe(false);
    expect(podeVerListaTurma(PARTICIPANTE, { ehResponsavelDaTurma: false, ehInstrutorDaTurma: true })).toBe(true);
    expect(podeVerListaTurma(GP, { ehResponsavelDaTurma: false, ehInstrutorDaTurma: false })).toBe(true);
  });

  it("inclusão de participante: responsável só antes da turma; depois só GP", () => {
    expect(podeIncluirParticipante(RESPONSAVEL, { ehResponsavelDaTurma: true, antesDoInicio: true })).toBe(true);
    expect(podeIncluirParticipante(RESPONSAVEL, { ehResponsavelDaTurma: true, antesDoInicio: false })).toBe(false);
    expect(podeIncluirParticipante(GP, { ehResponsavelDaTurma: false, antesDoInicio: false })).toBe(true);
  });

  it("escopo dos relatórios: GP e Admin veem todos; responsável só os seus", () => {
    expect([PARTICIPANTE, RESPONSAVEL, GP, ADMIN].map(escopoRelatorios)).toEqual([null, null, "todos", null]);
  });

  it("prazo reaberto uma única vez, pela GP, com motivo", () => {
    expect(podeReabrirPrazo(GP, { jaReaberto: false, motivo: "Portal fora do ar no dia 03/12" })).toBe(true);
    expect(podeReabrirPrazo(GP, { jaReaberto: true, motivo: "Portal fora do ar" })).toBe(false);
    expect(podeReabrirPrazo(GP, { jaReaberto: false, motivo: "   " })).toBe(false);
    expect(podeReabrirPrazo(ADMIN, { jaReaberto: false, motivo: "Portal fora do ar" })).toBe(false);
  });
});

describe("Pontuação e avaliação", () => {
  it("tabela oficial de pontos por classificação", () => {
    expect(pontosPorClassificacao("Treinamento externo promovido pela Cronos")).toBe(100);
    expect(pontosPorClassificacao("Treinamento Interno (entre setores)")).toBe(60);
    expect(pontosPorClassificacao("Pós-graduação / Especialização")).toBe(200);
    expect(pontosPorClassificacao("Curso/Treinamento externo por iniciativa do profissional")).toBe(100);
    expect(pontosPorClassificacao("Intradepartamental")).toBe(0);
    expect(pontosPorClassificacao("Onboarding")).toBe(0);
  });

  it("só pontua quem compareceu e foi validado pela GP", () => {
    const classificacao = "Treinamento Interno (entre setores)" as const;
    expect(pontosDaPresenca({ presenca: "Compareceu", validadoPelaGp: true, classificacao })).toBe(60);
    expect(pontosDaPresenca({ presenca: "Compareceu", validadoPelaGp: false, classificacao })).toBe(0);
    expect(pontosDaPresenca({ presenca: "Faltou", validadoPelaGp: true, classificacao })).toBe(0);
  });

  it("soma pontos apenas do semestre pedido, usando o horário de Brasília", () => {
    const classificacao = "Treinamento Interno (entre setores)" as const;
    const registros = [
      { presenca: "Compareceu" as const, validadoPelaGp: true, classificacao, inicioUtc: "2026-11-18T17:00:00.000Z" },
      { presenca: "Compareceu" as const, validadoPelaGp: true, classificacao, inicioUtc: "2026-03-10T12:00:00.000Z" },
      // 01/07/2026 02h UTC = 30/06 às 23h em Brasília: ainda é 1º semestre.
      { presenca: "Compareceu" as const, validadoPelaGp: true, classificacao, inicioUtc: "2026-07-01T02:00:00.000Z" },
    ];
    expect(calcularPontosSemestre(registros, { ano: 2026, semestre: 2 })).toBe(60);
    expect(calcularPontosSemestre(registros, { ano: 2026, semestre: 1 })).toBe(120);
    expect(semestreDe("2026-07-01T02:00:00.000Z")).toEqual({ ano: 2026, semestre: 1 });
    expect(semestreDe("2026-07-01T03:00:00.000Z")).toEqual({ ano: 2026, semestre: 2 });
  });

  it("avaliação: só para quem compareceu, com turma finalizada e uma resposta", () => {
    const ok = { presenca: "Compareceu" as const, validadoPelaGp: true, turmaFinalizada: true, jaRespondeu: false };
    expect(elegivelParaAvaliacao(ok)).toBe(true);
    expect(elegivelParaAvaliacao({ ...ok, turmaFinalizada: false })).toBe(false);
    expect(elegivelParaAvaliacao({ ...ok, jaRespondeu: true })).toBe(false);
    expect(elegivelParaAvaliacao({ ...ok, presenca: "Faltou" })).toBe(false);
  });

  it("indicadores: taxa de presença, sem resposta no prazo e nota média da escala", () => {
    const presencas = [
      { presenca: "Compareceu" as const, respostaParticipante: "Sim" as const, marcadoPeloResponsavel: true },
      { presenca: "Faltou" as const, respostaParticipante: "Sem resposta" as const, marcadoPeloResponsavel: true },
      // Desmarcado: não foi convidado, então não entra em "sem resposta no prazo".
      { presenca: "Faltou" as const, respostaParticipante: "Sem resposta" as const, marcadoPeloResponsavel: false },
      { presenca: "Faltou" as const, respostaParticipante: "Nao" as const, marcadoPeloResponsavel: true },
      { presenca: "Pendente" as const, respostaParticipante: "Sem resposta" as const, marcadoPeloResponsavel: true },
    ];
    const respostas = (concordancia: Concordancia, geral: AvaliacaoGeral) => ({
      P06ConteudoRelevante: concordancia, P07DominioInstrutor: concordancia, P08DidaticaInstrutor: concordancia,
      P09CargaHoraria: concordancia, P11PreparadoAplicar: concordancia, P12AvaliacaoGeral: geral,
    });
    const avaliacoes = [respostas("Concordo totalmente", "Excelente"), respostas("Discordo totalmente", "Ruim")];
    const indicadores = calcularIndicadores(presencas, avaliacoes);
    expect(indicadores.taxaPresenca).toBeCloseTo(1 / 4);
    expect(indicadores.percentualSemRespostaNoPrazo).toBeCloseTo(1 / 4);
    expect(indicadores.notaMediaConcordancia).toBe(3);
    expect(indicadores.distribuicaoAvaliacaoGeral).toEqual({ Excelente: 1, Bom: 0, Regular: 0, Ruim: 1 });
    expect(indicadores.totalAvaliacoes).toBe(2);
  });

  it("indicadores sem dados retornam nulos", () => {
    expect(calcularIndicadores([], [])).toMatchObject({ taxaPresenca: null, percentualSemRespostaNoPrazo: null, notaMediaConcordancia: null, totalAvaliacoes: 0 });
  });
});

describe("Catálogo e prazos de remarcação", () => {
  it("resumo do catálogo conta apenas treinamentos finalizados e a última turma já ocorrida", () => {
    const resumo = resumoCatalogo("trn-001", AGENDAMENTOS, TURMAS, AGORA_REFERENCIA_UTC);
    expect(resumo).toEqual({ vezesDado: 0, ultimaTurmaUtc: "2026-12-03T16:00:00.000Z" });
    expect(resumoCatalogo("trn-005", AGENDAMENTOS, TURMAS, AGORA_REFERENCIA_UTC)).toEqual({ vezesDado: 1, ultimaTurmaUtc: "2026-11-25T12:00:00.000Z" });
  });

});

describe("Instrutores do cadastro e do agendamento", () => {
  it("junta instrutor interno e externo do cadastro, separados por ponto e vírgula", () => {
    expect(emailsInstrutoresDoCadastro({
      instrutorEmail: "fabio.nunes@cronoslogistics.com.br", instrutorExterno: false,
      instrutoresInternos: [{ email: "fabio.nunes@cronoslogistics.com.br", nome: "Fábio Nunes" }, { email: "ana.souza@cronoslogistics.com.br", nome: "Ana Souza" }],
      instrutoresExternos: ["maria@consultoria.com.br"],
    })).toEqual(["fabio.nunes@cronoslogistics.com.br", "ana.souza@cronoslogistics.com.br", "maria@consultoria.com.br"]);
    expect(textoEmailsInstrutor(["Fabio.Nunes@cronoslogistics.com.br", "maria@consultoria.com.br"])).toBe("fabio.nunes@cronoslogistics.com.br;maria@consultoria.com.br");
  });

  it("reconhece instrutor pelo campo do agendamento ou pelo Instrutor interno do cadastro", () => {
    const cadastro = { instrutorEmail: "fabio.nunes@cronoslogistics.com.br", instrutorExterno: false };
    expect(ehInstrutorDaTurma("Fabio.Nunes@cronoslogistics.com.br", cadastro)).toBe(true);
    expect(ehInstrutorDaTurma("ana.souza@cronoslogistics.com.br", cadastro)).toBe(false);
    expect(ehInstrutorDaTurma("ana.souza@cronoslogistics.com.br", cadastro, { emailsInstrutor: ["ana.souza@cronoslogistics.com.br"] })).toBe(true);
    expect(ehInstrutorDaTurma("maria@consultoria.com.br", { instrutorEmail: "maria@consultoria.com.br", instrutorExterno: true }, { emailsInstrutor: ["maria@consultoria.com.br"] })).toBe(true);
  });
});

describe("Validação de formulários", () => {
  const cadastroOk = {
    titulo: "Excel Avançado",
    classificacao: "Treinamento Interno (entre setores)" as const,
    formato: "Presencial" as const,
    duracaoHoras: 2,
    objetivo: "Tabelas dinâmicas",
    conteudoProgramatico: "Funções de busca",
    instrutorNome: "Fábio Nunes",
    instrutorEmail: "fabio.nunes@cronoslogistics.com.br",
    instrutorExterno: false,
  };

  it("cadastro: vídeo aula exige link https para validação da GP", () => {
    expect(validarCadastroTreinamento(cadastroOk)).toEqual([]);
    expect(validarCadastroTreinamento({ ...cadastroOk, formato: "Vídeo aula" })).toContain("Vídeo aula exige o link do vídeo para validação da GP.");
    expect(validarCadastroTreinamento({ ...cadastroOk, formato: "Vídeo aula", linkVideoValidacao: "http://x" })).toHaveLength(1);
    expect(validarCadastroTreinamento({ ...cadastroOk, duracaoHoras: 0 })).toContain("Informe a duração em horas.");
  });

  it("agendamento: de 1 a 5 turmas, sem repetição, no futuro e com sala ou Teams", () => {
    const turma = (codigo: PropostaTurma["codigo"], extra: Partial<PropostaTurma> = {}): PropostaTurma => ({
      codigo, inicioUtc: "2026-12-10T12:00:00.000Z", fimUtc: "2026-12-10T14:00:00.000Z", modalidadeTeams: "nao", sala: "Sala 1", participantesEmails: ["ana@x"], ...extra,
    });
    const base = { agoraUtc: AGORA_REFERENCIA_UTC, formato: "Presencial" as const };

    expect(validarAgendamento({ ...base, turmas: [turma("T1")] })).toEqual([]);
    expect(validarAgendamento({ ...base, turmas: [] })).toContain("Agende de 1 a 5 turmas.");
    const seis = (["T1", "T2", "T3", "T4", "T5"] as const).map((c) => turma(c)).concat(turma("T1"));
    expect(validarAgendamento({ ...base, turmas: seis })).toEqual(expect.arrayContaining(["Agende de 1 a 5 turmas.", "Cada turma aparece uma única vez."]));
    const semSala: PropostaTurma = { codigo: "T1", inicioUtc: "2026-12-10T12:00:00.000Z", fimUtc: "2026-12-10T14:00:00.000Z", modalidadeTeams: "nao", participantesEmails: ["ana@x"] };
    expect(validarAgendamento({ ...base, turmas: [semSala] })).toContain("T1: informe a sala.");
    expect(validarAgendamento({ ...base, turmas: [{ ...semSala, modalidadeTeams: "online" }] })).toEqual([]);
    expect(validarAgendamento({ ...base, turmas: [{ ...semSala, modalidadeTeams: "hibrido" }] })).toContain("T1: informe a sala.");
    expect(validarAgendamento({ ...base, turmas: [turma("T1", { inicioUtc: "2026-11-01T12:00:00.000Z", fimUtc: "2026-11-01T14:00:00.000Z" })] })).toContain("T1: a data precisa estar no futuro.");
    expect(validarAgendamento({ ...base, turmas: [turma("T1", { participantesEmails: [] })] })).toContain("T1: inclua ao menos um participante.");
  });

  it("agendamento de vídeo aula: uma turma, prazo no futuro e participantes ou toda a empresa", () => {
    const videoTurma: PropostaTurma = { codigo: "T1", inicioUtc: "2026-11-28T12:00:00.000Z", fimUtc: "2026-11-28T12:00:00.000Z", modalidadeTeams: "nao", participantesEmails: ["ana@x"] };
    const base = { agoraUtc: AGORA_REFERENCIA_UTC, formato: "Vídeo aula" as const };
    expect(validarAgendamento({ ...base, turmas: [videoTurma], prazoVideoAulaUtc: "2026-12-13T02:59:00.000Z" })).toEqual([]);
    expect(validarAgendamento({ ...base, turmas: [videoTurma], prazoVideoAulaUtc: "2026-11-01T02:59:00.000Z" })).toContain("O prazo do vídeo precisa estar no futuro.");
    expect(validarAgendamento({ ...base, turmas: [{ ...videoTurma, participantesEmails: [] }] })).toContain("Inclua ao menos um participante ou aplique a toda a empresa.");
    expect(validarAgendamento({ ...base, turmas: [{ ...videoTurma, participantesEmails: [] }], todaEmpresa: true })).toEqual([]);
  });

  it("avaliação: perguntas de 6 a 12 obrigatórias; a escala precisa ser válida", () => {
    const completa = {
      P06ConteudoRelevante: "Concordo" as const, P07DominioInstrutor: "Concordo" as const, P08DidaticaInstrutor: "Concordo" as const,
      P09CargaHoraria: "Concordo" as const, P11PreparadoAplicar: "Concordo" as const, P12AvaliacaoGeral: "Bom" as const,
    };
    expect(validarAvaliacao(completa)).toEqual([]);
    const semP06 = {
      P07DominioInstrutor: "Concordo" as const, P08DidaticaInstrutor: "Concordo" as const,
      P09CargaHoraria: "Concordo" as const, P11PreparadoAplicar: "Concordo" as const, P12AvaliacaoGeral: "Bom" as const,
    };
    expect(validarAvaliacao(semP06)).toEqual(["Responda todas as perguntas de 6 a 11 obrigatórias."]);
    expect(validarAvaliacao({ ...completa, P12AvaliacaoGeral: "Ótimo" as never })).toEqual(["Responda a avaliação geral (pergunta 12)."]);
  });

  it("gravação: remove campos de controle dos fluxos antes de enviar ao SharePoint", () => {
    const limpo = removerCamposControleFluxo({ Title: "Excel", Status: "Pendente", Contabilizado: true, ID_T1: "x", TotalPontuacao: 60, fluxoControle: {} });
    expect(limpo).toEqual({ Title: "Excel", Status: "Pendente" });
  });
});
