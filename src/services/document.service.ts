import * as fs from "fs/promises";
import * as path from "path";
import { ensureDir, pathExists, runCommand, logger } from "@appneural/cli-shared";
import type { Command } from "commander";
import { ValidationError } from "@appneural/cli-shared";

const ROOT = process.cwd();
const DOCS_ROOT = path.join(ROOT, "document");
const DOCS_SITE_ROOT = path.join(ROOT, "document-site");
const DOCS_COMMANDS_DIR = path.join(DOCS_ROOT, "commands");
const README_PATH = path.join(ROOT, "README.md");
const INTRO_START = "<!--DOCS:INTRO_START-->";
const INTRO_END = "<!--DOCS:INTRO_END-->";

const SECTION_DEFINITIONS: Array<{ dir: string; label: string }> = [
  { dir: "commands", label: "CLI Commands" },
  { dir: "core", label: "APPNEURAL Core" },
  { dir: "architecture", label: "Architecture" },
  { dir: "templates", label: "Templates & Blueprints" },
  { dir: "cloud", label: "Cloud Infrastructure" },
  { dir: "roles", label: "Role Setup" },
  { dir: "local-setup", label: "Local Environment" }
];

interface CommandDoc {
  path: string;
  title: string;
  description: string;
  usage: string;
  aliases: string[];
  options: Array<{ flags: string; description: string; defaultValue: unknown; required: boolean }>;
  arguments: Array<{ name: string; description?: string; required?: boolean; variadic?: boolean }>;
  subcommands: string[];
}

interface StaticDocPayload {
  filePath: string;
  title: string;
  body: string;
}

const STATIC_DOCS: StaticDocPayload[] = [
  {
    filePath: path.join(DOCS_ROOT, "installation.md"),
    title: "Installation",
    body: `Install the APPNEURAL CLI globally or run it ad-hoc.

1. **Global install**: \
   \`npm install -g @appneural/cli\`
2. **One-off usage**: \
   \`npx appneural <command>\`

After installation run \`appneural --help\` to confirm the CLI is wired into your PATH.`
  },
  {
    filePath: path.join(DOCS_ROOT, "changelog.md"),
    title: "Changelog",
    body: `Track notable APPNEURAL CLI updates.

- **0.1.0** – Initial documentation automation (role setup, local env, cloud provisioning, template + blueprint engines).
- **0.0.1** – CLI bootstrap with core commands, telemetry, spinners, and plugin runtime.`
  },
  {
    filePath: path.join(DOCS_ROOT, "faq.md"),
    title: "FAQ",
    body: `**How do I enable debug output?**
Set \`APPNEURAL_DEBUG=1\` before running commands.

**Can I opt out of telemetry?**
Yes, export \`APPNEURAL_NO_TELEMETRY=1\` or run \`appneural config telemetry off\`.

**Where are document generated?**
Use \`appneural document init\` then \`appneural document generate\`. The document live in \`/document\` and the Docusaurus site sits in \`/document-site\`.
`
  }
];

export async function initDocsProject(): Promise<void> {
  await ensureDocsDirectories();
  await ensureBaseDocs();
  await ensureDocusaurusAssets();
  await syncIntroFromReadme();
  logger.info("APPNEURAL document project initialized");
}

export async function generateDocsContent(): Promise<void> {
  await ensureDocsDirectories();
  await ensureBaseDocs();
  await ensureDocusaurusAssets();
  await generateCommandDocs();
  await generateReferenceDocs();
  await syncIntroFromReadme();
  logger.info("APPNEURAL documentation regenerated");
}

export async function syncDocsContent(): Promise<void> {
  await ensureDocsDirectories();
  await generateReferenceDocs();
  await syncIntroFromReadme();
  logger.info("APPNEURAL document synchronized from README + reference templates");
}

export async function buildDocsSite(): Promise<void> {
  await ensureDocusaurusAssets();
  await assertDocsDependencies();
    await runCommand("npx", ["docusaurus", "build"], { cwd: DOCS_SITE_ROOT, capture: false });
}

export async function openDocsSite(): Promise<void> {
  await ensureDocusaurusAssets();
  await assertDocsDependencies();
    await runCommand("npx", ["docusaurus", "start"], { cwd: DOCS_SITE_ROOT, capture: false });
}

async function ensureDocsDirectories(): Promise<void> {
  await ensureDir(DOCS_ROOT);
  await Promise.all(
    SECTION_DEFINITIONS.map(async ({ dir, label }) => {
      const folder = path.join(DOCS_ROOT, dir);
      await ensureDir(folder);
      await ensureCategoryFile(folder, label);
    })
  );
}

