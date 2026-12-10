#!/usr/bin/env node
import { createCliRenderer, BoxRenderable, TextRenderable } from '@opentui/core';
import { execFileSync } from 'child_process';
import { join, dirname } from 'path';
import { existsSync } from 'fs';
import { fileURLToPath } from 'url';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const CLI_PATH = join(__dirname, '..', '..', 'dist', 'cli.js');

interface Command {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: 'core' | 'genome' | 'config' | 'info';
}

const COMMANDS: Command[] = [
  { id: 'init', name: 'Initialize', description: 'Initialize Whaleum in a project directory', icon: '🚀', category: 'core' },
  { id: 'inspect', name: 'Inspect', description: 'Show project structure, inventory, and genome summary', icon: '🔍', category: 'core' },
  { id: 'status', name: 'Status', description: 'Show index state, database health, and recent events', icon: '📊', category: 'core' },
  { id: 'doctor', name: 'Doctor', description: 'Diagnose environment, configuration, and database', icon: '🏥', category: 'core' },
  { id: 'map', name: 'Map', description: 'Project structure, language breakdown, genome index', icon: '🗺️', category: 'genome' },
  { id: 'symbols', name: 'Symbols', description: 'Symbol index summary and language breakdown', icon: '🔤', category: 'genome' },
  { id: 'dependencies', name: 'Dependencies', description: 'Dependency graph summary and language breakdown', icon: '🔗', category: 'genome' },
  { id: 'index', name: 'Index', description: 'Incrementally update genome index (changed files)', icon: '⚡', category: 'genome' },
  { id: 'reindex', name: 'Reindex', description: 'Fully rebuild genome index from scratch', icon: '🔄', category: 'genome' },
  { id: 'config:show', name: 'Config Show', description: 'Show effective project and user configuration', icon: '⚙️', category: 'config' },
  { id: 'config:validate', name: 'Config Validate', description: 'Validate project configuration against schema', icon: '✅', category: 'config' },
  { id: 'config:edit', name: 'Config Edit', description: 'Open configuration in editor', icon: '✏️', category: 'config' },
  { id: 'config:reset', name: 'Config Reset', description: 'Reset configuration to defaults', icon: '🔄', category: 'config' },
  { id: 'version', name: 'Version', description: 'Print Whaleum, Node.js, and runtime info', icon: '📋', category: 'info' },
  { id: 'help', name: 'Help', description: 'Show help for commands', icon: '❓', category: 'info' },
];

interface ProjectInfo {
  name: string;
  id: string;
  root: string;
  lastScan: string | null;
  symbols: number;
  dependencies: number;
  parsedFiles: number;
  failedFiles: number;
}

const CATEGORY_COLORS = {
  core: '#00d4aa',
  genome: '#7c4dff',
  config: '#ffb300',
  info: '#29b6f6',
};

const CATEGORY_LABELS = {
  core: 'CORE',
  genome: 'GENOME',
  config: 'CONFIG',
  info: 'INFO',
};

const BG_DARK = '#0f172a';
const BG_PANEL = '#1e293b';
const FG_PRIMARY = '#f8fafc';
const FG_SECONDARY = '#94a3b8';
const FG_MUTED = '#64748b';

function findProjectRoot(start: string): string | null {
  let current = start;
  while (current !== '/') {
    try {
      if (existsSync(join(current, '.whaleum', 'config.json'))) {
        return current;
      }
    } catch {}
    current = dirname(current);
  }
  return null;
}

function getProjectInfo(root: string): ProjectInfo | null {
  try {
    const result = execFileSync(process.execPath, [CLI_PATH, 'status', '--root', root, '--json'], {
      encoding: 'utf8',
      timeout: 10000,
    });
    const parsed = JSON.parse(result);
    if (parsed.ok && parsed.data) {
      const d = parsed.data;
      return {
        name: d.project.name,
        id: d.project.id,
        root: d.project.root,
        lastScan: d.project.lastScanAt,
        symbols: d.genome?.symbols || 0,
        dependencies: d.genome?.dependencies?.total || 0,
        parsedFiles: d.genome?.parseStatus?.parsed || 0,
        failedFiles: d.genome?.parseStatus?.failed || 0,
      };
    }
  } catch {}
  return null;
}

