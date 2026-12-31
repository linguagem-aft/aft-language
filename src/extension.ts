/**
 * Aft no VS Code.
 *
 * A extensão não reimplementa nada da linguagem: ela chama a CLI e
 * desenha o resultado. Isso é o que garante que o sublinhado no editor,
 * a saída do terminal e o que quebra o CI sejam sempre a mesma coisa.
 *
 * O que ela acrescenta é o que só faz sentido dentro do editor:
 * complexidade acima de cada ação, custo ao lado de cada import, um
 * botão para rodar, e o painel de conexões.
 */

import * as vscode from 'vscode';
import { anotar } from './custo';
import { ArvoreDeConexoes, Item } from './conexoes';
import { ArvoreDeFerramentas } from './ferramentas';
import { LenteDeComplexidade, acoesDe, explicar } from './complexidade';
import { abrirCurvas, medirComplexidade } from './bigo';
import { criarProjeto } from './projetos';
import { ambienteExtra, esquecerExecutavel, exigirExecutavel, raizDe, rodar } from './aft';
import { Verificador } from './diagnosticos';
import * as depuracao from './depuracao';
import { iniciarServidor, reiniciarServidor, servidorAtivo } from './servidor';
import * as cmd from './comandos';
import {
  formatarTempo,
  medirRepetido,
  obterCanal,
  rodarEMostrarTempo,
  rodarNoTerminal,
} from './executar';
import { converterArquivo, converterPasta, converterSelecao }
  from './converter';
import { prepararIndicador, pararTudo, servidorAbrirNavegador,
         servidorIniciar, servidorParar, servidorReiniciar }
  from './kiln';
import { abrirMenu, Barra } from './barra';
import * as testes from './testes';
import * as aprender from './aprender';
import * as av from './avancado';
import * as completar from './completar';
import * as seg from './seguranca';
import * as tarefas from './tarefas';
import * as estudar from './estudar';

let barra: Barra;

