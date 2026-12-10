import React, { useState, useEffect, useRef, useCallback } from 'react';
import { render, Text, Box, Static, useInput, useStdout } from 'ink';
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
  // Core commands
  { id: 'init', name: 'Initialize', description: 'Initialize Whaleum in a project directory', icon: '🚀', category: 'core' },
  { id: 'inspect', name: 'Inspect', description: 'Show project structure, inventory, and genome summary', icon: '🔍', category: 'core' },
  { id: 'status', name: 'Status', description: 'Show index state, database health, and recent events', icon: '📊', category: 'core' },
  { id: 'doctor', name: 'Doctor', description: 'Diagnose environment, configuration, and database', icon: '🏥', category: 'core' },
  // Genome commands
  { id: 'map', name: 'Map', description: 'Project structure, language breakdown, genome index', icon: '🗺️', category: 'genome' },
  { id: 'symbols', name: 'Symbols', description: 'Symbol index summary and language breakdown', icon: '🔤', category: 'genome' },
  { id: 'dependencies', name: 'Dependencies', description: 'Dependency graph summary and language breakdown', icon: '🔗', category: 'genome' },
  { id: 'index', name: 'Index', description: 'Incrementally update genome index (changed files)', icon: '⚡', category: 'genome' },
  { id: 'reindex', name: 'Reindex', description: 'Fully rebuild genome index from scratch', icon: '🔄', category: 'genome' },
  // Config commands
  { id: 'config:show', name: 'Config Show', description: 'Show effective project and user configuration', icon: '⚙️', category: 'config' },
  { id: 'config:validate', name: 'Config Validate', description: 'Validate project configuration against schema', icon: '✅', category: 'config' },
  { id: 'config:edit', name: 'Config Edit', description: 'Open configuration in editor', icon: '✏️', category: 'config' },
  { id: 'config:reset', name: 'Config Reset', description: 'Reset configuration to defaults', icon: '🔄', category: 'config' },
  // Info commands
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

function Sidebar({ selectedId, onSelect, projectInfo, width }: { selectedId: string; onSelect: (id: string) => void; projectInfo: ProjectInfo | null; width: number }) {
  const sidebarWidth = Math.max(38, Math.min(width, 38));
  
  return (
    <Box width={sidebarWidth} borderStyle="none" borderColor="#334155" flexDirection="column">
      {/* Header */}
      <Box paddingX={1} paddingY={1} borderBottomStyle="none" borderBottomColor="#334155">
        <Text color="#00d4aa" bold>🐋 WHALEUM</Text>
        <Text color="#64748b" dimColor>v0.2.0</Text>
      </Box>
      
      {/* Project Info */}
      {projectInfo && (
        <Box paddingX={1} paddingY={1} borderBottomStyle="none" borderBottomColor="#334155">
          <Text color="#94a3b8" dimColor size="small">PROJECT</Text>
          <Text color="#e2e8f0" bold>{projectInfo.name}</Text>
          <Text color="#64748b" dimColor size="small">{projectInfo.id.slice(0, 16)}</Text>
          <Text color="#64748b" dimColor size="small">{projectInfo.root}</Text>
          <Box marginTop={1}>
            <Text color="#00d4aa">●</Text><Text color="#94a3b8"> {projectInfo.symbols} symbols</Text>
            <Text color="#7c4dff"> ●</Text><Text color="#94a3b8"> {projectInfo.dependencies} deps</Text>
            <Text color="#ffb300"> ●</Text><Text color="#94a3b8"> {projectInfo.parsedFiles} parsed</Text>
            {projectInfo.failedFiles > 0 && <><Text color="#ef4444"> ●</Text><Text color="#94a3b8"> {projectInfo.failedFiles} failed</Text></>}
          </Box>
        </Box>
      )}
      
      {/* Commands */}
      <Box flexGrow={1} paddingX={1} paddingY={1} overflow="hidden">
        {Object.entries(
          COMMANDS.reduce((acc, cmd) => {
            if (!acc[cmd.category]) acc[cmd.category] = [];
            acc[cmd.category].push(cmd);
            return acc;
          }, {} as Record<string, Command[]>)
        ).map(([category, cmds]) => (
          <Box key={category} marginBottom={1}>
            <Text color={CATEGORY_COLORS[category as keyof typeof CATEGORY_COLORS]} bold size="small" dimColor>
              {CATEGORY_LABELS[category as keyof typeof CATEGORY_LABELS]}
            </Text>
            {cmds.map((cmd) => (
              <Box
                key={cmd.id}
                marginTop={1}
                paddingX={1}
                paddingY={1}
                backgroundColor={selectedId === cmd.id ? '#1e293b' : 'transparent'}
                borderStyle="none"
                borderColor={CATEGORY_COLORS[cmd.category]}
              >
                <Box flexDirection="row">
                  <Text color={selectedId === cmd.id ? CATEGORY_COLORS[cmd.category] : '#94a3b8'}>
                    {cmd.icon}
                  </Text>
                  <Text color={selectedId === cmd.id ? '#f8fafc' : '#cbd5e1'} marginLeft={1} bold>
                    {cmd.name}
                  </Text>
                </Box>
                <Text color="#64748b" dimColor size="small" marginLeft={3}>
                  {cmd.description}
                </Text>
              </Box>
            ))}
          </Box>
        ))}
      </Box>
      
      {/* Footer */}
      <Box paddingX={1} paddingY={1} borderTopStyle="none" borderTopColor="#334155">
        <Text color="#64748b" dimColor size="small">
          ↑↓ Navigate  → Enter  ← Back  q Quit
        </Text>
      </Box>
    </Box>
  );
}