function runCommand(commandId: string, projectRoot: string): string {
  try {
    const cmd = COMMANDS.find(c => c.id === commandId);
    if (!cmd) return 'Command not found';

    const args = [CLI_PATH];
    if (commandId.includes(':')) {
      const [parent, sub] = commandId.split(':');
      args.push(parent, sub);
    } else {
      args.push(commandId);
    }
    args.push('--root', projectRoot, '--json');

    const result = execFileSync(process.execPath, args, {
      encoding: 'utf8',
      timeout: 60000,
      maxBuffer: 10 * 1024 * 1024,
    });

    try {
      const parsed = JSON.parse(result);
      if (parsed.ok) {
        return formatOutput(parsed.data, commandId);
      } else {
        return `Error: ${parsed.error?.message || 'Unknown error'}`;
      }
    } catch {
      return result;
    }
  } catch (err: any) {
    return `Failed to run command: ${err.message}`;
  }
}

function formatOutput(data: any, commandId: string): string {
  const lines: string[] = [];
  
  if (commandId === 'init' || commandId === 'index' || commandId === 'reindex') {
    if (data.genome) {
      lines.push(`✅ Genome indexing complete`);
      lines.push(`Mode: ${data.genome.mode}`);
      lines.push(`Files parsed: ${data.genome.filesParsed}`);
      lines.push(`Files unchanged: ${data.genome.filesUnchanged}`);
      lines.push(`Symbols indexed: ${data.genome.symbolsIndexed}`);
      lines.push(`Dependencies indexed: ${data.genome.dependenciesIndexed}`);
      lines.push(`Duration: ${data.genome.durationMs}ms`);
      if (data.genome.languages.length > 0) {
        lines.push('\nBy language:');
        data.genome.languages.forEach((lang: any) => {
          lines.push(`  ${lang.name}: ${lang.parsed} parsed, ${lang.symbols} symbols, ${lang.dependencies} deps`);
        });
      }
      if (data.genome.warnings.length > 0) {
        lines.push('\nWarnings:');
        data.genome.warnings.forEach((w: string) => lines.push(`  ⚠ ${w}`));
      }
    }
    if (data.genomeWarning) lines.push(`\n⚠ ${data.genomeWarning}`);
    return lines.join('\n');
  }

  if (commandId === 'inspect' || commandId === 'map' || commandId === 'symbols' || commandId === 'dependencies') {
    if (data.genome) {
      lines.push(`📊 Genome Summary`);
      lines.push(`Symbols: ${data.genome.symbolsTotal}`);
      lines.push(`Dependencies: ${data.genome.dependenciesTotal}`);
      lines.push(`Parsed: ${data.genome.parseStatus.parsed} | Unsupported: ${data.genome.parseStatus.unsupported} | Failed: ${data.genome.parseStatus.failed}`);
      if (data.genome.languages.length > 0) {
        lines.push('\nBy language:');
        data.genome.languages.forEach((lang: any) => {
          if (lang.files > 0) {
            lines.push(`  ${lang.name}: ${lang.files} files, ${lang.parsed} parsed, ${lang.symbols} symbols, ${lang.dependencies} deps`);
          }
        });
      }
    }
    if (data.analysis?.limitations?.length > 0) {
      lines.push('\nLimitations:');
      data.analysis.limitations.forEach((l: string) => lines.push(`  • ${l}`));
    }
    return lines.join('\n');
  }

  if (commandId === 'status') {
    if (data.genome) {
      lines.push(`📊 Genome Status`);
      lines.push(`Symbols: ${data.genome.symbols}`);
      lines.push(`Dependencies: ${data.genome.dependencies.total} (${data.genome.dependencies.resolved} resolved, ${data.genome.dependencies.unresolved} unresolved, ${data.genome.dependencies.external} external, ${data.genome.dependencies.builtin} builtin)`);
      lines.push(`Parse status: ${data.genome.parseStatus.parsed} parsed, ${data.genome.parseStatus.unsupported} unsupported, ${data.genome.parseStatus.failed} failed`);
    }
    if (data.warnings?.length > 0) {
      lines.push('\nWarnings:');
      data.warnings.forEach((w: string) => lines.push(`  ⚠ ${w}`));
    }
    return lines.join('\n');
  }

  if (commandId === 'doctor') {
    lines.push(data.healthy ? '✅ All checks passed' : '❌ Some checks failed');
    lines.push(`\nSummary: ${data.summary.pass} passed, ${data.summary.warn} warnings, ${data.summary.fail} failed, ${data.summary.info} info`);
    lines.push('\nChecks:');
    data.checks.forEach((check: any) => {
      const icon = check.status === 'pass' ? '✅' : check.status === 'warn' ? '⚠️' : check.status === 'fail' ? '❌' : 'ℹ️';
      lines.push(`  ${icon} ${check.label}: ${check.message}`);
    });
    return lines.join('\n');
  }

  if (commandId === 'config:show') {
    lines.push(`⚙️ Configuration`);
    lines.push(`Project: ${data.config.name} (${data.config.projectId})`);
    lines.push(`Config path: ${data.configPath}`);
    return lines.join('\n');
  }

  if (commandId === 'version') {
    lines.push(`📋 Version Info`);
    lines.push(`Whaleum: ${data.whaleum}`);
    lines.push(`Node.js: ${data.node}`);
    lines.push(`Platform: ${data.platform}`);
    lines.push(`SQLite: ${data.sqlite}`);
    return lines.join('\n');
  }

  if (commandId === 'help') {
    return data;
  }

  return JSON.stringify(data, null, 2);
}