export function activate(contexto: vscode.ExtensionContext) {
  const saida = vscode.window.createOutputChannel('Aft');
  contexto.subscriptions.push(saida);

  // A depuração no painel do editor. O adaptador é `aft dap`:
  // aqui não há lógica de depuração nenhuma.
  depuracao.registrar(contexto);

  const verificador = new Verificador(contexto);
  const lente = new LenteDeComplexidade();
  const conexoes = new ArvoreDeConexoes(contexto);

  // O servidor de linguagem assume os diagnósticos: ele analisa a cada
  // tecla, e o Verificador só ao salvar. Com os dois ligados, o mesmo
  // erro apareceria duas vezes no painel de problemas — e um deles
  // ficaria desatualizado, que é pior que não estar lá.
  const subir = iniciarServidor(contexto, saida);
  subir.then((subiu) => {
    if (subiu) {
      verificador.desligar();
    } else {
      saida.appendLine('sem servidor: os erros vêm do check ao salvar');
    }
  });

  // ── barra de status ──
  //
  // Antes havia um botão de rodar, e mais nada. Os 60 comandos viviam
  // na paleta — e a paleta só serve a quem já sabe que o comando
  // existe. Agora ela responde cinco perguntas que se fazem o tempo
  // todo: qual interpretador, o arquivo está limpo, a ação do cursor
  // custa quanto, rodar, e os testes passam.
  barra = new Barra(contexto);
  contexto.subscriptions.push(barra);
  barra.atualizar();

  // ── os testes no painel do editor ──
  //
  // O `aft test` já era bom; o que faltava era ele aparecer onde
  // se olha, com o triângulo ao lado de cada `trial`.
  testes.registrar(contexto, (passaram, total) =>
    barra.contarTestes(passaram, total));

  tarefas.registrar(contexto);
  seg.registrar(contexto);
  completar.registrar(contexto);

  // ── comandos ──
  const comandos: [string, (...a: any[]) => any][] = [
    ['aft.reiniciarServidor', () => reiniciarServidor(contexto, saida)],

    // Os que faltavam entre a CLI e o editor. Descobrir um comando de
    // CLI exige ler '--help', e ler '--help' exige já suspeitar que ele
    // existe — a paleta é onde se descobre.
    ['aft.verTokens', cmd.verTokens],
    ['aft.verAst', cmd.verAst],
    ['aft.verEstatisticas', cmd.verEstatisticas],
    ['aft.perfilar', cmd.perfilar],
    ['aft.porQue', cmd.porQue],
    ['aft.lint', cmd.lint],
    ['aft.corrigir', cmd.corrigir],
    ['aft.gerarDoc', cmd.gerarDoc],
    ['aft.crucible', cmd.crucible],
    ['aft.depurarNoEditor', cmd.depurarNoEditor],
    ['aft.depurar', cmd.depurar],
    ['aft.avaliar', cmd.avaliar],
    ['aft.medirDesempenho', cmd.medirDesempenho],
    ['aft.observarArquivo', cmd.observarArquivo],
    ['aft.instalarPacotes', cmd.instalarPacotes],
    ['aft.acrescentarPacote', cmd.acrescentarPacote],
    ['aft.procurarPacote', cmd.procurarPacote],
    ['aft.listarPacotes', cmd.listarPacotes],
    ['aft.pacotesDesatualizados', cmd.pacotesDesatualizados],
    ['aft.arvoreDeDependencias', cmd.arvoreDeDependencias],
    ['aft.infoDoProjeto', cmd.infoDoProjeto],
    ['aft.limpar', cmd.limpar],
    ['aft.listarErros', cmd.listarErros],
    ['aft.rodar', () => comEditor((d) => rodarNoTerminal(d))],
    ['aft.rodarComTempo', () => comEditor((d) => rodarEMostrarTempo(d))],
    ['aft.rodarDepurando', () => comEditor((d) => rodarNoTerminal(d, ['--debug']))],
    ['aft.medirRepetido', () => comEditor((d) => medirRepetido(d))],
    ['aft.verificar', () => comEditor((d) => verificador.verificar(d))],
    ['aft.formatar', () => comEditor(formatar)],
    ['aft.testar', () => comEditor((d) => rodarNoTerminal(d, ['test']))],
    ['aft.complexidade', () => comEditor(mostrarComplexidade)],
    ['aft.explicarComplexidade', (a) => explicar(a)],
    ['aft.escalaBigO', mostrarEscala],
    ['aft.custo', () => anotar(vscode.window.activeTextEditor)],
    ['aft.novoProjeto', criarProjeto],
    ['aft.repl', abrirRepl],
    ['aft.explicarErro', explicarErro],
    ['aft.conexoes.adicionar', () => conexoes.adicionar()],
    ['aft.conexoes.atualizar', () => conexoes.atualizar()],
    ['aft.conexoes.remover', (i: Item) => conexoes.remover(i)],
    ['aft.conexoes.testar', (i: Item) => i.conexao && conexoes.testar(i.conexao)],
    ['aft.conexoes.inserir', (i: Item) => conexoes.inserirCodigo(i)],
    ['aft.cobertura', cmd.cobertura],
    ['aft.coberturaMinima', cmd.coberturaMinima],
    ['aft.vitrineDev', cmd.vitrineDev],
    ['aft.vitrineDoctor', cmd.vitrineDoctor],
    ['aft.devops', cmd.devops],
    ['aft.devopsDoctor', cmd.devopsDoctor],
    ['aft.bigoMedido', medirComplexidade],
    ['aft.bigoCurvas', abrirCurvas],
    ['aft.menu', abrirMenu],
    ['aft.documentacao', () =>
      vscode.env.openExternal(
        vscode.Uri.parse('https://aft-lang.com.br/docs'))],
    // ── aprender: o passo seguinte ao hover ──
    ['aft.abrirDocDoSimbolo', aprender.abrirDocDoSimbolo],
    ['aft.palavrasReservadas', aprender.palavrasReservadas],
    ['aft.temaDeCores', aprender.temaDeCores],
    ['aft.idioma', aprender.idioma],
    // ── converter de outra linguagem ──
    ['aft.converterArquivo', converterArquivo],
    ['aft.converterSelecao', converterSelecao],
    ['aft.converterPasta', converterPasta],
    // ── o servidor ──
    ['aft.servidorIniciar', servidorIniciar],
    ['aft.servidorParar', () => servidorParar()],
    ['aft.servidorReiniciar', servidorReiniciar],
    ['aft.servidorAbrir', servidorAbrirNavegador],
    // ── projeto, segurança e publicação ──
    ['aft.adotarModulo', completar.adotarModulo],
    ['aft.rodarSelecao', av.rodarSelecao],
    ['aft.rodarScript', tarefas.rodarScript],
    ['aft.testarProjeto', av.testarProjeto],
    ['aft.seguranca', seg.segurancaDoArquivo],
    ['aft.segurancaProjeto', seg.segurancaDoProjeto],
    ['aft.oop', av.metricasOop],
    ['aft.oopDiagrama', av.diagramaDeClasses],
    ['aft.mudancaQuebra', av.mudancaQuebra],
    ['aft.ondeRoda', av.ondeRoda],
    ['aft.porDentro', av.porDentro],
    ['aft.grafoDeImports', av.grafoDeImports],
    ['aft.workspace', av.pacotesDaArvore],
    ['aft.gramatica', av.consultarGramatica],
    ['aft.telegram', av.telegram],
    ['aft.versoes', av.versoes],
    ['aft.publicarPacote', av.publicarPacote],
    ['aft.porQuePacote', av.porQuePacote],
    ['aft.empacotar', av.empacotarPrograma],
    ['aft.novidades', av.novidades],
    // ── estudar e praticar ──
    ['aft.guia', estudar.guia],
    ['aft.abrirIde', estudar.abrirIde],
    ['aft.exercicios', estudar.exercicios],
    ['aft.conferirExercicio', estudar.conferirExercicio],
    ['aft.ensinarAgente', estudar.ensinarAgente],
  ];
  for (const [nome, fn] of comandos) {
    contexto.subscriptions.push(vscode.commands.registerCommand(nome, fn));
  }

  // ── análise contínua ──
  contexto.subscriptions.push(
    vscode.languages.registerCodeLensProvider(
      { language: 'aft' },
      lente,
    ),
    vscode.languages.registerCodeLensProvider(
      { language: 'aft', pattern: '**/praticar/*.aft' },
      new estudar.LenteDeExercicio(),
    ),
    vscode.languages.registerHoverProvider({ language: 'aft' }, {
      provideHover: (documento, posicao) => hoverDeComplexidade(documento, posicao),
    }),
    vscode.window.registerTreeDataProvider('aftFerramentas',
                                            new ArvoreDeFerramentas()),
    vscode.window.registerTreeDataProvider('aftConexoes', conexoes),

    vscode.workspace.onDidSaveTextDocument((d) => {
      verificador.agendar(d, 0);
      lente.atualizar();
      if (vscode.window.activeTextEditor?.document === d) {
        void anotar(vscode.window.activeTextEditor);
      }
    }),
    vscode.workspace.onDidChangeTextDocument((e) =>
      verificador.agendar(e.document)),
    vscode.workspace.onDidCloseTextDocument((d) => verificador.limpar(d)),
    vscode.window.onDidChangeActiveTextEditor((e) => {
      barra.atualizar();
      if (e) {
        verificador.agendar(e.document, 0);
        void anotar(e);
      }
    }),
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('aft.caminho')) esquecerExecutavel();
      lente.atualizar();
      void anotar(vscode.window.activeTextEditor);
    }),
  );

  // Analisa o que já está aberto: sem isto, o primeiro arquivo da
  // sessão fica sem sublinhado até alguém digitar nele.
  if (vscode.window.activeTextEditor) {
    verificador.agendar(vscode.window.activeTextEditor.document, 0);
    void anotar(vscode.window.activeTextEditor);
  }

  prepararIndicador(contexto);

  void avisarSeFaltaOExecutavel();
}