async function ensureBaseDocs(): Promise<void> {
  await Promise.all(STATIC_DOCS.map((doc) => writeDoc(doc.filePath, doc.title, doc.body)));
}

async function generateCommandDocs(): Promise<void> {
  await resetDirectory(DOCS_COMMANDS_DIR);
  await ensureCategoryFile(DOCS_COMMANDS_DIR, "CLI Commands");

  const overviewPath = path.join(DOCS_COMMANDS_DIR, "commands-overview.md");
  await writeMarkdown(
    overviewPath,
    "Commands Overview",
    "commands-overview",
    "Dynamic command documentation will be generated here once the CLI packages are built."
  );
}

async function generateReferenceDocs(): Promise<void> {
  const referenceDocs: StaticDocPayload[] = [
    {
      filePath: path.join(DOCS_ROOT, "roles", "role-based-setup.md"),
      title: "Role-Based Setup",
      body: `The APPNEURAL role system reads \`appneural.roles.yaml\` and applies curated shortcuts, templates, and snippets. Run \`appneural setup role <role>\` with roles such as backend-dev, frontend-dev, mobile-dev, fullstack-dev, or devops.

Each role:
- Writes shortcuts + settings to \`appneural.config.json\`.
- Copies curated templates/snippets into \`~/.appneural\`.
- Prints role-specific deployment instructions.

Re-run the command any time to switch personas.`
    },
    {
      filePath: path.join(DOCS_ROOT, "local-setup", "local-environment.md"),
      title: "Local Environment Setup",
      body: `\`appneural setup local\` validates Node, npm, pnpm, yarn, docker, and docker compose. The flow installs dependencies using the detected package manager, generates \`.env\` from \`.env.example\` with fresh JWT + encryption secrets, starts docker services (db, redis, mq), runs migrations/seeders (if scripts exist), and health-checks configured endpoints.`
    },
    {
      filePath: path.join(DOCS_ROOT, "cloud", "cloud-infrastructure.md"),
      title: "Cloud Infrastructure",
      body: `Use the \`appneural cloud\` group to scaffold Terraform boilerplate and manage environments.

Commands:
- \`cloud init --provider <aws|gcp|azure>\` – create modules, envs, backend/provider files, GitHub Actions workflows.
- \`cloud env add <env>\` – add a new environment directory.
- \`cloud plan <env>\`, \`cloud deploy <env>\`, \`cloud destroy <env>\` – wrap Terraform lifecycle using \`execa\`.

Artifacts live under \`infra/modules\` and \`infra/envs\`. The GitHub workflow is emitted at \`.github/workflows/appneural-cloud-deploy.yml\`. Configure credentials via Terraform vars before deploying.`
    },
    {
      filePath: path.join(DOCS_ROOT, "templates", "template-engine.md"),
      title: "Template Engine",
      body: `The template engine renders files from \`templates/<category>/<template>\` and replaces placeholders like \`{{name}}\`, \`{{port}}\`, and \`{{entity}}\`. Run \`appneural generate <category/template> <name> [--port --entity --out]\` to hydrate Nest services, controllers, DTOs, React pages, and REST modules.`
    },
    {
      filePath: path.join(DOCS_ROOT, "templates", "blueprint-generator.md"),
      title: "Blueprint Generator",
      body: `\`appneural new <blueprint>\` outputs full project folders. Available blueprints include:
- \`nest-microservice\` – NestJS microservice with health endpoint.
- \`react-native-app\` – Expo-based mobile starter.
- \`webapp\` – React + Vite web UI.
- \`adminnexus-service\` – AdminNexus-ready service harness.

The command prompts for a destination directory (or accept \`--dir\`).`
    },
    {
      filePath: path.join(DOCS_ROOT, "core", "plugin-architecture.md"),
      title: "Plugin Architecture",
      body: `Plugins are discovered by scanning node_modules for the \`appneural-plugin\` keyword. Each plugin exports \`{ name, register(program) }\` and automatically receives the spinner, logger, telemetry, and prompt utilities. Manage plugins via \`appneural plugin add/remove/list\`.`
    },
    {
      filePath: path.join(DOCS_ROOT, "core", "configuration.md"),
      title: "Configuration",
      body: `Global configuration lives at \`~/.appneural/config.json\`. Use \`appneural config get/set\` to manage keys. Role/application settings are also written to \`appneural.config.json\` in the workspace root.`
    },
    {
      filePath: path.join(DOCS_ROOT, "core", "environment-variables.md"),
      title: "Environment Variables",
      body: `Common environment variables:
- \`APPNEURAL_DEBUG\` – print verbose logs + stack traces.
- \`APPNEURAL_LOG_LEVEL\` – override log level (debug|info|warn|error).
- \`APPNEURAL_LOG_JSON\` – emit JSON logs (set to 1 for CI).
- \`APPNEURAL_LOG_FILE\` – path to append log lines.
- \`APPNEURAL_NO_TELEMETRY\` / \`APPNEURAL_TELEMETRY\` – control telemetry.
- \`APPNEURAL_NO_UPDATE\` – skip update checks.
- \`APPNEURAL_NO_PLUGINS\` – set to 1 to skip plugin discovery.

Local setup also consumes \`.env\` secrets generated from \`.env.example\`. Configure Terraform via env vars referenced inside \`infra/envs/*/providers.tf\`. `
    },
    {
      filePath: path.join(DOCS_ROOT, "architecture", "system-overview.md"),
      title: "System Overview",
      body: `APPNEURAL CLI ships with the Full Output Framework (banner, structured logger, telemetry, prompts, spinner collection) plus pluggable services (repo, docker, deploy, QA, AI, etc.). Review \`document/architecture-review.md\` for the in-depth report covering banners, errors, output helpers, spinners, update notifier, telemetry, prompts, logger, plugins, setup, cloud engine, template engine, and blueprint generator.`
    }
  ];

  await Promise.all(referenceDocs.map((doc) => writeDoc(doc.filePath, doc.title, doc.body)));
}

