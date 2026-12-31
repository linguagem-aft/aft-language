/**
 * A ponte com a CLI do Aft.
 *
 * Toda análise — erros, complexidade, custo de import — é feita pelo
 * interpretador, não aqui. A extensão só chama e desenha.
 *
 * Não é preguiça: é a única forma de o editor e o terminal nunca
 * discordarem. Uma segunda implementação em TypeScript divergiria da
 * primeira no dia em que a linguagem ganhasse um nó novo, e o
 * programador veria um erro no editor que o `aft check` não
 * confirma — ou pior, o contrário.
 */

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';

/** O editor Batuta traz a Aft pronta: diz onde ela esta em BATUTA_AFT e a guarda em ~/.batuta/aft/<versao>. */
function daBatuta(casa: string): string[] {
  if (process.env.BATUTA_AFT) { return [process.env.BATUTA_AFT]; }
  if (!/batuta/i.test(vscode.env.appName)) { return []; }
  const base = path.join(casa, '.batuta', 'aft');
  try {
    return fs.readdirSync(base).filter((n) => /^\d+\.\d+\.\d+$/.test(n)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
      .map((n) => path.join(base, n, 'aft', process.platform === 'win32' ? 'aft.exe' : 'aft'));
  } catch {
    return [];
  }
}

/**
 * Um nome solto vira caminho completo, lendo o PATH aqui.
 *
 * No Windows, chamar 'aft' solto procura primeiro na pasta de trabalho, e
 * a pasta de trabalho é a do projeto aberto: um 'aft.exe' que viesse
 * dentro de um repositório baixado rodaria no lugar do verdadeiro.
 */
function noPath(nome: string): string[] {
  const sufixos = process.platform === 'win32' ? ['.exe', '.cmd', '.bat'] : [''];
  const achados: string[] = [];
  for (const pasta of (process.env.PATH ?? '').split(path.delimiter)) {
    if (!path.isAbsolute(pasta)) continue;
    for (const s of sufixos) {
      const alvo = path.join(pasta, nome + s);
      if (fs.existsSync(alvo)) achados.push(alvo);
    }
  }
  return achados;
}

/** Onde o executável mora, na ordem em que vale a pena procurar. */
function candidatos(): string[] {
  const config = vscode.workspace.getConfiguration('aft');
  const definido = config.get<string>('caminho', '').trim();
  const lista = !definido ? []
    : path.isAbsolute(definido) ? [definido]
      : /^[\w.-]+$/.test(definido) ? noPath(definido) : [];

  const casa = process.env.HOME || process.env.USERPROFILE || '';
  return lista.concat(daBatuta(casa), [
    ...noPath('aft'),
    path.join(casa, '.aft', 'bin', 'aft'),
    path.join(casa, '.aft', 'Scripts', 'aft.exe'),
    '/usr/local/bin/aft',
    '/opt/homebrew/bin/aft',
  ]);
}

let achado: string | null = null;

/**
 * O caminho do executável, procurado uma vez e lembrado.
 *
 * Procurar a cada chamada custaria um `spawn` por tecla digitada —
 * a análise roda ao salvar e ao editar.
 */
export async function executavel(): Promise<string | null> {
  if (achado) return achado;

  for (const alvo of candidatos()) {
    try {
      const { codigo } = await rodar(alvo, ['--version'], 8000);
      if (codigo !== 0) continue;
      achado = alvo;
      return alvo;
    } catch {
      /* tenta o próximo */
    }
  }
  return null;
}

export function esquecerExecutavel() {
  achado = null;
}

/**
 * O ambiente dos processos que a extensão dispara.
 *
 * `AFT_IDIOMA` decide o idioma das mensagens do runtime e do analisador.
 * Ele entra AQUI, e não em cada chamada, porque senão o sublinhado do
 * editor e a saída do terminal sairiam em idiomas diferentes — na mesma
 * sessão, sobre o mesmo arquivo, que é exatamente o defeito que a camada
 * de idioma existe para corrigir.
 */
export function ambienteExtra(): Record<string, string> {
  const escolhido = vscode.workspace
    .getConfiguration('aft')
    .get<string>('idioma');
  if (!escolhido || escolhido === 'automatico') return {};
  return { AFT_IDIOMA: escolhido };
}

function ambiente(): NodeJS.ProcessEnv {
  return { ...process.env, ...ambienteExtra() };
}

/** O que só LÊ o código. O resto executa, e pede uma pasta liberada. */
const SO_LEITURA = new Set(['--version', 'version', 'help', 'check', 'lint', 'fmt', 'guia',
  'palavras', 'explain', 'erros', 'idioma', 'gramatica', 'tokens', 'ast', 'custo', 'big-o',
  'oop', 'deps', 'stats', 'info', 'list', 'tree', 'seguranca', 'converter', 'search', 'praticar']);

export function soLeitura(args: string[]): boolean {
  return SO_LEITURA.has(args[0]) && !args.includes('--medir') && !args.includes('--conferir');
}

/** Num projeto que a pessoa ainda não liberou, nada dele é executado. */
export function confiavel(): boolean {
  if (vscode.workspace.isTrusted) return true;
  void vscode.window.showWarningMessage(
    'Aft: esta pasta está no modo restrito. Libere-a para executar o código dela.',
    'Gerenciar confiança').then((e) => {
    if (e) void vscode.commands.executeCommand('workbench.trust.manage');
  });
  return false;
}

/** Roda um comando e devolve a saída. Rejeita se o processo falhar. */
export function rodar(
  comando: string,
  args: string[],
  prazo = 20000,
  cwd?: string,
  extra: Record<string, string> = {},
): Promise<{ saida: string; erro: string; codigo: number }> {
  if (!soLeitura(args) && !confiavel()) {
    return Promise.reject(new Error('a pasta está no modo restrito'));
  }
  return new Promise((resolver, rejeitar) => {
    execFile(
      comando,
      args,
      { timeout: prazo, cwd, maxBuffer: 12 * 1024 * 1024, env: { ...ambiente(), ...extra } },
      (falha, saida, erro) => {
        // 'code' é NÚMERO quando o programa saiu, e TEXTO quando ele nem
        // rodou (ENOENT, EACCES) ou falou demais (MAXBUFFER). Tratar os
        // dois igual fazia "não existe" parecer "respondeu", e o primeiro
        // candidato da lista era dado como achado.
        const cru = (falha as any)?.code;
        const codigo = typeof cru === 'number' ? cru : 0;
        // Código de saída ≠ 0 NÃO é motivo para rejeitar: `check` sai
        // com 1 quando acha erro, e é justamente essa saída que
        // queremos ler.
        if (falha && typeof cru !== 'number') {
          rejeitar(falha);
          return;
        }
        resolver({ saida: saida ?? '', erro: erro ?? '', codigo });
      },
    );
  });
}

/** Roda um subcomando do aft e devolve JSON já convertido. */
export async function json<T>(args: string[], cwd?: string): Promise<T | null> {
  const exe = await executavel();
  if (!exe) return null;
  try {
    const { saida } = await rodar(exe, args, 30000, cwd);
    const inicio = saida.indexOf('{');
    const fim = saida.lastIndexOf('}');
    if (inicio < 0 || fim < inicio) return null;
    return JSON.parse(saida.slice(inicio, fim + 1)) as T;
  } catch {
    return null;
  }
}

/** A pasta do projeto que contém o arquivo, ou a pasta do arquivo. */
export function raizDe(documento: vscode.TextDocument): string {
  const pasta = vscode.workspace.getWorkspaceFolder(documento.uri);
  if (pasta) return pasta.uri.fsPath;
  return path.dirname(documento.uri.fsPath);
}

/** O `aft.toml` mais próximo, subindo a partir do arquivo. */
export function projetoDe(arquivo: string): string | null {
  let atual = path.dirname(arquivo);
  for (let i = 0; i < 12; i++) {
    if (fs.existsSync(path.join(atual, 'aft.toml'))) return atual;
    const acima = path.dirname(atual);
    if (acima === atual) break;
    atual = acima;
  }
  return null;
}

/** Avisa uma vez só que o executável não foi encontrado. */
let jaAvisou = false;
export async function exigirExecutavel(): Promise<string | null> {
  const exe = await executavel();
  if (exe) return exe;

  if (!jaAvisou) {
    jaAvisou = true;
    const escolha = await vscode.window.showWarningMessage(
      'Aft não foi encontrado no PATH.',
      'Como instalar',
      'Informar o caminho',
    );
    if (escolha === 'Como instalar') {
      vscode.env.openExternal(
        vscode.Uri.parse('https://aft-lang.com.br/docs/instalacao'),
      );
    } else if (escolha === 'Informar o caminho') {
      vscode.commands.executeCommand(
        'workbench.action.openSettings',
        'aft.caminho',
      );
    }
  }
  return null;
}
