import { Link } from "@tanstack/react-router";

import { Selo, TituloSecao } from "@/components/treinamentos/comuns";
import { Button } from "@/components/ui/button";
import { useCurrentUser } from "@/hooks/useAuth";
import { usePerfilTreinamento } from "@/hooks/useTreinamentosPerfil";
import { podeAcessarSecao } from "@/lib/treinamentos-navegacao";

type Etapa = {
  num: string;
  rotulo: string;
  titulo: string;
  texto: string;
  chips: readonly string[];
  nota?: { titulo: string; texto: string };
  /** Atalho para quem gerencia treinamentos; some para os demais perfis. */
  acao?: { texto: string; to: "/treinamentos/gerenciar" | "/treinamentos/gerenciar/catalogo" };
};

const ETAPAS: readonly Etapa[] = [
  {
    num: "01",
    rotulo: "Etapa 01",
    titulo: "Cadastro do treinamento",
    texto:
      "O líder cadastra o treinamento no portal e o pedido segue para a Gestão de Pessoas. O resultado chega como aviso no portal: aprovado ou reprovado, com o motivo.",
    chips: ["Aprovação da GP", "Aviso no portal e por e-mail"],
    acao: { texto: "Cadastrar treinamento", to: "/treinamentos/gerenciar" },
  },
  {
    num: "1.5",
    rotulo: "Etapa 1.5",
    titulo: "Atalho: agendar de novo pelo Catálogo",
    texto:
      "No Catálogo, o líder vê todos os treinamentos já dados na Cronos, de qualquer setor, e clica em Agendar de novo, sem novo cadastro. Quem cadastra o novo agendamento passa a ser o responsável por ele.",
    chips: ["Sem novo cadastro", "Qualquer setor"],
    acao: { texto: "Abrir o Catálogo", to: "/treinamentos/gerenciar/catalogo" },
  },
  {
    num: "02",
    rotulo: "Etapa 02",
    titulo: "Agendamento das turmas",
    texto:
      "Até 5 turmas, com data, horário, sala (ou Online – Microsoft Teams) e todos os participantes. O agendamento fica como Aguardando aprovação GP até a Gestão de Pessoas validar.",
    chips: ["Até 5 turmas", "Sala ou Teams", "Aprovação da GP"],
    nota: {
      titulo: "Precisa incluir alguém?",
      texto:
        "Antes da data da turma, o responsável inclui pelo portal. Depois que a turma aconteceu, só a Gestão de Pessoas pode incluir.",
    },
  },
  {
    num: "03",
    rotulo: "Etapa 03",
    titulo: "Convite automático",
    texto:
      "Com o agendamento aprovado, a automação envia o convite do Teams para participantes, responsável e instrutor, e marca o responsável e o instrutor como coorganizadores. O responsável passa a ver a lista da turma com nome, e-mail e departamento.",
    chips: ["Automático", "Convite com link do Teams"],
  },
  {
    num: "04",
    rotulo: "Etapa 04",
    titulo: "O responsável marca quem participou",
    texto:
      "Uma hora depois do fim da turma, o responsável recebe o aviso. A lista vem com todos marcados: ele desmarca quem não participou e confirma. Quem foi desmarcado fica como Faltou.",
    chips: ["1 h após a turma", "Lembrete a cada 2 h"],
  },
  {
    num: "05",
    rotulo: "Etapa 05",
    titulo: "O participante confirma a presença",
    texto:
      "Só quem foi marcado recebe o aviso para responder Sim, participei ou Não participei. O prazo é de 24 horas úteis a partir do fim da turma, de segunda a sexta, sem contar os feriados da unidade.",
    chips: ["24 h úteis", "Responsabilidade do participante"],
    nota: {
      titulo: "Depois do prazo:",
      texto:
        "o botão fica indisponível e quem não respondeu fica como Faltou. Não existe pedido de presença fora do prazo.",
    },
  },
  {
    num: "06",
    rotulo: "Etapa 06",
    titulo: "Envio à Gestão de Pessoas",
    texto:
      "Encerrado o prazo, o responsável recebe a lista final e clica em Enviar para a Gestão de Pessoas. Ele não altera as respostas, mas pode incluir uma observação.",
    chips: ["Responsável", "Observação opcional"],
  },
  {
    num: "07",
    rotulo: "Etapa 07",
    titulo: "Finalização, pontos e avaliação",
    texto:
      "A Gestão de Pessoas confere e finaliza o treinamento. Os pontos entram na gamificação, o RQ-02-16 é gerado e quem compareceu recebe a avaliação do treinamento.",
    chips: ["Gamificação", "RQ-02-16 automático", "Avaliação"],
  },
];

const VIDEO_AULA = [
  "No cadastro, escolha o formato Vídeo aula e informe o link do vídeo para a Gestão de Pessoas validar.",
  "No agendamento, informe os participantes, a mensagem com o link do vídeo e o prazo. Sem prazo, são 7 dias após a aprovação.",
  "Não há reunião no Teams nem marcação do responsável: cada participante responde no portal se assistiu todo o vídeo.",
  "Dois dias antes do prazo, quem não respondeu recebe um lembrete. No fim do prazo, sem resposta conta como Faltou.",
  "Depois segue igual às etapas 06 e 07: o responsável envia a lista e a Gestão de Pessoas finaliza.",
] as const;

