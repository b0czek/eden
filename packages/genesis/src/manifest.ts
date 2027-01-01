import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { AppManifest, DlcManifest, PackageManifest } from "@edenapp/types";
import semver from "semver";
import { isReservedKeyboardKey, normalizeKeyboardKey } from "./keyboard-keys";

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const isRemoteEntry = (entry?: string): boolean =>
  !!entry && /^https?:\/\//i.test(entry);

function validateFileHandlers(
  value: unknown,
  field: string,
  errors: string[],
): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array`);
    return;
  }

  for (const [index, candidate] of value.entries()) {
    const handlerField = `${field}[${index}]`;
    if (
      !candidate ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      errors.push(`${handlerField} must be an object`);
      continue;
    }
    const handler = candidate as Record<string, unknown>;
    if (typeof handler.name !== "string" || !handler.name.trim()) {
      errors.push(`Missing required field: ${handlerField}.name`);
    }
    const hasExtensions =
      Array.isArray(handler.extensions) && handler.extensions.length > 0;
    const hasMimeTypes =
      Array.isArray(handler.mimeTypes) && handler.mimeTypes.length > 0;
    if (!hasExtensions && !hasMimeTypes && handler.directories !== true) {
      errors.push(
        `${handlerField} must declare extensions, mimeTypes, or directories`,
      );
    }
  }
}

const ACTION_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/;
const ACTION_ID_MAX_LENGTH = 64;
const WHEN_STOPPED = new Set(["launch", "fail"]);

/** A plain string or a locale map, like other manifest text. */
function isLocalizedText(value: unknown): boolean {
  if (typeof value === "string") return value.trim().length > 0;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.values(value);
  return (
    entries.length > 0 &&
    entries.every((text) => typeof text === "string" && text.trim().length > 0)
  );
}

function validateIdentityText(
  manifest: Record<string, unknown>,
  errors: string[],
): void {
  if (manifest.name && !isLocalizedText(manifest.name)) {
    errors.push("name must be non-empty text or a locale map");
  }
  if (manifest.version && typeof manifest.version !== "string") {
    errors.push("version must be text");
  }
  if (manifest.author !== undefined && typeof manifest.author !== "string") {
    errors.push("author must be text");
  }
  const { description } = manifest;
  if (description && !isLocalizedText(description)) {
    errors.push("description must be text or a locale map");
  }
}

/** Printable ASCII, so that a permission reads as what it is. */
const PERMISSION = /^[\x21-\x7e]+$/;

function validatePermissions(
  value: unknown,
  field: string,
  errors: string[],
): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array`);
    return;
  }
  for (const [index, permission] of value.entries()) {
    if (typeof permission !== "string" || !PERMISSION.test(permission)) {
      errors.push(`${field}[${index}] must be a permission such as "fs/read"`);
    }
  }
}

function validateGrants(value: unknown, errors: string[]): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push("grants must be an array");
    return;
  }
  for (const [index, candidate] of value.entries()) {
    const field = `grants[${index}]`;
    if (!candidate || typeof candidate !== "object") {
      errors.push(`${field} must be an object`);
      continue;
    }
    const grant = candidate as Record<string, unknown>;
    if (grant.scope === "preset") {
      validatePermissions([grant.preset], `${field}.preset`, errors);
      continue;
    }
    if (typeof grant.id !== "string" || !grant.id.trim()) {
      errors.push(`Missing required field: ${field}.id`);
    }
    validatePermissions(grant.permissions, `${field}.permissions`, errors);
  }
}

/** A path inside the package, as Eden resolves manifest icons. */
function isPackageRelativePath(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  if (path.posix.isAbsolute(value) || path.win32.isAbsolute(value)) {
    return false;
  }
  const normalized = path.posix.normalize(value.replace(/\\/g, "/"));
  return (
    normalized !== "." && normalized !== ".." && !normalized.startsWith("../")
  );
}

