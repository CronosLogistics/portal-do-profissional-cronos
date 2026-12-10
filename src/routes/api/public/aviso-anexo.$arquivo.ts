import { createFileRoute } from "@tanstack/react-router";
import { ARQUIVO_ANEXO_AVISO, BUCKET_ANEXOS_AVISO } from "@/lib/aviso-anexo";

// Serve only content-hash-named PDFs attached to notices; names are unguessable SHA-256 digests.
export const Route = createFileRoute("/api/public/aviso-anexo/$arquivo")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const arquivo = params.arquivo;
        if (!ARQUIVO_ANEXO_AVISO.test(arquivo)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.storage.from(BUCKET_ANEXOS_AVISO).download(arquivo);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(await data.arrayBuffer(), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `inline; filename="${arquivo}"`,
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
