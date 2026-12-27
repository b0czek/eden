import { spawn } from "node:child_process";
import * as crypto from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { pipeline } from "node:stream/promises";
import type { PackageManifest } from "@edenapp/types";
import * as tar from "tar";
import { validatePackageManifestObject } from "./manifest";

export const ARCHIVE_FORMAT_VERSION = 1;
const MAX_METADATA_LENGTH = 1024 * 1024;

export interface ArchiveMetadata {
  version: number;
  checksum: string;
  created: string;
  manifest: PackageManifest;
}

export async function readArchiveMetadata(edenitePath: string): Promise<{
  metadata: ArchiveMetadata;
  /** Identifies the package: it covers the manifest and the payload checksum. */
  digest: string;
  payloadOffset: number;
}> {
  const file = await fs.open(edenitePath, "r");
  try {
    const lengthBuffer = Buffer.alloc(4);
    const { bytesRead } = await file.read(lengthBuffer, 0, 4, 0);
    if (bytesRead !== 4) {
      throw new Error("Invalid .edenite file: missing metadata length");
    }
    const metadataLength = lengthBuffer.readUInt32BE(0);
    if (metadataLength === 0 || metadataLength > MAX_METADATA_LENGTH) {
      throw new Error("Invalid .edenite file: unsafe metadata length");
    }
    const metadataBuffer = Buffer.alloc(metadataLength);
    const metadataRead = await file.read(metadataBuffer, 0, metadataLength, 4);
    if (metadataRead.bytesRead !== metadataLength) {
      throw new Error("Invalid .edenite file: incomplete metadata");
    }
    const metadata = JSON.parse(
      metadataBuffer.toString("utf-8"),
    ) as ArchiveMetadata;
    if (metadata.version !== ARCHIVE_FORMAT_VERSION) {
      throw new Error(
        `Unsupported .edenite archive version: ${String(metadata.version)}`,
      );
    }
    const validation = validatePackageManifestObject(metadata.manifest);
    if (!validation.valid) {
      throw new Error(
        `Invalid archive manifest: ${validation.errors.join("; ")}`,
      );
    }
    return {
      metadata,
      digest: crypto.createHash("sha256").update(metadataBuffer).digest("hex"),
      payloadOffset: 4 + metadataLength,
    };
  } finally {
    await file.close();
  }
}

