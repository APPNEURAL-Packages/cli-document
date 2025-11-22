import { Command } from "commander";
import { registerDocumentCommands } from "./commands/document.js";

export default function register(program: Command): void {
  registerDocumentCommands(program);
}