function validateActions(value: unknown, errors: string[]): void {
  if (value === undefined) return;
  if (!Array.isArray(value)) {
    errors.push("actions must be an array");
    return;
  }
  const seen = new Set<string>();
  for (const [index, candidate] of value.entries()) {
    const field = `actions[${index}]`;
    if (
      !candidate ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      errors.push(`${field} must be an object`);
      continue;
    }
    const action = candidate as Record<string, unknown>;
    if (
      typeof action.id !== "string" ||
      action.id.length > ACTION_ID_MAX_LENGTH ||
      !ACTION_ID.test(action.id)
    ) {
      errors.push(
        `${field}.id must be 1-${ACTION_ID_MAX_LENGTH} lowercase letters, numbers, dots, and hyphens`,
      );
    } else if (seen.has(action.id)) {
      errors.push(`${field}.id duplicates "${action.id}"`);
    } else {
      seen.add(action.id);
    }
    if (!isLocalizedText(action.label)) {
      errors.push(`${field}.label must be non-empty text or a locale map`);
    }
    if (
      action.description !== undefined &&
      !isLocalizedText(action.description)
    ) {
      errors.push(
        `${field}.description must be non-empty text or a locale map`,
      );
    }
    if (action.icon !== undefined && !isPackageRelativePath(action.icon)) {
      errors.push(`${field}.icon must be a path inside the package`);
    }
    if (action.defaultKeys !== undefined) {
      if (!Array.isArray(action.defaultKeys)) {
        errors.push(`${field}.defaultKeys must be an array of keyboard keys`);
      } else {
        for (const [keyIndex, key] of action.defaultKeys.entries()) {
          const canonical =
            typeof key === "string" ? normalizeKeyboardKey(key) : undefined;
          if (!canonical) {
            errors.push(
              `${field}.defaultKeys[${keyIndex}] must be a keyboard key such as "Ctrl+R"`,
            );
          } else if (isReservedKeyboardKey(canonical)) {
            errors.push(
              `${field}.defaultKeys[${keyIndex}] uses the reserved key "${canonical}"`,
            );
          }
        }
      }
    }
    if (
      action.whenStopped !== undefined &&
      !WHEN_STOPPED.has(action.whenStopped as string)
    ) {
      errors.push(`${field}.whenStopped must be "launch" or "fail"`);
    }
  }
}

export function validateAppManifestObject(manifest: AppManifest): {
  valid: boolean;
  errors: string[];
  manifest?: AppManifest;
} {
  const errors: string[] = [];
  if (manifest.kind !== undefined && manifest.kind !== "app") {
    errors.push('App manifest kind must be "app" when specified');
  }
  if (!manifest.id) errors.push("Missing required field: id");
  if (!manifest.name) errors.push("Missing required field: name");
  if (!manifest.version) errors.push("Missing required field: version");
  if (manifest.id && !/^[a-z0-9.-]+$/.test(manifest.id)) {
    errors.push(
      "Invalid ID format. Use lowercase letters, numbers, dots, and hyphens only.",
    );
  }
  if (manifest.id === "eden") {
    errors.push('The app ID "eden" is reserved for shell actions');
  }
  if (manifest.id === "keyboard") {
    errors.push('The app ID "keyboard" is reserved for the keyboard source');
  }
  if (manifest.backend && !manifest.backend.entry) {
    errors.push("Missing required field: backend.entry");
  }
  if (manifest.frontend && !manifest.frontend.entry) {
    errors.push("Missing required field: frontend.entry");
  } else if (
    manifest.frontend &&
    !isRemoteEntry(manifest.frontend.entry) &&
    manifest.frontend.entry.startsWith("http")
  ) {
    errors.push("Invalid frontend.entry URL");
  }
  if (
    manifest.build?.concurrent !== undefined &&
    typeof manifest.build.concurrent !== "boolean"
  ) {
    errors.push("build.concurrent must be a boolean");
  }
  validateFileHandlers(manifest.fileHandlers, "fileHandlers", errors);
  validateActions(manifest.actions, errors);
  for (const [categoryIndex, category] of (manifest.settings ?? []).entries()) {
    for (const [settingIndex, setting] of category.settings.entries()) {
      if (setting.sharedWith === undefined) continue;
      if (!Array.isArray(setting.sharedWith)) {
        errors.push(
          `settings[${categoryIndex}].settings[${settingIndex}].sharedWith must be an array`,
        );
        continue;
      }
      const seenReaders = new Set<string>();
      for (const [readerIndex, readerAppId] of setting.sharedWith.entries()) {
        const field =
          `settings[${categoryIndex}].settings[${settingIndex}]` +
          `.sharedWith[${readerIndex}]`;
        if (!/^[a-z0-9.-]+$/.test(readerAppId)) {
          errors.push(`${field} must be a valid app ID`);
        } else if (readerAppId === manifest.id) {
          errors.push(`${field} cannot reference the owning app`);
        } else if (seenReaders.has(readerAppId)) {
          errors.push(`${field} duplicates app ID "${readerAppId}"`);
        }
        seenReaders.add(readerAppId);
      }
    }
  }
  if (manifest.dlc) {
    const points = manifest.dlc.extensionPoints;
    if (!Array.isArray(points) || points.length === 0) {
      errors.push(
        "dlc.extensionPoints must contain at least one extension point",
      );
    } else {
      const seen = new Set<string>();
      for (const [index, point] of points.entries()) {
        const field = `dlc.extensionPoints[${index}]`;
        if (!point?.id?.trim()) errors.push(`${field}.id is required`);
        else if (seen.has(point.id)) {
          errors.push(`${field}.id duplicates "${point.id}"`);
        }
        if (!semver.valid(point?.version)) {
          errors.push(`${field}.version must be strict SemVer`);
        }
        if (point?.id) seen.add(point.id);
      }
    }
  }
  if (!manifest.frontend && !manifest.backend) {
    errors.push("App must have at least a frontend or backend entry");
  }
  return {
    valid: errors.length === 0,
    errors,
    manifest: errors.length === 0 ? manifest : undefined,
  };
}

