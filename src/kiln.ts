/**
 * Subir o servidor da linguagem sem sair do editor.
 *
 * Um framework web tem um ciclo próprio — sobe, recarrega, cai — e ele
 * não é o mesmo de "rodar este arquivo". Tratar os dois como a mesma
 * coisa dá dois problemas concretos: o terminal de execução fica preso
 * para sempre num processo que não termina, e não há onde apertar para
 * parar ou reiniciar.
 *
 * Quatro decisões:
 *
 * 1. **Terminal próprio, um por projeto.** O do `run` é reaproveitado
 *    entre execuções; se o servidor morar nele, a próxima execução mata
 *    o servidor sem avisar.
 * 2. **A entrada é descoberta, não perguntada.** `aft.toml` diz qual
 *    é; sem ele, procura-se por `main.aft`/`app.aft`/`servidor.aft` na
 *    raiz. Perguntar a cada vez é o tipo de atrito que faz a pessoa
 *    voltar para o terminal.
 * 3. **`--host` e porta ficam visíveis e configuráveis.** Dentro de um
 *    container o padrão `127.0.0.1` responde só a si mesmo, e o sintoma
 *    engana: o log diz "no ar" e o navegador não recebe nada.
 * 4. **A barra de status mostra que há servidor de pé.** Um processo
 *    servindo numa aba escondida é a forma mais fácil de deixar a porta
 *    ocupada e não entender por quê.
 */

import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import * as vscode from 'vscode';

import { ambienteExtra, confiavel, exigirExecutavel, projetoDe, raizDe } from './aft';

/** Os nomes que um arquivo de entrada costuma ter. */
const CANDIDATOS = ['main.aft', 'app.aft', 'servidor.aft', 'server.aft',
                    'src/main.aft', 'src/app.aft', 'src/servidor.aft'];

type Servidor = {
  terminal: vscode.Terminal;
  arquivo: string;
  porta: number;
  vitrine: boolean;
};

const emPe = new Map<string, Servidor>();
let indicador: vscode.StatusBarItem | undefined;

export function prepararIndicador(contexto: vscode.ExtensionContext) {
  indicador = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left, 96);
  indicador.command = 'aft.servidorParar';
  contexto.subscriptions.push(indicador,
    // Fechar o terminal na lixeira também é parar o servidor.
    vscode.window.onDidCloseTerminal((t) => {
      for (const [raiz, s] of emPe) if (s.terminal === t) emPe.delete(raiz);
      atualizarIndicador();
    }));
  atualizarIndicador();
}

function atualizarIndicador() {
  if (!indicador) return;
  if (emPe.size === 0) {
    indicador.hide();
    return;
  }
  const portas = [...emPe.values()].map((s) => s.porta).join(', ');
  indicador.text = `$(radio-tower) Aft :${portas}`;
  indicador.tooltip = 'Um servidor Aft está no ar. Clique para parar.';
  indicador.show();
}

/** O `entrada = ` do aft.toml, quando houver. */
function entradaDoManifesto(raiz: string): string | null {
  const manifesto = path.join(raiz, 'aft.toml');
  if (!fs.existsSync(manifesto)) return null;
  try {
    const texto = fs.readFileSync(manifesto, 'utf8');
    const achado = texto.match(/^\s*(?:entrada|entry|main)\s*=\s*["']([^"']+)["']/m);
    if (!achado) return null;
    const completo = path.join(raiz, achado[1]);
    return fs.existsSync(completo) ? completo : null;
  } catch {
    return null;
  }
}

/**
 * Qual arquivo sobe o servidor.
 *
 * A ordem importa: o que está aberto ganha do manifesto, porque quem
 * apertou o botão com `api.aft` na tela quer subir `api.aft`.
 */