async function syncIntroFromReadme(): Promise<void> {
  if (!(await pathExists(README_PATH))) {
    return;
  }
  const content = await fs.readFile(README_PATH, "utf-8");
  const startIdx = content.indexOf(INTRO_START);
  const endIdx = content.indexOf(INTRO_END);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    logger.warn("APPNEURAL README intro markers not found; skipping intro sync");
    return;
  }

  const snippet = content.slice(startIdx + INTRO_START.length, endIdx).trim();
  const introBody = `${snippet}`;
  await writeDoc(path.join(DOCS_ROOT, "intro.md"), "APPNEURAL Overview", introBody);
}

async function ensureCategoryFile(dir: string, label: string): Promise<void> {
  const filePath = path.join(dir, "_category_.json");
  const payload = `${JSON.stringify({ label, collapsed: false }, null, 2)}\n`;
  await writeFileIfChanged(filePath, payload);
}

async function writeDoc(filePath: string, title: string, body: string): Promise<void> {
  const slug = toSlug(filePath);
  await writeMarkdown(filePath, title, slug, body);
}

async function writeMarkdown(filePath: string, title: string, slug: string, body: string): Promise<void> {
  const payload = `---\ntitle: ${title}\nslug: ${slug}\n---\n\n${body.trim()}\n`;
  await writeFileIfChanged(filePath, payload);
}

function toSlug(filePath: string): string {
  const relative = path.relative(DOCS_ROOT, filePath).replace(/\\/g, "/");
  const base = relative.replace(/\.md$/, "");
  return `/${base}`;
}

async function writeFileIfChanged(filePath: string, content: string): Promise<void> {
  await ensureDir(path.dirname(filePath));
  if (await pathExists(filePath)) {
    const existing = await fs.readFile(filePath, "utf-8");
    if (existing === content) {
      return;
    }
  }
  await fs.writeFile(filePath, content, "utf-8");
}

function collectCommandDocs(command: Command, parentSegments: string[]): CommandDoc[] {
  const document: CommandDoc[] = [];
  const childSegments = command.parent ? [...parentSegments, command.name()] : parentSegments;

  for (const sub of command.commands) {
    document.push(...collectCommandDocs(sub, childSegments));
  }

  if (!command.parent) {
    return document;
  }

  if (!command.name() || command.name() === "help") {
    return document;
  }

  const commandPath = [...parentSegments, command.name()].join(" ").trim();
  const commandSlugName = sanitizeFileSegment(commandPath);
  const filePath = path.join(DOCS_COMMANDS_DIR, `${commandSlugName}.md`);

  const usageSuffix = command.usage() ? ` ${command.usage()}` : "";
  const usage = `appneural ${commandPath}${usageSuffix}`.trim();
  const aliases = command.aliases();
  const options = command.options.map((option) => ({
    flags: option.flags,
    description: option.description || "",
    defaultValue: (option as any).defaultValue,
    required: option.required === true
  }));
  const args = ((command as any)._args ?? []).map((arg: any) => ({
    name: typeof arg.name === "function" ? arg.name() : arg.name,
    description: arg.description,
    required: arg.required === true,
    variadic: arg.variadic === true
  })) as CommandDoc["arguments"];
  const subcommands = command.commands.filter((sub) => sub.name() && sub.name() !== "help").map((sub) => sub.name());

  document.push({
    path: filePath,
    title: `appneural ${commandPath}`,
    description: command.description() || "APPNEURAL command",
    usage,
    aliases,
    options,
    arguments: args,
    subcommands
  });

  return document;
}

