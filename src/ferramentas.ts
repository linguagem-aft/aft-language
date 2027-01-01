/**
 * As ferramentas da Aft no painel lateral.
 *
 * Elas já existiam — todas — mas só na paleta de comandos, atrás de
 * `Cmd+Shift+P` e do nome exato. Quem não sabe que `aft big-o`
 * existe nunca vai procurá-lo pelo nome; um painel com a lista visível
 * é como se descobre que a linguagem tem análise de complexidade.
 *
 * A árvore é ESTÁTICA de propósito: nada aqui consulta o disco nem
 * roda processo ao abrir. Um painel que trava enquanto o editor
 * carrega é pior que um painel ausente.
 */

import * as vscode from 'vscode';

interface Ferramenta {
  titulo: string;
  descricao: string;
  comando: string;
  icone: string;
  /** Só faz sentido com um arquivo .aft aberto. */
  precisaDeArquivo?: boolean;
}

interface Grupo {
  titulo: string;
  icone: string;
  itens: Ferramenta[];
}

const GRUPOS: Grupo[] = [
  {
    titulo: 'Executar',
    icone: 'play',
    itens: [
      { titulo: 'Rodar', descricao: 'no terminal', comando: 'aft.rodar', icone: 'play', precisaDeArquivo: true },
      { titulo: 'Rodar e medir', descricao: '--time', comando: 'aft.rodarComTempo', icone: 'watch', precisaDeArquivo: true },
      { titulo: 'Rodar com --debug', descricao: 'tokens, AST, traceback', comando: 'aft.rodarDepurando', icone: 'debug-alt', precisaDeArquivo: true },
      { titulo: 'Medir repetido', descricao: 'média, mediana, p95', comando: 'aft.medirRepetido', icone: 'graph-line', precisaDeArquivo: true },
      { titulo: 'REPL', descricao: 'console interativo', comando: 'aft.repl', icone: 'terminal' },
      { titulo: 'Depurar', descricao: 'breakpoints, pilha e variáveis', comando: 'aft.depurarNoEditor', icone: 'debug-alt', precisaDeArquivo: true },
      { titulo: 'Depurar no terminal', descricao: 'passo a passo, serve por ssh', comando: 'aft.depurar', icone: 'terminal', precisaDeArquivo: true },
      { titulo: 'Observar', descricao: 'reexecuta ao salvar', comando: 'aft.observarArquivo', icone: 'eye', precisaDeArquivo: true },
      { titulo: 'Avaliar', descricao: 'uma expressão', comando: 'aft.avaliar', icone: 'symbol-operator' },
      { titulo: 'Rodar a seleção', descricao: 'só o trecho', comando: 'aft.rodarSelecao', icone: 'play', precisaDeArquivo: true },
      { titulo: 'Scripts…', descricao: 'do aft.toml', comando: 'aft.rodarScript', icone: 'list-selection' },
    ],
  },
  {
    titulo: 'Qualidade',
    icone: 'checklist',
    itens: [
      { titulo: 'Verificar', descricao: 'análise estática', comando: 'aft.verificar', icone: 'search-fuzzy', precisaDeArquivo: true },
      { titulo: 'Formatar', descricao: 'aft fmt', comando: 'aft.formatar', icone: 'symbol-color', precisaDeArquivo: true },
      { titulo: 'Testes deste arquivo', descricao: 'aft test', comando: 'aft.testar', icone: 'beaker', precisaDeArquivo: true },
      { titulo: 'Testes do projeto…', descricao: 'paralelo, falhas, lentos', comando: 'aft.testarProjeto', icone: 'beaker' },
      { titulo: 'Segurança do arquivo', descricao: 'segredo e risco', comando: 'aft.seguranca', icone: 'shield', precisaDeArquivo: true },
      { titulo: 'Segurança do projeto', descricao: 'a pasta inteira', comando: 'aft.segurancaProjeto', icone: 'shield' },
      { titulo: 'Métricas de objetos', descricao: 'cheiros de SOLID', comando: 'aft.oop', icone: 'symbol-class' },
      { titulo: 'Isto quebra quem usa?', descricao: 'contra o último commit', comando: 'aft.mudancaQuebra', icone: 'git-compare', precisaDeArquivo: true },
      { titulo: 'Crucible', descricao: 'o framework de testes', comando: 'aft.crucible', icone: 'beaker', precisaDeArquivo: true },
      { titulo: 'Lint', descricao: 'estilo e higiene', comando: 'aft.lint', icone: 'checklist', precisaDeArquivo: true },
      { titulo: 'Corrigir', descricao: 'o que dá para corrigir', comando: 'aft.corrigir', icone: 'wand', precisaDeArquivo: true },
      { titulo: 'Gerar doc', descricao: 'dos comentários', comando: 'aft.gerarDoc', icone: 'book', precisaDeArquivo: true },
      { titulo: 'Cobertura', descricao: 'o que os testes NÃO rodaram', comando: 'aft.cobertura', icone: 'shield', precisaDeArquivo: true },
      { titulo: 'Cobertura mínima…', descricao: 'reprova abaixo de N%', comando: 'aft.coberturaMinima', icone: 'verified', precisaDeArquivo: true },
    ],
  },
  {
    titulo: 'Vitrine',
    icone: 'dashboard',
    itens: [
      { titulo: 'Subir (dev)', descricao: 'recarrega ao salvar', comando: 'aft.vitrineDev', icone: 'play-circle', precisaDeArquivo: true },
      { titulo: 'Por que não sobe?', descricao: 'diagnóstico', comando: 'aft.vitrineDoctor', icone: 'pulse', precisaDeArquivo: true },
    ],
  },
  {
    titulo: 'Telegram',
    icone: 'comment-discussion',
    itens: [
      { titulo: 'Bot…', descricao: 'criar, simular, rodar', comando: 'aft.telegram', icone: 'comment-discussion' },
    ],
  },
  {
    titulo: 'DevOps',
    icone: 'rocket',
    itens: [
      { titulo: 'Gerar artefatos…', descricao: 'Docker, CI, k8s, nginx', comando: 'aft.devops', icone: 'rocket' },
      { titulo: 'O que falta para subir?', descricao: 'devops doctor', comando: 'aft.devopsDoctor', icone: 'checklist' },
      { titulo: 'Onde roda?', descricao: 'navegador, função, placa', comando: 'aft.ondeRoda', icone: 'globe', precisaDeArquivo: true },
      { titulo: 'Empacotar', descricao: 'um arquivo só', comando: 'aft.empacotar', icone: 'archive', precisaDeArquivo: true },
    ],
  },
  {
    titulo: 'Complexidade',
    icone: 'graph',
    itens: [
      { titulo: 'Analisar Big-O', descricao: 'classe por ação', comando: 'aft.complexidade', icone: 'graph', precisaDeArquivo: true },
      { titulo: 'Medir Big-O', descricao: 'o analisado contra o medido', comando: 'aft.bigoMedido', icone: 'pulse', precisaDeArquivo: true },
      { titulo: 'Curvas de Big-O', descricao: 'o desenho que dá escala', comando: 'aft.bigoCurvas', icone: 'graph-line', precisaDeArquivo: false },
      { titulo: 'Tabela de referência', descricao: 'as classes e o que custam', comando: 'aft.escalaBigO', icone: 'list-ordered' },
      { titulo: 'Custo dos imports', descricao: 'o que cada adopt pesa', comando: 'aft.custo', icone: 'package', precisaDeArquivo: true },
      { titulo: 'Perfilar', descricao: 'tempo por ação', comando: 'aft.perfilar', icone: 'dashboard', precisaDeArquivo: true },
      { titulo: 'Medir (bench)', descricao: 'desempenho repetido', comando: 'aft.medirDesempenho', icone: 'watch', precisaDeArquivo: true },
    ],
  },
  {
    titulo: 'Pacotes',
    icone: 'package',
    itens: [
      { titulo: 'Instalar', descricao: 'o aft.toml inteiro', comando: 'aft.instalarPacotes', icone: 'cloud-download', precisaDeArquivo: true },
      { titulo: 'Acrescentar…', descricao: 'um pacote novo', comando: 'aft.acrescentarPacote', icone: 'add', precisaDeArquivo: true },
      { titulo: 'Procurar…', descricao: 'no registro', comando: 'aft.procurarPacote', icone: 'search' },
      { titulo: 'Instalados', descricao: 'o que já está aqui', comando: 'aft.listarPacotes', icone: 'list-flat' },
      { titulo: 'Desatualizados', descricao: 'o que dá para subir', comando: 'aft.pacotesDesatualizados', icone: 'arrow-up' },
      { titulo: 'Árvore', descricao: 'quem depende de quem', comando: 'aft.arvoreDeDependencias', icone: 'type-hierarchy' },
      { titulo: 'Por que está aqui?', descricao: 'a cadeia até ele', comando: 'aft.porQuePacote', icone: 'question' },
      { titulo: 'Conflitos na árvore', descricao: 'vários aft.toml', comando: 'aft.workspace', icone: 'folder-library' },
      { titulo: 'Publicar…', descricao: 'empacotar, assinar, enviar', comando: 'aft.publicarPacote', icone: 'cloud-upload' },
    ],
  },
  {
    titulo: 'Inspecionar',
    icone: 'search',
    itens: [
      { titulo: 'Tokens', descricao: 'o que o lexer viu', comando: 'aft.verTokens', icone: 'symbol-key', precisaDeArquivo: true },
      { titulo: 'Árvore sintática', descricao: 'a AST', comando: 'aft.verAst', icone: 'list-tree', precisaDeArquivo: true },
      { titulo: 'Inventário', descricao: 'ações, blueprints, o mais longo', comando: 'aft.verEstatisticas', icone: 'graph-scatter', precisaDeArquivo: true },
      { titulo: 'Por que isto é assim?', descricao: 'as decisões da linguagem', comando: 'aft.porQue', icone: 'lightbulb' },
      { titulo: 'Exercícios', descricao: 'com correção na hora', comando: 'aft.exercicios', icone: 'mortar-board' },
      { titulo: 'O manual', descricao: 'por assunto ou módulo', comando: 'aft.guia', icone: 'notebook' },
      { titulo: 'IDE no navegador', descricao: 'sem instalar nada', comando: 'aft.abrirIde', icone: 'globe' },
      { titulo: 'Ensinar ao agente de IA', descricao: 'skill e AGENTS.md', comando: 'aft.ensinarAgente', icone: 'hubot' },
      { titulo: 'Como se escreve?', descricao: 'a gramática', comando: 'aft.gramatica', icone: 'book' },
      { titulo: 'Diagrama de classes', descricao: 'em Mermaid', comando: 'aft.oopDiagrama', icone: 'type-hierarchy', precisaDeArquivo: true },
      { titulo: 'Quem adota quem', descricao: 'e os ciclos', comando: 'aft.grafoDeImports', icone: 'references' },
      { titulo: 'Por dentro do compilador…', descricao: 'HIR, MIR, SSA, LIR', comando: 'aft.porDentro', icone: 'circuit-board', precisaDeArquivo: true },
    ],
  },
  {
    titulo: 'Projeto',
    icone: 'folder',
    itens: [
      { titulo: 'Novo projeto…', descricao: 'escolha o modelo', comando: 'aft.novoProjeto', icone: 'new-folder' },
      { titulo: 'Adotar um módulo…', descricao: 'procure pelo que ele faz', comando: 'aft.adotarModulo', icone: 'library', precisaDeArquivo: true },
      { titulo: 'Versões…', descricao: 'atualizar, fixar', comando: 'aft.versoes', icone: 'versions' },
      { titulo: 'Explicar um erro', descricao: 'AFT0601', comando: 'aft.explicarErro', icone: 'question' },
      { titulo: 'Ver o aft.toml', descricao: 'o manifesto', comando: 'aft.infoDoProjeto', icone: 'file-code' },
      { titulo: 'Códigos de erro', descricao: 'todos, com explicação', comando: 'aft.listarErros', icone: 'error' },
      { titulo: 'Limpar', descricao: 'caches e artefatos', comando: 'aft.limpar', icone: 'trash' },
      { titulo: 'Documentação', descricao: 'abre no navegador', comando: 'aft.documentacao', icone: 'book' },
    ],
  },
];

