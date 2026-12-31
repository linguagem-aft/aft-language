/**
 * Estudar e praticar sem sair do editor.
 *
 * O manual, os exercícios e a correção já vêm com a linguagem ('aft guia'
 * e 'aft praticar'). Aqui eles só ganham onde aparecer: o texto num
 * documento que se lê e se procura, e o exercício aberto para escrever.
 */

import * as path from 'path';
import * as vscode from 'vscode';

import { exigirExecutavel, rodar } from './aft';
import { exigirRaiz } from './tarefas';

const IDE = 'https://aft-lang.com.br/ide';

interface Exercicio {
  nome: string;
  tema: string;
  titulo: string;
  enunciado: string;
  feito: boolean;
}

async function ler(args: string[], cwd?: string): Promise<string | null> {
  const exe = await exigirExecutavel();
  if (!exe) return null;
  try {
    const { saida, erro, codigo } = await rodar(exe, args, 30000, cwd, { NO_COLOR: '1' });
    if (codigo === 0) return saida;
    // Uma linguagem mais velha que a extensão não tem estes comandos.
    const motivo = (erro || saida).split('\n').map((l) => l.trim()).find(Boolean);
    const escolha = await vscode.window.showWarningMessage(
      `Aft: ${motivo ?? 'o comando falhou'}`, 'Atualizar a linguagem');
    if (escolha) await vscode.commands.executeCommand('aft.versoes');
  } catch (e) {
    vscode.window.showErrorMessage(`Aft: ${(e as Error).message}`);
  }
  return null;
}

/** O manual, por assunto ou por módulo. */
export async function guia(): Promise<void> {
  const cru = await ler(['guia', 'list', '--json']);
  if (cru === null) return;
  let topicos: Record<string, string>;
  try {
    topicos = JSON.parse(cru);
  } catch {
    return;
  }
  const itens: (vscode.QuickPickItem & { pedido?: string })[] =
    Object.entries(topicos).map(([nome, o]) => ({ label: nome, description: o, pedido: nome }));
  itens.push({ label: '$(library) Um módulo da biblioteca…', description: 'Arcane.IO, Kiln, Forge…' });

  const escolha = await vscode.window.showQuickPick(itens, {
    title: 'O manual da Aft', placeHolder: 'Sobre o quê?', matchOnDescription: true });
  if (!escolha) return;
  const pedido = escolha.pedido ?? await vscode.window.showInputBox({
    title: 'Qual módulo?', placeHolder: 'Arcane.IO',
    validateInput: (v) => (/^[A-Za-z][\w.]*$/.test(v.trim()) ? null : 'o nome do módulo') });
  if (!pedido) return;

  const texto = await ler(['guia', pedido.trim()]);
  if (texto === null) return;
  const doc = await vscode.workspace.openTextDocument({ content: texto, language: 'markdown' });
  await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
  await vscode.commands.executeCommand('markdown.showPreview', doc.uri).then(undefined, () => undefined);
}

/** Escolher um exercício, abrir o arquivo dele e poder conferir. */
export async function exercicios(): Promise<void> {
  const raiz = exigirRaiz();
  if (!raiz) return;
  const cru = await ler(['praticar', '--json'], raiz);
  if (cru === null) return;
  let lista: Exercicio[];
  try {
    lista = JSON.parse(cru);
  } catch {
    return;
  }

  const itens: (vscode.QuickPickItem & { e?: Exercicio })[] = [];
  let tema = '';
  for (const e of lista) {
    if (e.tema !== tema) {
      tema = e.tema;
      itens.push({ label: tema, kind: vscode.QuickPickItemKind.Separator });
    }
    itens.push({ label: `${e.feito ? '$(pass-filled)' : '$(circle-large-outline)'} ${e.titulo}`,
      description: e.nome.split('_')[0], detail: e.enunciado, e });
  }
  const feitos = lista.filter((e) => e.feito).length;
  const escolha = await vscode.window.showQuickPick(itens, {
    title: `Exercícios: ${feitos} de ${lista.length} resolvidos`,
    placeHolder: 'Procure por assunto, número ou palavra do enunciado',
    matchOnDescription: true, matchOnDetail: true });
  if (!escolha?.e) return;

  const { nome } = escolha.e;
  if ((await ler(['praticar', nome], raiz)) === null) return;
  const arquivo = vscode.Uri.file(path.join(raiz, 'praticar', `${nome}.aft`));
  await vscode.window.showTextDocument(arquivo);
}

/** O exercício que este arquivo é, ou null. */
export function exercicioDe(documento: vscode.TextDocument): string | null {
  const m = /^(\d{3}_\w+)\.aft$/.exec(path.basename(documento.uri.fsPath));
  return m && path.basename(path.dirname(documento.uri.fsPath)) === 'praticar' ? m[1] : null;
}

/** Roda a correção do exercício aberto. */
export async function conferirExercicio(): Promise<void> {
  const doc = vscode.window.activeTextEditor?.document;
  const nome = doc && exercicioDe(doc);
  if (!doc || !nome) {
    vscode.window.showInformationMessage('Abra um exercício primeiro: "Aft: Exercícios".');
    return;
  }
  await doc.save();
  const exe = await exigirExecutavel();
  if (!exe) return;
  const raiz = path.dirname(path.dirname(doc.uri.fsPath));
  const { saida, erro, codigo } = await rodar(
    exe, ['praticar', '--conferir', nome], 45000, raiz, { NO_COLOR: '1' });
  if (codigo === 0) {
    const escolha = await vscode.window.showInformationMessage('Certo! Exercício resolvido.', 'Outro exercício');
    if (escolha) await exercicios();
    return;
  }
  const linhas = (saida + erro).split('\n').map((l) => l.trim());
  const motivo = linhas.find((l) => /^(erro|error)\[/.test(l)) ?? linhas.find((l) => l && !l.startsWith('✗'));
  const escolha = await vscode.window.showWarningMessage(
    `Ainda não. ${motivo ?? ''}`, 'Ver uma resposta');
  if (!escolha) return;
  const resposta = await ler(['praticar', '--resposta', nome], raiz);
  if (resposta === null) return;
  const outro = await vscode.workspace.openTextDocument({ content: resposta, language: 'aft' });
  await vscode.window.showTextDocument(outro, { viewColumn: vscode.ViewColumn.Beside, preview: true });
}

/** "Conferir" em cima do arquivo de exercício. */
export class LenteDeExercicio implements vscode.CodeLensProvider {
  provideCodeLenses(documento: vscode.TextDocument): vscode.CodeLens[] {
    if (!exercicioDe(documento)) return [];
    const topo = new vscode.Range(0, 0, 0, 0);
    return [
      new vscode.CodeLens(topo, { title: '$(check) Conferir', command: 'aft.conferirExercicio' }),
      new vscode.CodeLens(topo, { title: 'Outro exercício', command: 'aft.exercicios' }),
    ];
  }
}

export async function abrirIde(): Promise<void> {
  await vscode.env.openExternal(vscode.Uri.parse(IDE));
}

/** A skill e o AGENTS.md no projeto, para o agente de IA escrever Aft de verdade. */
export async function ensinarAgente(): Promise<void> {
  const raiz = exigirRaiz();
  if (!raiz) return;
  const saida = await ler(['guia', '--instalar'], raiz);
  if (saida === null) return;
  const escolha = await vscode.window.showInformationMessage(
    'O projeto agora tem o manual em .claude/skills/aft e um AGENTS.md.', 'Abrir o AGENTS.md');
  if (escolha) await vscode.window.showTextDocument(vscode.Uri.file(path.join(raiz, 'AGENTS.md')));
}