async function main() {
  const projectRoot = findProjectRoot(process.cwd()) || process.cwd();
  const projectInfo = getProjectInfo(projectRoot);

  const renderer = await createCliRenderer({
    exitOnCtrlC: true,
    backgroundColor: BG_DARK,
  });

  let selectedIndex = 0;
  let outputContent = 'Press Enter to run selected command\n↑/↓ to navigate | q to quit | h for help';

  // Create UI components
  const rootBox = new BoxRenderable(renderer, {
    width: '100%',
    height: '100%',
    backgroundColor: BG_DARK,
    flexDirection: 'row',
  });

  // Sidebar
  const sidebar = new BoxRenderable(renderer, {
    width: 42,
    height: '100%',
    backgroundColor: BG_PANEL,
    flexDirection: 'column',
    padding: 1,
    gap: 1,
  });

  // Header
  const header = new BoxRenderable(renderer, {
    width: '100%',
    height: 3,
    backgroundColor: BG_PANEL,
    padding: 1,
    flexDirection: 'column',
    gap: 0,
  });
  header.add(new TextRenderable(renderer, { content: '🐋 WHALEUM', fg: '#00d4aa', bold: true }));
  header.add(new TextRenderable(renderer, { content: 'v0.2.0', fg: FG_MUTED }));

  // Project info
  let projectBox: BoxRenderable | null = null;
  if (projectInfo) {
    projectBox = new BoxRenderable(renderer, {
      width: '100%',
      height: 8,
      backgroundColor: BG_PANEL,
      padding: 1,
      flexDirection: 'column',
      gap: 0,
    });
    projectBox.add(new TextRenderable(renderer, { content: 'PROJECT', fg: FG_MUTED, bold: false }));
    projectBox.add(new TextRenderable(renderer, { content: projectInfo.name, fg: FG_PRIMARY, bold: true }));
    projectBox.add(new TextRenderable(renderer, { content: projectInfo.id.slice(0, 16), fg: FG_MUTED }));
    projectBox.add(new TextRenderable(renderer, { content: projectInfo.root, fg: FG_MUTED }));
    projectBox.add(new TextRenderable(renderer, { content: '' }));
    projectBox.add(new TextRenderable(renderer, { 
      content: `● ${projectInfo.symbols} symbols  ● ${projectInfo.dependencies} deps  ● ${projectInfo.parsedFiles} parsed${projectInfo.failedFiles > 0 ? `  ● ${projectInfo.failedFiles} failed` : ''}`, 
      fg: FG_SECONDARY 
    }));
  }

  // Command list
  const commandList = new BoxRenderable(renderer, {
    width: '100%',
    height: '100%',
    backgroundColor: BG_PANEL,
    padding: 1,
    flexDirection: 'column',
    gap: 0,
    overflow: 'scroll',
  });

  const commandTexts: TextRenderable[] = [];
  const categoryBoxes: BoxRenderable[] = [];

  function rebuildCommandList() {
    commandList.children = [];
    commandTexts.length = 0;
    categoryBoxes.length = 0;

    const categories = COMMANDS.reduce((acc, cmd) => {
      if (!acc[cmd.category]) acc[cmd.category] = [];
      acc[cmd.category].push(cmd);
      return acc;
    }, {} as Record<string, Command[]>);

    for (const [category, cmds] of Object.entries(categories)) {
      const catBox = new BoxRenderable(renderer, {
        width: '100%',
        flexDirection: 'column',
        gap: 0,
      });
      
      catBox.add(new TextRenderable(renderer, { 
        content: CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS], 
        fg: CATEGORY_COLORS[category as keyof typeof CATEGORY_COLORS], 
        bold: true 
      }));

      for (const cmd of cmds) {
        const cmdBox = new BoxRenderable(renderer, {
          width: '100%',
          height: 3,
          padding: 1,
          flexDirection: 'column',
          gap: 0,
        });

        const row = new BoxRenderable(renderer, {
          width: '100%',
          flexDirection: 'row',
          gap: 1,
        });
        row.add(new TextRenderable(renderer, { content: cmd.icon, fg: FG_SECONDARY }));
        row.add(new TextRenderable(renderer, { content: cmd.name, fg: FG_PRIMARY, bold: true }));
        cmdBox.add(row);
        cmdBox.add(new TextRenderable(renderer, { content: cmd.description, fg: FG_MUTED }));

        const text = new TextRenderable(renderer, { content: '' });
        text.id = cmd.id;
        cmdBox.add(text);
        commandTexts.push(text);
        catBox.add(cmdBox);
      }
      commandList.add(catBox);
      categoryBoxes.push(catBox);
    }
  }

  rebuildCommandList();

  // Footer
  const footer = new BoxRenderable(renderer, {
    width: '100%',
    height: 2,
    backgroundColor: BG_PANEL,
    padding: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  });
  footer.add(new TextRenderable(renderer, { content: '↑↓ Navigate  → Enter  q Quit  h Help', fg: FG_MUTED }));
  footer.add(new TextRenderable(renderer, { content: 'WHALEUM', fg: FG_MUTED }));

  sidebar.add(header);
  if (projectBox) sidebar.add(projectBox);
  sidebar.add(commandList);
  sidebar.add(footer);

  // Main content area
  const mainArea = new BoxRenderable(renderer, {
    width: '100%',
    height: '100%',
    backgroundColor: BG_DARK,
    flexDirection: 'column',
  });

  // Command header
  const cmdHeader = new BoxRenderable(renderer, {
    width: '100%',
    height: 3,
    backgroundColor: BG_PANEL,
    padding: 1,
    flexDirection: 'row',
    gap: 2,
  });

  // Output area
  const outputBox = new BoxRenderable(renderer, {
    width: '100%',
    height: '100%',
    backgroundColor: BG_DARK,
    padding: 1,
    flexDirection: 'column',
    overflow: 'scroll',
  });

  const outputText = new TextRenderable(renderer, { content: outputContent, fg: FG_SECONDARY });
  outputBox.add(outputText);

  mainArea.add(cmdHeader);
  mainArea.add(outputBox);

  rootBox.add(sidebar);
  rootBox.add(mainArea);

  renderer.root.add(rootBox);

  function updateSelection() {
    const selectedCmd = COMMANDS[selectedIndex];
    if (!selectedCmd) return;

    // Update command list highlights
    commandTexts.forEach((text, i) => {
      if (i === selectedIndex) {
        text.content = '▶ ' + COMMANDS[i].name;
        text.fg = CATEGORY_COLORS[COMMANDS[i].category];
        text.bold = true;
        // Also update the parent box background
      } else {
        text.content = '';
      }
    });

    // Update header
    cmdHeader.children = [];
    cmdHeader.add(new TextRenderable(renderer, { content: `${selectedCmd.icon} ${selectedCmd.name}`, fg: CATEGORY_COLORS[selectedCmd.category], bold: true }));
    cmdHeader.add(new TextRenderable(renderer, { content: selectedCmd.description, fg: FG_MUTED }));
  }

  function runSelectedCommand() {
    const cmd = COMMANDS[selectedIndex];
    if (!cmd) return;
    
    outputText.content = '⏳ Running command...';
    setTimeout(() => {
      outputContent = runCommand(cmd.id, projectRoot);
      outputText.content = outputContent;
    }, 0);
  }

  updateSelection();

  // Handle keyboard input
  renderer.keyInput.on('keypress', (key) => {
    if (key.name === 'q' || (key.name === 'c' && key.ctrl)) {
      renderer.destroy();
      process.exit(0);
    }
    if (key.name === 'up' || key.name === 'k') {
      selectedIndex = Math.max(0, selectedIndex - 1);
      updateSelection();
    }
    if (key.name === 'down' || key.name === 'j') {
      selectedIndex = Math.min(COMMANDS.length - 1, selectedIndex + 1);
      updateSelection();
    }
    if (key.name === 'return' || key.name === 'enter') {
      runSelectedCommand();
    }
    if (key.name === 'h' || key.name === '?') {
      selectedIndex = COMMANDS.findIndex(c => c.id === 'help');
      updateSelection();
      runSelectedCommand();
    }
    if (key.name === 'pageup') {
      selectedIndex = Math.max(0, selectedIndex - 10);
      updateSelection();
    }
    if (key.name === 'pagedown') {
      selectedIndex = Math.min(COMMANDS.length - 1, selectedIndex + 10);
      updateSelection();
    }
    if (key.name === 'home') {
      selectedIndex = 0;
      updateSelection();
    }
    if (key.name === 'end') {
      selectedIndex = COMMANDS.length - 1;
      updateSelection();
    }
  });
}

main().catch((err) => {
  console.error('TUI error:', err);
  process.exit(1);
});