/** Backward-compatible app-specific validation API. */
export const validateManifestObject = validateAppManifestObject;

export function validateDlcManifestObject(manifest: DlcManifest): {
  valid: boolean;
  errors: string[];
  manifest?: DlcManifest;
} {
  const errors: string[] = [];
  if (manifest.kind !== "dlc") errors.push('DLC manifest kind must be "dlc"');
  if (!manifest.id) errors.push("Missing required field: id");
  if (!manifest.name) errors.push("Missing required field: name");
  if (!manifest.version) errors.push("Missing required field: version");
  if (!manifest.hostAppId) errors.push("Missing required field: hostAppId");
  for (const [field, value] of [
    ["id", manifest.id],
    ["hostAppId", manifest.hostAppId],
  ] as const) {
    if (value && !/^[a-z0-9.-]+$/.test(value)) {
      errors.push(
        `${field} must use lowercase letters, numbers, dots, and hyphens only`,
      );
    }
  }
  if (manifest.id && manifest.id === manifest.hostAppId) {
    errors.push("A DLC id must differ from its hostAppId");
  }
  validateFileHandlers(manifest.fileHandlers, "fileHandlers", errors);
  for (const field of [
    "frontend",
    "backend",
    "permissions",
    "services",
    "grants",
    "settings",
    "window",
    "overlay",
    "hidden",
    "development",
    "build",
    "include",
    "dlc",
    "actions",
  ] as const) {
    if (field in manifest) {
      errors.push(`DLC manifests cannot declare ${field}`);
    }
  }
  if (
    !Array.isArray(manifest.contributions) ||
    manifest.contributions.length === 0
  ) {
    errors.push("contributions must contain at least one contribution");
  } else {
    const seen = new Set<string>();
    for (const [index, contribution] of manifest.contributions.entries()) {
      const field = `contributions[${index}]`;
      if (!contribution?.extensionPoint?.trim()) {
        errors.push(`${field}.extensionPoint is required`);
      } else if (seen.has(contribution.extensionPoint)) {
        errors.push(
          `${field}.extensionPoint duplicates "${contribution.extensionPoint}"`,
        );
      }
      if (
        !contribution?.requires ||
        !semver.validRange(contribution.requires)
      ) {
        errors.push(`${field}.requires must be a valid SemVer range`);
      }
      if (
        contribution &&
        "metadata" in contribution &&
        !isJsonValue(contribution.metadata)
      ) {
        errors.push(`${field}.metadata must be JSON data`);
      }
      if (contribution?.extensionPoint) seen.add(contribution.extensionPoint);
    }
  }
  return {
    valid: errors.length === 0,
    errors,
    manifest: errors.length === 0 ? manifest : undefined,
  };
}

function isJsonValue(value: unknown): boolean {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value !== "object" || value === null) return false;
  return Object.values(value).every(isJsonValue);
}

export function validatePackageManifestObject(manifest: unknown): {
  valid: boolean;
  errors: string[];
  manifest?: PackageManifest;
} {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["Manifest must be a JSON object"] };
  }
  const candidate = manifest as { kind?: unknown };
  if (candidate.kind === "dlc") {
    return validateDlcManifestObject(manifest as DlcManifest);
  }
  if (candidate.kind !== undefined && candidate.kind !== "app") {
    return {
      valid: false,
      errors: ['Manifest kind must be "app", "dlc", or omitted'],
    };
  }
  return validateAppManifestObject(manifest as AppManifest);
}

