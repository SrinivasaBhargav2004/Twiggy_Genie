import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_DATASET_URL =
  "https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip";

async function main(): Promise<void> {
  const datasetDir = path.resolve(process.cwd(), "dataset");
  const zipPath = path.join(datasetDir, "twiggy_genie_v1.zip");
  const extractDir = path.join(datasetDir, "extracted");
  const url = process.env.DATASET_ZIP_URL?.trim() || DEFAULT_DATASET_URL;

  fs.mkdirSync(datasetDir, { recursive: true });

  if (!fs.existsSync(zipPath)) {
    console.log(`Downloading dataset from ${url}`);
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to download dataset: HTTP ${response.status}`);
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    fs.writeFileSync(zipPath, buffer);
    console.log(`Saved dataset archive to ${zipPath} (${buffer.byteLength} bytes)`);
  } else {
    console.log(`Using local dataset archive at ${zipPath}`);
  }

  fs.mkdirSync(extractDir, { recursive: true });
  if (process.platform === "win32") {
    execSync(
      `powershell -NoProfile -Command "Expand-Archive -Path '${zipPath}' -DestinationPath '${extractDir}' -Force"`,
      { stdio: "inherit" },
    );
  } else {
    execSync(`unzip -o "${zipPath}" -d "${extractDir}"`, { stdio: "inherit" });
  }

  const nestedDir = path.join(extractDir, "twiggy_genie_v1");
  const targetDir = fs.existsSync(nestedDir) ? nestedDir : extractDir;
  const files = fs.readdirSync(targetDir);
  console.log(`Extracted ${files.length} files into ${targetDir}: ${files.join(", ")}`);
}

main().catch((error) => {
  console.error("Dataset download/extract failed:", error);
  process.exit(1);
});
