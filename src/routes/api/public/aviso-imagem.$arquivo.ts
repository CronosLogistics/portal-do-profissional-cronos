import { createFileRoute } from "@tanstack/react-router";
import { ARQUIVO_IMAGEM_AVISO, TIPO_POR_EXTENSAO } from "@/lib/aviso-imagens";

// Serve only content-hash-named images that the automatic notice endpoint stored; names are unguessable SHA-256 digests.
export const Route = createFileRoute("/api/public/aviso-imagem/$arquivo")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const arquivo = params.arquivo;
        if (!ARQUIVO_IMAGEM_AVISO.test(arquivo)) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data, error } = await supabaseAdmin.storage.from("avisos-imagens").download(arquivo);
        if (error || !data) return new Response("Not found", { status: 404 });
        return new Response(await data.arrayBuffer(), {
          headers: {
            "Content-Type": TIPO_POR_EXTENSAO[arquivo.split(".").pop() ?? ""] ?? "application/octet-stream",
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