function descobrirEntrada(raiz: string): string | null {
  const aberto = vscode.window.activeTextEditor?.document;
  if (aberto?.languageId === 'aft' && !aberto.isUntitled) {
    const texto = aberto.getText();
    if (/^\s*ignite\b|\.(?:start|listen|rodar|subir|servir)\(/m.test(texto)) {
      return aberto.uri.fsPath;
    }
  }
  const doManifesto = entradaDoManifesto(raiz);
  if (doManifesto) return doManifesto;
  for (const candidato of CANDIDATOS) {
    const completo = path.join(raiz, candidato);
    if (fs.existsSync(completo)) return completo;
  }
  return aberto?.languageId === 'aft' ? aberto.uri.fsPath : null;
}

/** Um arquivo que chama `V.montar`/`V.rodar` é Vitrine, e sobe por outro comando. */
function ehVitrine(arquivo: string): boolean {
  try {
    const texto = fs.readFileSync(arquivo, 'utf8');
    return /\bV\.(montar|rodar)\b|adopt\s+Arcane\.Vitrine/.test(texto);
  } catch {
    return false;
  }
}

/**
 * A porta que o código pede, lida do próprio arquivo.
 *
 * O navegador abria sempre a porta da configuração (8000), e os modelos
 * sobem na 8080: a primeira experiência era uma página de erro.
 */
export function portaDoCodigo(texto: string): number | undefined {
  const limpo = texto.replace(/\/\/.*$/gm, '');
  const m = /^\s*ignite\b.*\bon\s+(\d{2,5})\b/m.exec(limpo)
    ?? /\bporta?\s*:=\s*(\d{2,5})\b/.exec(limpo)
    ?? /\bport[a]?\s*:=.*\botherwise\s+(\d{2,5})\b/.exec(limpo)
    ?? /\bserver\s+\w+\s+on\s+(\d{2,5})\b/.exec(limpo);
  return m ? Number(m[1]) : undefined;
}

function portaDe(arquivo: string): number | undefined {
  const pasta = path.dirname(arquivo);
  const vizinhos = [arquivo, ...['app.aft', 'servidor.aft', 'server.aft'].map((n) => path.join(pasta, n))];
  for (const f of vizinhos) {
    try {
      const p = portaDoCodigo(fs.readFileSync(f, 'utf8'));
      if (p) return p;
    } catch {
      /* o vizinho não existe */
    }
  }
  return undefined;
}

/** Espera a porta atender. Devolve false se o prazo acabar ou o servidor cair. */
async function esperarPorta(porta: number, host: string, vivo: () => boolean): Promise<boolean> {
  const fim = Date.now() + 20000;
  while (Date.now() < fim && vivo()) {
    const abriu = await new Promise<boolean>((r) => {
      const s = net.connect({ port: porta, host, timeout: 800 });
      const sair = (v: boolean) => { s.destroy(); r(v); };
      s.once('connect', () => sair(true));
      s.once('error', () => sair(false));
      s.once('timeout', () => sair(false));
    });
    if (abriu) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function configuracao() {
  const config = vscode.workspace.getConfiguration('aft');
  return {
    porta: config.get<number>('servidor.porta', 8000),
    host: config.get<string>('servidor.host', '127.0.0.1'),
    abrirNavegador: config.get<boolean>('servidor.abrirNavegador', true),
  };
}

export async function servidorIniciar() {
  if (!confiavel()) return;
  const exe = await exigirExecutavel();
  if (!exe) return;

  const documento = vscode.window.activeTextEditor?.document;
  const raiz = documento
    ? (projetoDe(documento.uri.fsPath) ?? raizDe(documento))
    : (vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd());

  if (emPe.has(raiz)) {
    const escolha = await vscode.window.showWarningMessage(
      'Já há um servidor no ar para este projeto.',
      'Reiniciar', 'Mostrar terminal');
    if (escolha === 'Reiniciar') {
      await servidorParar(raiz);
    } else {
      emPe.get(raiz)?.terminal.show(true);
      return;
    }
  }

  const arquivo = descobrirEntrada(raiz);
  if (!arquivo) {
    vscode.window.showWarningMessage(
      'Não achei o arquivo que sobe o servidor. ' +
      'Abra-o, ou declare a entrada no aft.toml.');
    return;
  }

  if (documento?.isDirty) await documento.save();

  const { porta: portaPadrao, host, abrirNavegador } = configuracao();
  const vitrine = ehVitrine(arquivo);
  // A Vitrine recebe a porta por opção; o Kiln usa a que o código diz.
  const porta = vitrine ? portaPadrao : (portaDe(arquivo) ?? portaPadrao);
  const relativo = path.relative(raiz, arquivo) || arquivo;

  const terminal = vscode.window.createTerminal({
    name: `Aft — servidor (${path.basename(arquivo)})`,
    iconPath: new vscode.ThemeIcon('radio-tower'),
    // O processo direto, sem shell no meio: o nome da pasta não é comando.
    shellPath: exe,
    shellArgs: vitrine
      ? ['vitrine', 'run', relativo, `--porta=${porta}`, `--host=${host}`]
      : ['run', relativo],
    cwd: raiz,
    env: ambienteExtra(),
  });
  terminal.show(true);

  emPe.set(raiz, { terminal, arquivo, porta, vitrine });
  atualizarIndicador();

  if (abrirNavegador) {
    const alvo = host === '0.0.0.0' ? '127.0.0.1' : host;
    if (await esperarPorta(porta, alvo, () => emPe.get(raiz)?.terminal === terminal)) {
      await vscode.env.openExternal(vscode.Uri.parse(`http://${alvo}:${porta}`));
    } else if (emPe.get(raiz)?.terminal === terminal) {
      vscode.window.showWarningMessage(
        `O servidor não atendeu na porta ${porta}. A mensagem está no terminal.`);
    }
  }
}

export async function servidorParar(raizPedida?: string) {
  const raiz = raizPedida ?? [...emPe.keys()][0];
  if (!raiz || !emPe.has(raiz)) {
    vscode.window.showInformationMessage('Nenhum servidor Aft no ar.');
    return;
  }
  const servidor = emPe.get(raiz)!;
  // Ctrl-C antes de fechar: fechar o terminal direto deixa o processo
  // filho vivo em alguns shells, e a porta continua ocupada.
  servidor.terminal.sendText('', false);
  await new Promise((r) => setTimeout(r, 250));
  servidor.terminal.dispose();
  emPe.delete(raiz);
  atualizarIndicador();
  vscode.window.showInformationMessage(
    `Servidor parado (${path.basename(servidor.arquivo)}).`);
}

export async function servidorReiniciar() {
  const raiz = [...emPe.keys()][0];
  if (raiz) await servidorParar(raiz);
  await servidorIniciar();
}

export async function servidorAbrirNavegador() {
  const servidor = [...emPe.values()][0];
  const { porta, host } = configuracao();
  const alvo = servidor
    ? `http://localhost:${servidor.porta}`
    : `http://${host === '0.0.0.0' ? 'localhost' : host}:${porta}`;
  await vscode.env.openExternal(vscode.Uri.parse(alvo));
}

/** Chamado ao desligar a extensão: não deixar processo órfão. */
export function pararTudo() {
  for (const servidor of emPe.values()) servidor.terminal.dispose();
  emPe.clear();
}