function sanitizeFileSegment(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildCommandDocBody(
  description: string,
  usage: string,
  aliases: string[],
  options: CommandDoc["options"],
  args: CommandDoc["arguments"],
  subcommands: string[]
): string {
  const lines: string[] = [];
  lines.push(description);
  lines.push("");
  lines.push("## Usage");
  lines.push("```");
  lines.push(usage);
  lines.push("```");

  if (aliases.length > 0) {
    lines.push("");
    lines.push(`**Aliases:** ${aliases.join(", ")}`);
  }

  if (args.length > 0) {
    lines.push("");
    lines.push("## Arguments");
    lines.push("| Name | Description | Required |");
    lines.push("| ---- | ----------- | -------- |");
    args.forEach((arg) => {
      lines.push(`| ${arg.name} | ${arg.description ?? ""} | ${arg.required ? "Yes" : "No"} |`);
    });
  }

  if (options.length > 0) {
    lines.push("");
    lines.push("## Options");
    lines.push("| Flags | Description | Required | Default |");
    lines.push("| ----- | ----------- | -------- | ------- |");
    options.forEach((option) => {
      const defaultValue = option.defaultValue === undefined ? "" : String(option.defaultValue);
      lines.push(
        "| `" +
          option.flags +
          "` | " +
          option.description +
          " | " +
          (option.required ? "Yes" : "No") +
          " | " +
          defaultValue +
          " |"
      );
    });
  }

  if (subcommands.length > 0) {
    lines.push("");
    lines.push("## Subcommands");
    subcommands.forEach((sub) => {
      lines.push(`- \`${sub}\``);
    });
  }

  lines.push("");
  lines.push("> _Generated automatically by `appneural document generate`_");

  return lines.join("\n");
}

async function ensureDocusaurusAssets(): Promise<void> {
  const siteSrc = path.join(DOCS_SITE_ROOT, "src");
  const pagesDir = path.join(siteSrc, "pages");
  const cssDir = path.join(siteSrc, "css");
  const staticDir = path.join(DOCS_SITE_ROOT, "static", "img");

  await ensureDir(DOCS_SITE_ROOT);
  await ensureDir(pagesDir);
  await ensureDir(cssDir);
  await ensureDir(staticDir);

  await writeFileIfChanged(path.join(DOCS_SITE_ROOT, "docusaurus.config.js"), docusaurusConfigTemplate());
  await writeFileIfChanged(path.join(DOCS_SITE_ROOT, "sidebars.js"), sidebarsTemplate());
  await writeFileIfChanged(path.join(cssDir, "custom.css"), customCssTemplate());
  await writeFileIfChanged(path.join(pagesDir, "index.js"), homepageTemplate());
  await writeFileIfChanged(path.join(staticDir, "logo.svg"), logoSvgTemplate());
  await writeFileIfChanged(path.join(DOCS_SITE_ROOT, "package.json"), docsPackageTemplate());
}

async function assertDocsDependencies(): Promise<void> {
  if (!(await pathExists(path.join(DOCS_SITE_ROOT, "package.json")))) {
    throw new ValidationError("APPNEURAL document site not initialized. Run 'appneural document init' first.");
  }
  if (!(await pathExists(path.join(DOCS_SITE_ROOT, "node_modules")))) {
    throw new ValidationError(
      "APPNEURAL document dependencies missing. Run 'npm install' inside document-site before building."
    );
  }
}

async function resetDirectory(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
  await ensureDir(dir);
}

function docusaurusConfigTemplate(): string {
  return `const lightCodeTheme = require('prism-react-renderer/themes/github');
const darkCodeTheme = require('prism-react-renderer/themes/dracula');

module.exports = {
  title: 'APPNEURAL Docs',
  tagline: 'APPNEURAL CLI knowledge center',
  url: 'https://document.appneural.dev',
  baseUrl: '/',
  favicon: 'img/logo.svg',
  organizationName: 'APPNEURAL',
  projectName: 'cli-document',
  onBrokenLinks: 'warn',
  onBrokenMarkdownLinks: 'warn',
  presets: [
    [
      'classic',
      ({
        document: {
          path: '../document',
          routeBasePath: '/',
          sidebarPath: require.resolve('./sidebars.js'),
          editUrl: 'https://github.com/APPNEURAL/APPNEURAL-Packages/edit/main/appneural-cli/document'
        },
        blog: false,
        theme: {
          customCss: require.resolve('./src/css/custom.css')
        }
      })
    ]
  ],
  themeConfig: {
    colorMode: {
      defaultMode: 'dark',
      respectPrefersColorScheme: true
    },
    navbar: {
      title: 'APPNEURAL CLI',
      logo: {
        alt: 'APPNEURAL',
        src: 'img/logo.svg'
      },
      items: [
        { to: '/', label: 'Docs', position: 'left' },
        { href: 'https://github.com/APPNEURAL/APPNEURAL-Packages', label: 'GitHub', position: 'right' }
      ]
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Resources',
          items: [
            { label: 'Command Reference', to: '/command-reference' },
            { label: 'Architecture Review', to: '/architecture-review' }
          ]
        }
      ],
      copyright: \`© ${new Date().getFullYear()} APPNEURAL\`
    },
    prism: {
      theme: lightCodeTheme,
      darkTheme: darkCodeTheme
    },
    algolia: {
      appId: 'APPNEURAL',
      apiKey: 'appneural-search-key',
      indexName: 'appneural-cli',
      contextualSearch: true
    }
  }
};
`;
}

function sidebarsTemplate(): string {
  return `module.exports = {
  document: [
    'intro',
    'installation',
    'changelog',
    'faq',
    {
      type: 'category',
      label: 'Core Systems',
      items: ['core/configuration', 'core/environment-variables', 'core/plugin-architecture']
    },
    {
      type: 'category',
      label: 'Roles & Setup',
      items: ['roles/role-based-setup', 'local-setup/local-environment']
    },
    {
      type: 'category',
      label: 'Templates & Blueprints',
      items: ['templates/template-engine', 'templates/blueprint-generator']
    },
    {
      type: 'category',
      label: 'Cloud',
      items: ['cloud/cloud-infrastructure']
    },
    {
      type: 'category',
      label: 'Architecture',
      items: ['architecture/system-overview']
    },
    {
      type: 'category',
      label: 'Reference',
      items: [{ type: 'autogenerated', dirName: 'commands' }]
    },
    'command-reference',
    'architecture-review'
  ]
};
`;
}

function homepageTemplate(): string {
  return `import React from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';

export default function Home() {
  return (
    <Layout title="APPNEURAL CLI" description="APPNEURAL developer tooling documentation">
      <main className="hero hero--primary" style={{ padding: '4rem 0' }}>
        <div className="container">
          <h1>APPNEURAL Documentation</h1>
          <p className="hero__subtitle">
            Everything you need to generate services, bootstrap infra, and ship high-quality platforms.
          </p>
          <div>
            <Link className="button button--lg button--secondary" to="/installation">
              Get Started
            </Link>
            <Link className="button button--lg" style={{ marginLeft: '1rem' }} to="/command-reference">
              Command Reference
            </Link>
          </div>
        </div>
      </main>
    </Layout>
  );
}
`;
}

function customCssTemplate(): string {
  return `:root {
  --appneural-orange: #0066ffff;
}

.hero.hero--primary {
  background: linear-gradient(135deg, var(--appneural-orange), #ffd6b2);
  color: #0b0b0b;
}

.button.button--secondary {
  background: #0b0b0b;
  color: #fff;
}

.navbar__title {
  font-weight: 700;
}
`;
}

function logoSvgTemplate(): string {
  return `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
  <rect width="64" height="64" rx="12" fill="#0b0b0b"/>
  <path d="M16 44L24 20H32L40 44H34L32.2 38H23.8L22 44H16ZM29.4 32.8H31.6L30.5 28.6L29.4 32.8Z" fill="#0066ffff"/>
</svg>`;
}

function docsPackageTemplate(): string {
  return `{
  "name": "appneural-document",
  "private": true,
  "version": "0.1.0",
  "scripts": {
    "start": "docusaurus start",
    "build": "docusaurus build"
  },
  "dependencies": {
    "@docusaurus/cli-shared": "^3.4.0",
    "@docusaurus/preset-classic": "^3.4.0",
    "@docusaurus/theme-search-algolia": "^3.4.0",
    "prism-react-renderer": "^2.3.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  }
}
`;
}
