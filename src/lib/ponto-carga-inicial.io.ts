import { createInterface } from "node:readline";
import type { IoCargaPonto } from "./ponto-carga-inicial.cli";

/** Lê uma linha visível do terminal (confirmações explícitas). */
export async function perguntarTerminal(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await new Promise<string>((resolve) => {
      rl.question(prompt, (resposta) => resolve(resposta));
    });
  } finally {
    rl.close();
  }
}

export function criarIoTerminal(): IoCargaPonto {
  return {
    escrever: (linha) => {
      process.stdout.write(`${linha}\n`);
    },
    perguntar: perguntarTerminal,
  };
}