function CommandOutput({ commandId, projectRoot }: { commandId: string; projectRoot: string }) {
  const [output, setOutput] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const runCommand = async () => {
      setLoading(true);
      setError(null);
      try {
        const cmd = COMMANDS.find(c => c.id === commandId);
        if (!cmd) {
          setOutput('Command not found');
          setLoading(false);
          return;
        }

        // Build arguments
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

        if (cancelled) return;

        try {
          const parsed = JSON.parse(result);
          if (parsed.ok) {
            setOutput(formatOutput(parsed.data, commandId));
          } else {
            setError(`Error: ${parsed.error?.message || 'Unknown error'}`);
            setOutput('');
          }
        } catch {
          setOutput(result);
        }
      } catch (err: any) {
        if (cancelled) return;
        setError(`Failed to run command: ${err.message}`);
        if (err.stdout) setOutput(err.stdout.toString());
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    runCommand();
    return () => { cancelled = true; };
  }, [commandId, projectRoot]);

  return (
    <Box flexGrow={1} padding={1} overflow="auto">
      {loading && <Text color="#7c4dff">⏳ Running command...</Text>}
      {error && <Text color="#ef4444">❌ {error}</Text>}
      {!loading && !error && (
        <Static>
          <Text color="#e2e8f0">{output}</Text>
        </Static>
      )}
    </Box>
  );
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

function Header({ projectRoot }: { projectRoot: string }) {
  return (
    <Box borderStyle="single" borderColor="#334155" paddingX={1} paddingY={1} marginBottom={1}>
      <Box flexDirection="row" gap={2}>
        <Text color="#00d4aa" bold>🐋 WHALEUM</Text>
        <Text color="#64748b" dimColor>v0.2.0</Text>
        <Text color="#334155">│</Text>
        <Text color="#94a3b8">Local-first deterministic developer intelligence</Text>
        <Text color="#334155">│</Text>
        <Text color="#64748b" dimColor>{projectRoot}</Text>
      </Box>
    </Box>
  );
}

function MainContent({ selectedId, projectRoot }: { selectedId: string; projectRoot: string }) {
  const cmd = COMMANDS.find(c => c.id === selectedId);
  
  if (!cmd) {
    return (
      <Box flexGrow={1} padding={1}>
        <Text color="#64748b">Select a command from the sidebar</Text>
      </Box>
    );
  }

  return (
    <Box flexGrow={1} flexDirection="column">
      <Box borderStyle="none" borderColor="#334155" paddingX={1} paddingY={1} marginBottom={1}>
        <Box flexDirection="row" gap={2}>
          <Text color={CATEGORY_COLORS[cmd.category]} bold>{cmd.icon} {cmd.name}</Text>
          <Text color="#64748b" dimColor>{cmd.description}</Text>
        </Box>
      </Box>
      <CommandOutput commandId={selectedId} projectRoot={projectRoot} />
    </Box>
  );
}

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

export function WhaleumTUI({ projectRoot }: { projectRoot: string }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [projectInfo, setProjectInfo] = useState<ProjectInfo | null>(null);
  const [width, setWidth] = useState(120);
  const [height, setHeight] = useState(30);
  const stdout = useStdout();
  
  useEffect(() => {
    const info = getProjectInfo(projectRoot);
    setProjectInfo(info);
  }, [projectRoot]);

  useEffect(() => {
    if (stdout.columns && stdout.rows) {
      setWidth(stdout.columns);
      setHeight(stdout.rows);
    }
    const handler = () => {
      if (stdout.columns && stdout.rows) {
        setWidth(stdout.columns);
        setHeight(stdout.rows);
      }
    };
    stdout.on('resize', handler);
    return () => stdout.off('resize', handler);
  }, [stdout]);

  useInput((input, key) => {
    if (key.upArrow || (input === 'k' && key.ctrl === false)) {
      setSelectedIndex(prev => Math.max(0, prev - 1));
    } else if (key.downArrow || (input === 'j' && key.ctrl === false)) {
      setSelectedIndex(prev => Math.min(COMMANDS.length - 1, prev + 1));
    } else if (key.return) {
      // Command selected - output handled by CommandOutput component
    } else if (input === 'q' || (input === 'c' && key.ctrl)) {
      process.exit(0);
    } else if (input === 'h' || input === '?') {
      setSelectedIndex(COMMANDS.findIndex(c => c.id === 'help'));
    }
  });

  return (
    <Box flexDirection="row">
      <Sidebar
        selectedId={COMMANDS[selectedIndex]?.id || ''}
        onSelect={(id) => setSelectedIndex(COMMANDS.findIndex(c => c.id === id))}
        projectInfo={projectInfo}
        width={width}
      />
      <MainContent selectedId={COMMANDS[selectedIndex]?.id || ''} projectRoot={projectRoot} />
    </Box>
  );
}

export function runTUI(projectRoot: string) {
  const root = findProjectRoot(projectRoot) || projectRoot;
  render(<WhaleumTUI projectRoot={root} />);
}