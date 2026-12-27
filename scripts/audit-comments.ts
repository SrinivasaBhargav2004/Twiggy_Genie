import fs from "node:fs";
import path from "node:path";

const SCAN_ROOTS = ["apps", "packages", "scripts", "evals", "tests", "prisma"];
const SCAN_FILES = [".env.example", "Dockerfile", "docker-compose.yml"];
const IGNORE_DIRS = new Set(["node_modules", "dist", "build", ".git", "coverage", "playwright-report", "test-results", ".embedded-pg", "migrations"]);
const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".html", ".prisma", ".sql", ".yml", ".yaml"]);

interface Finding {
  file: string;
  line: number;
  kind: string;
  snippet: string;
}

function walkFiles(dirPath: string, collected: string[]): void {
  if (!fs.existsSync(dirPath)) {
    return;
  }
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORE_DIRS.has(entry.name)) {
      continue;
    }
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, collected);
    } else if (CODE_EXTENSIONS.has(path.extname(entry.name))) {
      collected.push(fullPath);
    }
  }
}

function stripStringsAndCheckJsComments(source: string, file: string, findings: Finding[]): void {
  let i = 0;
  let line = 1;
  const len = source.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === "\n") {
      line += 1;
      i += 1;
      continue;
    }

    if (inSingle) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === "'") {
        inSingle = false;
      }
      i += 1;
      continue;
    }

    if (inDouble) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') {
        inDouble = false;
      }
      i += 1;
      continue;
    }

    if (inTemplate) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === "`") {
        inTemplate = false;
      }
      i += 1;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      i += 1;
      continue;
    }
    if (ch === "`") {
      inTemplate = true;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      const prev = source[i - 1] ?? "";
      const isProtocol = prev === ":";
      if (!isProtocol) {
        const lineEnd = source.indexOf("\n", i);
        const snippet = source.slice(i, lineEnd === -1 ? len : lineEnd).trim().slice(0, 80);
        findings.push({ file, line, kind: "single-line-comment", snippet });
      }
      while (i < len && source[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      const lineEnd = source.indexOf("\n", i);
      const snippet = source.slice(i, lineEnd === -1 ? len : lineEnd).trim().slice(0, 80);
      findings.push({ file, line, kind: "block-comment", snippet });
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) {
        if (source[i] === "\n") line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }

    if (ch === "<" && source.slice(i, i + 4) === "<!--") {
      findings.push({ file, line, kind: "html-comment", snippet: source.slice(i, i + 60) });
      i += 4;
      continue;
    }

    i += 1;
  }
}

function checkHashOrSqlComments(source: string, file: string, mode: "hash" | "sql", findings: Finding[]): void {
  const lines = source.split(/\r?\n/);
  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (mode === "hash" && trimmed.startsWith("#")) {
      findings.push({ file, line: index + 1, kind: "hash-comment", snippet: trimmed.slice(0, 80) });
    }
    if (mode === "sql" && trimmed.startsWith("--")) {
      findings.push({ file, line: index + 1, kind: "sql-comment", snippet: trimmed.slice(0, 80) });
    }
  });
}

function main(): void {
  const root = process.cwd();
  const files: string[] = [];
  for (const scanRoot of SCAN_ROOTS) {
    walkFiles(path.join(root, scanRoot), files);
  }
  for (const singleFile of SCAN_FILES) {
    const full = path.join(root, singleFile);
    if (fs.existsSync(full)) {
      files.push(full);
    }
  }

  const findings: Finding[] = [];
  for (const filePath of files) {
    const rel = path.relative(root, filePath).replace(/\\/g, "/");
    const ext = path.extname(filePath);
    const content = fs.readFileSync(filePath, "utf8");
    const base = path.basename(filePath);

    if (base === "audit-comments.ts") {
      continue;
    }
    if (ext === ".yml" || ext === ".yaml" || base === "Dockerfile" || base === ".env.example") {
      checkHashOrSqlComments(content, rel, "hash", findings);
    } else if (ext === ".sql") {
      checkHashOrSqlComments(content, rel, "sql", findings);
    } else if (ext === ".html") {
      if (content.includes("<!--")) {
        findings.push({ file: rel, line: 1, kind: "html-comment", snippet: "<!-- found" });
      }
    } else {
      stripStringsAndCheckJsComments(content, rel, findings);
    }
  }

  if (findings.length > 0) {
    console.error(`Comment audit failed with ${findings.length} finding(s):`);
    for (const item of findings) {
      console.error(`  ${item.file}:${item.line} [${item.kind}] ${item.snippet}`);
    }
    process.exit(1);
  }
  console.log(`Comment audit passed: 0 comments found across ${files.length} source files.`);
}

main();