const REGRAS: readonly (readonly [string, string])[] = [
  [
    "Lista da turma",
    "O responsável vê nome, e-mail e departamento de cada participante assim que a GP aprova o agendamento.",
  ],
  [
    "Responsável não marcou",
    "O aviso se repete a cada 2 horas, em horário comercial. O prazo do participante não muda.",
  ],
  [
    "Prazo do participante",
    "24 horas úteis a partir do horário de término da turma. Sábado, domingo e feriados da unidade não contam.",
  ],
  ["Participante respondeu Não", "Vale a resposta do participante: fica como Faltou."],
  ["Pessoa participou mas não estava na lista", "O responsável avisa a Gestão de Pessoas, que decide e inclui."],
  [
    "Turma remarcada ou cancelada",
    "Avisos, prazo e marcações acompanham a nova data. Se cancelada, ninguém recebe presença.",
  ],
  [
    "Pontos",
    "Só entram depois da finalização pela GP, e só para quem ficou como Compareceu. O instrutor pontua apenas em Treinamento Interno (entre setores).",
  ],
];

/** T14 · Como funciona: regras e passo a passo dos treinamentos, para todos os perfis. */
export function ComoFunciona() {
  const me = useCurrentUser();
  const perfil = usePerfilTreinamento(me.data?.id).data;
  const gerencia = podeAcessarSecao("gerenciar", perfil);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 pt-8">
      <header className="space-y-1.5 border-b border-border pb-6">
        <h1 className="font-display text-3xl font-bold">Como funciona</h1>
        <p className="text-sm text-muted-foreground">Regras e passo a passo dos treinamentos da Cronos.</p>
      </header>

      <section className="space-y-2.5">
        <TituloSecao rotulo="O passo a passo dos treinamentos">
          Do cadastro aos <span className="text-gradient">pontos</span>
        </TituloSecao>
        <p className="max-w-3xl leading-relaxed text-muted-foreground">
          Sete etapas, todas pelo portal. A presença tem dupla confirmação: o responsável marca quem participou e cada
          participante confirma a própria presença.
        </p>
        <Selo tom="marca" className="mt-1.5 uppercase tracking-wider">
          Etapas 01 e 02: apenas para liderança
        </Selo>
        <p className="text-sm text-muted-foreground">
          Os profissionais interessados em ministrar um treinamento devem solicitar a aprovação do líder, que será
          responsável por realizar o cadastro.
        </p>
      </section>

      <ol className="space-y-5">
        {ETAPAS.map((etapa) => (
          <li key={etapa.num}>
            <article className="glass-card flex gap-4 rounded-lg p-6 md:p-7">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-[15px] font-black text-primary">
                {etapa.num}
              </span>
              <div className="min-w-0 space-y-2.5">
                <p className="uppercase-tracked text-muted-foreground">{etapa.rotulo}</p>
                <h3 className="font-display text-xl font-bold">{etapa.titulo}</h3>
                <p className="leading-relaxed text-muted-foreground">{etapa.texto}</p>
                {etapa.nota ? (
                  <p className="rounded-md bg-muted px-3.5 py-3 text-sm leading-relaxed">
                    <strong>{etapa.nota.titulo}</strong> {etapa.nota.texto}
                  </p>
                ) : null}
                <ul className="flex flex-wrap gap-2" aria-label="Destaques da etapa">
                  {etapa.chips.map((chip) => (
                    <li key={chip} className="rounded-full border border-border bg-background px-2.5 py-1 text-xs">
                      {chip}
                    </li>
                  ))}
                </ul>
                {etapa.acao && gerencia ? (
                  <Button asChild className="self-start">
                    <Link to={etapa.acao.to}>{etapa.acao.texto}</Link>
                  </Button>
                ) : null}
              </div>
            </article>
          </li>
        ))}
      </ol>

      <section className="glass-card space-y-3 rounded-lg p-6 md:p-7">
        <p className="uppercase-tracked text-primary">Vídeo aula</p>
        <h3 className="font-display text-xl font-bold">Quando o treinamento é um vídeo gravado</h3>
        <ol className="list-decimal space-y-2 pl-5 leading-relaxed text-muted-foreground">
          {VIDEO_AULA.map((passo) => (
            <li key={passo}>{passo}</li>
          ))}
        </ol>
      </section>

      <section className="glass-card space-y-4 rounded-lg p-6 md:p-7">
        <p className="uppercase-tracked text-primary">Regras e prazos</p>
        <h3 className="font-display text-xl font-bold">Resumo para consulta rápida</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Situação
                </th>
                <th scope="col" className="px-3 py-2.5 font-semibold">
                  Regra
                </th>
              </tr>
            </thead>
            <tbody>
              {REGRAS.map(([situacao, regra]) => (
                <tr key={situacao} className="border-t border-border">
                  <th scope="row" className="w-[38%] px-3 py-3 text-left font-bold">
                    {situacao}
                  </th>
                  <td className="px-3 py-3 text-muted-foreground">{regra}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm">
          Dúvidas? Consulte o <strong>Manual de Uso – Treinamentos</strong>.
        </p>
      </section>
    </div>
  );
}
