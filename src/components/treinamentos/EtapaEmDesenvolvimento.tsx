/** Placeholder das telas do módulo Treinamentos ainda não implementadas. Some quando a tela real entra. */
export function EtapaEmDesenvolvimento({ tela, titulo }: { tela: string; titulo: string }) {
  return (
    <section className="glass-card rounded-2xl p-6 md:p-8">
      <p className="uppercase-tracked text-primary">{tela}</p>
      <h2 className="mt-1 font-display text-xl font-bold">{titulo}</h2>
      <p className="mt-2 text-sm text-muted-foreground">Esta tela ainda está em desenvolvimento.</p>
    </section>
  );
}
