import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays } from "lucide-react";

import calendario from "@/assets/calendario-2027.png";

export const Route = createFileRoute("/_authenticated/calendario-2027")({
  head: () => ({
    meta: [
      { title: "Calendário 2027 | Portal do Profissional Cronos" },
      { name: "description", content: "Calendário de feriados 2027 da Cronos Brasil para consulta dos profissionais." },
      { property: "og:title", content: "Calendário 2027 | Portal do Profissional Cronos" },
      { property: "og:description", content: "Feriados e dias de home office de 2027 na Cronos Brasil." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Calendario2027Page,
});

function Calendario2027Page() {
  return (
    <main className="mx-auto w-full max-w-6xl px-2 py-8 sm:px-4 sm:py-10">
      <header className="mb-6 flex items-center gap-5 sm:gap-7">
        <CalendarDays className="hidden size-20 shrink-0 text-primary sm:block" strokeWidth={1.6} aria-hidden="true" />
        <div className="min-w-0 border-l-2 border-primary pl-5 sm:pl-7">
          <h1 className="font-bold text-foreground">Calendário 2027</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base">Calendário de feriados 2027 da Cronos Brasil.</p>
        </div>
      </header>

      <a href={calendario} target="_blank" rel="noopener noreferrer" aria-label="Abrir o calendário 2027 em tamanho original em nova aba">
        <img
          src={calendario}
          alt="Calendário de feriados 2027 da Cronos Brasil, com feriados nacionais e locais, dias de home office e feriados trocados pela segunda de Carnaval."
          className="h-auto w-full rounded-lg border border-border"
        />
      </a>
    </main>
  );
}