type No = { tipo: 'grupo'; grupo: Grupo } | { tipo: 'ferramenta'; f: Ferramenta };

export class ArvoreDeFerramentas implements vscode.TreeDataProvider<No> {
  private mudou = new vscode.EventEmitter<No | undefined>();
  readonly onDidChangeTreeData = this.mudou.event;

  constructor() {
    // Sem arquivo .aft aberto, as ferramentas que precisam de um ficam
    // apagadas em vez de sumirem: um item que desaparece parece defeito,
    // um item apagado ensina quando ele serve.
    vscode.window.onDidChangeActiveTextEditor(() => this.mudou.fire(undefined));
  }

  private temArquivo(): boolean {
    return vscode.window.activeTextEditor?.document.languageId === 'aft';
  }

  getTreeItem(no: No): vscode.TreeItem {
    if (no.tipo === 'grupo') {
      const item = new vscode.TreeItem(
        no.grupo.titulo,
        vscode.TreeItemCollapsibleState.Expanded,
      );
      item.iconPath = new vscode.ThemeIcon(no.grupo.icone);
      item.contextValue = 'grupo';
      return item;
    }

    const { f } = no;
    const habilitada = !f.precisaDeArquivo || this.temArquivo();
    const item = new vscode.TreeItem(f.titulo, vscode.TreeItemCollapsibleState.None);
    item.description = f.descricao;
    item.iconPath = new vscode.ThemeIcon(f.icone);
    item.contextValue = 'ferramenta';
    item.tooltip = habilitada
      ? `${f.titulo} — ${f.descricao}`
      : `${f.titulo} precisa de um arquivo .aft aberto`;
    if (habilitada) {
      item.command = { command: f.comando, title: f.titulo };
    }
    return item;
  }

  getChildren(no?: No): No[] {
    if (!no) return GRUPOS.map((grupo) => ({ tipo: 'grupo', grupo }));
    if (no.tipo === 'grupo') {
      return no.grupo.itens.map((f) => ({ tipo: 'ferramenta', f }));
    }
    return [];
  }
}
