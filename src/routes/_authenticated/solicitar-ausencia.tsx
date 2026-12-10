import { createFileRoute } from "@tanstack/react-router";
import { CalendarPlus } from "lucide-react";
import { AusenciaSolicitacao } from "@/components/ausencia-solicitacao";

export const Route = createFileRoute("/_authenticated/solicitar-ausencia")({
  head: () => ({ meta: [
    { title: "Solicitar Ausência | Portal do Profissional Cronos" },
    { name: "description", content: "Comunique uma ausência pontual à Gestão de Pessoas e ao seu gestor." },
    { property: "og:title", content: "Solicitar Ausência | Portal do Profissional Cronos" },
    { property: "og:description", content: "Comunicação de ausência pontual na Cronos Logistics." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: SolicitarAusenciaPage,
});

function SolicitarAusenciaPage() {
  return <main className="mx-auto w-full max-w-6xl px-2 py-8 sm:px-4 sm:py-10">
    <header className="mb-8 flex min-w-0 items-center gap-5">
      <CalendarPlus className="hidden size-16 shrink-0 text-primary sm:block" strokeWidth={1.6} aria-hidden="true" />
      <div className="min-w-0 border-l-2 border-primary pl-5">
        <h1 className="font-bold text-foreground">Solicitar Ausência</h1>
        <p className="mt-2 text-sm text-muted-foreground">Comunique uma ausência pontual para Gestão de Pessoas e seu gestor.</p>
      </div>
    </header>
    <AusenciaSolicitacao />
  </main>;
}
