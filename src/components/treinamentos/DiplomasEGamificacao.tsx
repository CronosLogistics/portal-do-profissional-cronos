import { Award, ExternalLink, GraduationCap } from "lucide-react";

import { External, TextoRico } from "@/components/treinamentos/comuns";
import { PodioTreinamentos } from "@/components/treinamentos/PodioTreinamentos";
import { Button } from "@/components/ui/button";
import { TableHeadOrdenavel } from "@/components/ui/cabecalho-ordenavel";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useConteudoTreinamentos } from "@/hooks/useConteudoTreinamentos";
import { useOrdenacaoTabela } from "@/hooks/useOrdenacaoTabela";

const ICONES_CERT = [GraduationCap, Award];

/** Seções que a página já tinha e continuam sem mudança: Diplomas & Certificados e Gamificação (Top 3 e tabela de pontos). */
export function DiplomasEGamificacao() {
  const { conteudo } = useConteudoTreinamentos();
  const pontuacao = useOrdenacaoTabela(conteudo.pontuacao, {
    categoria: (linha) => linha.categoria,
    pontos: (linha) => linha.pontos,
  });

  return (
    <>
      <section id="cadastros-cursos" className="scroll-mt-20 border-t border-border/60 pt-10">
        <p className="uppercase-tracked mb-3 text-primary">Diplomas e Certificados</p>
        <h2 className="mb-3 font-display text-2xl font-bold">
          Diplomas & <span className="text-gradient">Certificados</span>
        </h2>
        <p className="mb-6 text-sm text-muted-foreground">Registre pós-graduação, certificações e/ou cursos concluídos.</p>
        <div className="mb-10 grid gap-5 md:grid-cols-2">
          {conteudo.certificados.map(({ title, description }, indice) => {
            const Icone = ICONES_CERT[indice] ?? Award;
            return (
              <div key={indice} className="glass-card rounded-2xl p-6 md:p-8">
                <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-lg border border-primary/30 bg-primary/15">
                  <Icone className="h-6 w-6 text-primary" />
                </span>
                <h3 className="mb-2 font-display text-xl font-bold">{title}</h3>
                <TextoRico html={description} />
              </div>
            );
          })}
        </div>
        <Button asChild size="lg">
          <External href={conteudo.links.diplomasCertificados}>
            Acessar formulário <ExternalLink className="ml-1 h-4 w-4" />
          </External>
        </Button>
      </section>

      <section id="gamificacao" className="scroll-mt-20 border-t border-border/60 pt-10">
        <div className="max-w-4xl">
          <p className="uppercase-tracked mb-3 text-primary">Gamificação</p>
          <h2 className="mb-3 font-display text-2xl font-bold">
            Entenda como a sua participação em treinamentos e cursos <span className="text-gradient">geram pontos</span> para você
          </h2>
          <p className="mb-8 text-lg text-muted-foreground">
            A pontuação varia conforme a classificação da capacitação. Confira abaixo os valores atuais aplicados pela Gestão de Pessoas.
          </p>
          <PodioTreinamentos />
          <div className="glass-card overflow-hidden rounded-2xl">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHeadOrdenavel coluna="categoria" ordenacao={pontuacao.ordenacao} onOrdenar={pontuacao.alternar} className="uppercase-tracked px-6 py-4">Classificação da capacitação</TableHeadOrdenavel>
                  <TableHeadOrdenavel coluna="pontos" ordenacao={pontuacao.ordenacao} onOrdenar={pontuacao.alternar} align="right" className="uppercase-tracked px-6 py-4">Pontuação</TableHeadOrdenavel>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pontuacao.itens.map((linha, indice) => (
                  <TableRow key={indice}>
                    <TableCell className="px-6 py-4 text-base font-medium">{linha.categoria}</TableCell>
                    <TableCell className="px-6 py-4 text-right">
                      <span className="gradient-primary inline-flex min-w-[72px] justify-center rounded-full px-4 py-1.5 text-sm font-bold text-primary-foreground">
                        {linha.pontos} pts
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-4 text-xs text-muted-foreground">{conteudo.notaPontuacao}</p>
        </div>
      </section>
    </>
  );
}