export async function calculateFileChecksum(
  filePath: string,
  start: number,
): Promise<string> {
  const hash = crypto.createHash("sha256");
  const stream = createReadStream(filePath, { start });
  return new Promise((resolve, reject) => {
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

export async function extractArchivePayload(
  edenitePath: string,
  payloadOffset: number,
  outputDirectory: string,
  /** Checked on the bytes that are unpacked, so the file cannot change between. */
  expectedChecksum?: string,
): Promise<void> {
  const temporaryTar = path.join(
    outputDirectory,
    `.edenite-payload-${process.pid}-${Date.now()}.tar`,
  );
  const zstd = spawn("zstd", ["-dc"], { stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  zstd.stderr.setEncoding("utf-8");
  zstd.stderr.on("data", (chunk) => {
    stderr += chunk;
  });
  const zstdExit = new Promise<void>((resolve, reject) => {
    zstd.on("error", (error: NodeJS.ErrnoException) => {
      reject(
        error.code === "ENOENT"
          ? new Error(
              "System zstd executable not found. Install zstd to extract .edenite archives.",
            )
          : error,
      );
    });
    zstd.on("close", (code) => {
      if (code === 0) resolve();
      else {
        reject(
          new Error(
            `zstd decompression failed with exit code ${code}: ${stderr.trim()}`,
          ),
        );
      }
    });
  });
  const hash = crypto.createHash("sha256");
  try {
    await Promise.all([
      pipeline(
        createReadStream(edenitePath, { start: payloadOffset }),
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            hash.update(chunk);
            yield chunk;
          }
        },
        zstd.stdin,
      ),
      pipeline(zstd.stdout, createWriteStream(temporaryTar)),
      zstdExit,
    ]);
    if (expectedChecksum && hash.digest("hex") !== expectedChecksum) {
      throw new Error("The package file changed while it was read");
    }
    await assertPlainTarFile(temporaryTar);
    let validationError: Error | undefined;
    await tar.list({
      file: temporaryTar,
      strict: true,
      onentry: (entry) => {
        if (validationError) return;
        try {
          validateArchiveEntry(entry.path, entry.type);
        } catch (error) {
          validationError =
            error instanceof Error ? error : new Error(String(error));
        }
      },
    });
    if (validationError) throw validationError;
    await tar.extract({
      file: temporaryTar,
      cwd: outputDirectory,
      strict: true,
      preservePaths: false,
    });
  } finally {
    await fs.rm(temporaryTar, { force: true });
  }
}

/** The tar library unpacks a compressed stream by itself, past every limit. */
function assertPlainTar(start: Buffer): void {
  const magic = start.toString("hex", 0, 4);
  if (magic.startsWith("1f8b") || magic === "28b52ffd") {
    throw new Error("Invalid payload: compressed more than once");
  }
}

async function assertPlainTarFile(tarPath: string): Promise<void> {
  const file = await fs.open(tarPath, "r");
  try {
    const start = Buffer.alloc(4);
    await file.read(start, 0, start.length, 0);
    assertPlainTar(start);
  } finally {
    await file.close();
  }
}

/** An icon is small; these keep a hostile or huge archive from costing more. */
const MAX_PAYLOAD_FILE_SIZE = 1024 * 1024;
const MAX_PAYLOAD_SCAN_SIZE = 256 * 1024 * 1024;
const MAX_PAYLOAD_SCAN_ENTRIES = 10_000;

/**
 * Reads one file of the payload into memory, without extracting the package.
 * Undefined when the payload does not have it within the size limits.
 */
export async function readArchivePayloadFile(
  edenitePath: string,
  payloadOffset: number,
  filePath: string,
): Promise<Buffer | undefined> {
  const wanted = path.posix.normalize(filePath.replace(/\\/g, "/"));
  const source = createReadStream(edenitePath, { start: payloadOffset });
  const zstd = spawn("zstd", ["-dc"], { stdio: ["pipe", "pipe", "ignore"] });
  const parser = new tar.Parser();
  try {
    return await new Promise((resolve, reject) => {
      let scanned = 0;
      let entries = 0;
      let start: Buffer | undefined = Buffer.alloc(0);
      const count = () => {
        if (++entries > MAX_PAYLOAD_SCAN_ENTRIES) resolve(undefined);
      };
      parser.on("meta", count);
      parser.on("ignoredEntry", count);
      parser.on("entry", (entry) => {
        count();
        if (
          path.posix.normalize(entry.path) !== wanted ||
          entry.type !== "File"
        ) {
          entry.resume();
          return;
        }
        if (entry.size > MAX_PAYLOAD_FILE_SIZE) return resolve(undefined);
        const chunks: Buffer[] = [];
        entry.on("data", (chunk: Buffer) => chunks.push(chunk));
        entry.on("end", () => resolve(Buffer.concat(chunks)));
      });
      parser.on("error", reject);
      source.on("error", reject);
      zstd.on("error", reject);
      // Stopping early closes the pipe that the source still writes to.
      zstd.stdin.on("error", () => source.destroy());
      zstd.stdout.on("data", (chunk: Buffer) => {
        scanned += chunk.length;
        if (scanned > MAX_PAYLOAD_SCAN_SIZE) return resolve(undefined);
        if (!start) {
          parser.write(chunk);
          return;
        }
        start = Buffer.concat([start, chunk]);
        if (start.length < 4) return;
        try {
          assertPlainTar(start);
        } catch (error) {
          return reject(error);
        }
        parser.write(start);
        start = undefined;
      });
      zstd.stdout.on("end", () => resolve(undefined));
      source.pipe(zstd.stdin);
    });
  } finally {
    source.destroy();
    zstd.stdout.removeAllListeners("data");
    zstd.kill();
  }
}

function validateArchiveEntry(entryPath: string, entryType: string): void {
  const normalized = entryPath.replace(/\\/g, "/");
  if (
    path.posix.isAbsolute(normalized) ||
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.includes("/../") ||
    normalized.includes("\0")
  ) {
    throw new Error(`Unsafe archive path: ${entryPath}`);
  }
  if (entryType !== "File" && entryType !== "Directory") {
    throw new Error(
      `Unsupported archive entry type ${entryType}: ${entryPath}`,
    );
  }
}
