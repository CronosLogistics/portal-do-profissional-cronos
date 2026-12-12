// @lovable.dev/vite-tanstack-config already includes the following - do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import {
  arquivoEhPontoMapeamentoFunctions,
  idServerFnPontoCarga,
} from "./src/lib/ponto-carga-inicial.ids";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    // IDs estáveis só para ponto-mapeamento.functions.ts — habilita o CLI local
    // sem relaxar CSRF. Demais server functions continuam com hash padrão.
    serverFns: {
      generateFunctionId: ({ filename, functionName }: { filename: string; functionName: string }) => {
        if (!arquivoEhPontoMapeamentoFunctions(filename)) return undefined;
        return idServerFnPontoCarga(functionName);
      },
    },
  },
});