export function deactivate() {
  pararTudo();
}

// ─────────────────────────────────────────────────────────────

function comEditor(acao: (d: vscode.TextDocument) => any) {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== 'aft') {
    vscode.window.showInformationMessage('Abra um arquivo .aft primeiro.');
    return;
  }
  return acao(editor.document);
}

async function avisarSeFaltaOExecutavel() {
  // Só avisa se houver um .aft aberto: quem instalou a extensão e ainda
  // não usou a linguagem não precisa de um popup.
  if (vscode.window.activeTextEditor?.document.languageId !== 'aft') return;
  await exigirExecutavel();
}

async function formatar(documento: vscode.TextDocument) {
  // Com o servidor de pé, quem formata é o editor: o Ctrl+Z desfaz, e o
  // cursor não pula. Reescrever o arquivo no disco perdia os dois.
  if (servidorAtivo()) {
    await vscode.window.showTextDocument(documento);
    await vscode.commands.executeCommand('editor.action.formatDocument');
    return;
  }
  const exe = await exigirExecutavel();
  if (!exe) return;
  await documento.save();
  await rodar(exe, ['fmt', documento.uri.fsPath], 20000, raizDe(documento));
  vscode.window.setStatusBarMessage('Aft: formatado', 3000);
}

async function abrirRepl() {
  const exe = await exigirExecutavel();
  if (!exe) return;
  const t = vscode.window.createTerminal({
    name: 'Aft REPL',
    shellPath: exe,
    shellArgs: ['repl'],
    env: ambienteExtra(),
    iconPath: new vscode.ThemeIcon('terminal'),
  });
  t.show();
}