/**
 * Malformed values in fields that Eden and its apps read. A package file with
 * one is refused. Eden still loads installed packages from before this check.
 */
export function validatePackageFields(manifest: PackageManifest): string[] {
  const errors: string[] = [];
  validateIdentityText({ ...manifest }, errors);
  if (manifest.kind === "dlc") return errors;
  validatePermissions(manifest.permissions, "permissions", errors);
  validateGrants(manifest.grants, errors);
  const entry = manifest.frontend?.entry;
  if (entry && isRemoteEntry(entry) && !URL.canParse(entry)) {
    errors.push("Invalid frontend.entry URL");
  }
  return errors;
}

/** The checks for a package that is built, inspected, or installed. */
export function validateNewPackageManifest(
  manifest: unknown,
): ReturnType<typeof validatePackageManifestObject> {
  const validation = validatePackageManifestObject(manifest);
  if (!validation.manifest) return validation;
  const errors = validatePackageFields(validation.manifest);
  return errors.length > 0 ? { valid: false, errors } : validation;
}

export async function validateManifest(
  manifestPath: string,
): Promise<{ valid: boolean; errors: string[]; manifest?: PackageManifest }> {
  try {
    const manifest = JSON.parse(
      await fs.readFile(manifestPath, "utf-8"),
    ) as PackageManifest;
    if (!manifest.version) {
      const kindLabel = manifest.kind === "dlc" ? "DLC" : "app";
      try {
        const packageJson = JSON.parse(
          await fs.readFile(
            path.join(path.dirname(manifestPath), "package.json"),
            "utf-8",
          ),
        ) as { version?: unknown };
        if (
          typeof packageJson.version !== "string" ||
          packageJson.version.trim().length === 0
        ) {
          throw new Error("version must be a non-empty string");
        }
        manifest.version = packageJson.version;
      } catch (error) {
        return {
          valid: false,
          errors: [
            `Could not infer ${kindLabel} version from package.json: ${errorMessage(error)}`,
          ],
        };
      }
    }
    return validateNewPackageManifest(manifest);
  } catch (error) {
    return {
      valid: false,
      errors: [`Failed to read/parse manifest: ${errorMessage(error)}`],
    };
  }
}

export async function validateAppManifest(
  manifestPath: string,
): Promise<{ valid: boolean; errors: string[]; manifest?: AppManifest }> {
  const result = await validateManifest(manifestPath);
  if (!result.valid || !result.manifest) {
    return { valid: false, errors: result.errors };
  }
  if (result.manifest.kind === "dlc") {
    return {
      valid: false,
      errors: ["Expected an app manifest, received a DLC"],
    };
  }
  return { valid: true, errors: [], manifest: result.manifest };
}

export async function verifyFiles(
  packageDirectory: string,
  manifest: PackageManifest,
): Promise<{ valid: boolean; errors: string[] }> {
  const errors: string[] = [];
  if (manifest.kind !== "dlc" && manifest.backend?.entry) {
    try {
      await fs.access(path.join(packageDirectory, manifest.backend.entry));
    } catch {
      errors.push(`Backend entry file not found: ${manifest.backend.entry}`);
    }
  }
  if (
    manifest.kind !== "dlc" &&
    manifest.frontend?.entry &&
    !isRemoteEntry(manifest.frontend.entry)
  ) {
    try {
      await fs.access(path.join(packageDirectory, manifest.frontend.entry));
    } catch {
      errors.push(`Frontend entry file not found: ${manifest.frontend.entry}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function isDlcCompatible(
  host: AppManifest,
  dlc: DlcManifest,
): { compatible: boolean; errors: string[] } {
  if (dlc.hostAppId !== host.id) {
    return {
      compatible: false,
      errors: [`DLC requires host ${dlc.hostAppId}`],
    };
  }
  const points = new Map(
    (host.dlc?.extensionPoints ?? []).map((point) => [point.id, point.version]),
  );
  const errors: string[] = [];
  for (const contribution of dlc.contributions) {
    const version = points.get(contribution.extensionPoint);
    if (!version) {
      errors.push(
        `Host does not declare extension point ${contribution.extensionPoint}`,
      );
    } else if (!semver.satisfies(version, contribution.requires)) {
      errors.push(
        `Extension point ${contribution.extensionPoint} ${version} does not satisfy ${contribution.requires}`,
      );
    }
  }
  return { compatible: errors.length === 0, errors };
}
