import { Command } from "commander";
import { logger } from "@appneural/cli-shared";
import { withTelemetry } from "@appneural/cli-shared";
import { withSpinner } from "@appneural/cli-shared";
import {
  buildDocsSite,
  generateDocsContent,
  initDocsProject,
  openDocsSite,
  syncDocsContent
} from "../services/document.service.js";

export function registerDocumentCommands(program: Command): void {
  const document = program.command("document").description("APPNEURAL documentation generator");

  document
    .command("init")
    .description("Bootstrap the APPNEURAL document workspace and Docusaurus config")
    .action(() =>
      withTelemetry("document:init", async () => {
        await withSpinner("Initializing APPNEURAL document", initDocsProject, "pulse");
        logger.success("APPNEURAL document workspace ready (run npm install inside document-site before build)");
      })
    );

  document
    .command("generate")
    .description("Generate document/ content, command reference, and reference guides")
    .action(() =>
      withTelemetry("document:generate", async () => {
        await withSpinner("Generating APPNEURAL document", generateDocsContent, "ignite");
        logger.success("APPNEURAL document regenerated");
      })
    );

  document
    .command("sync")
    .description("Sync README intro + reference document without touching commands")
    .action(() =>
      withTelemetry("document:sync", async () => {
        await withSpinner("Syncing APPNEURAL document", syncDocsContent);
        logger.success("APPNEURAL document synced with README");
      })
    );

  document
    .command("build")
    .description("Run npx docusaurus build inside document-site")
    .action(() =>
      withTelemetry("document:build", async () => {
        await withSpinner("Building APPNEURAL document", buildDocsSite, "orbit");
        logger.success("APPNEURAL document build complete");
      })
    );

  document
    .command("open")
    .description("Start the local Docusaurus dev server")
    .action(() =>
      withTelemetry("document:open", async () => {
        await withSpinner("Starting APPNEURAL document server", openDocsSite, "circle");
      })
    );
}