async function mostrarComplexidade(documento: vscode.TextDocument) {
  const exe = await exigirExecutavel();
  if (!exe) return;
  await documento.save();

  const saida = obterCanal();
  saida.show(true);
  const { saida: texto } = await rodar(
    exe,
    ['big-o', documento.uri.fsPath, '-v', '--no-color'],
    30000,
    raizDe(documento),
  );
  saida.appendLine('');
  saida.appendLine(texto.trimEnd());
}

async function mostrarEscala() {
  const exe = await exigirExecutavel();
  if (!exe) return;
  const saida = obterCanal();
  saida.show(true);
  const { saida: texto } = await rodar(exe, ['big-o', '--escala', '--no-color']);
  saida.appendLine(texto.trimEnd());
}

/** O código do erro sob o cursor, explicado. */
async function explicarErro() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return;

  const selecionado = editor.document.getText(editor.selection).trim();
  const codigo =
    /^AFT\d{4}$/i.test(selecionado)
      ? selecionado
      : await vscode.window.showInputBox({
          title: 'Código do erro',
          placeHolder: 'AFT0601, ou o nome da classe (KeyError)',
        });
  if (!codigo) return;

  const exe = await exigirExecutavel();
  if (!exe) return;

  const saida = obterCanal();
  saida.show(true);
  const { saida: texto } = await rodar(exe, ['explain', codigo, '--no-color']);
  saida.appendLine(texto.trimEnd());
}

/** O hover mostra o porquê da complexidade da ação sob o cursor. */
function hoverDeComplexidade(
  documento: vscode.TextDocument,
  posicao: vscode.Position,
): vscode.Hover | undefined {
  const acoes = acoesDe(documento.uri);
  const acao = acoes.find((a) => a.linha - 1 === posicao.line);
  if (!acao) return undefined;

  const md = new vscode.MarkdownString();
  md.appendMarkdown(`**${acao.tempo.notacao}** de tempo — ${acao.tempo.nome}\n\n`);
  md.appendMarkdown(`**${acao.espaco.notacao}** de espaço\n\n`);
  if (acao.tempo.motivos.length) {
    acao.tempo.motivos.forEach((m) => md.appendMarkdown(`- ${m}\n`));
  }
  for (const aviso of acao.avisos) {
    md.appendMarkdown(`\n⚠ **${aviso.texto}**\n\n${aviso.sugestao}\n`);
  }
  return new vscode.Hover(md);
}
