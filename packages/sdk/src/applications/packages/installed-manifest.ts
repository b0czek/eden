import * as genesisBundler from "@edenapp/genesis";
import type { PackageManifest } from "@edenapp/types";
import { log } from "../../platform/logging/logger";

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;

function localizedText(value: unknown): string | Record<string, string> | null {
  if (isText(value)) return value;
  if (!value || typeof value !== "object") return null;
  const texts = Object.entries(value).filter(([, text]) => isText(text));
  return texts.length > 0 ? Object.fromEntries(texts) : null;
}

const textList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(isText) : [];

/** Drops what cannot be read and keeps the rest of the field. */
function withoutMalformedFields(manifest: PackageManifest): PackageManifest {
  const { author, description, ...rest } = manifest;
  const readable = {
    ...rest,
    name: localizedText(manifest.name) ?? manifest.id,
    version: String(manifest.version),
    ...(isText(author) && { author }),
    description: localizedText(description) ?? undefined,
  } as PackageManifest;
  if (readable.kind === "dlc") return readable;
  const grants = Array.isArray(readable.grants) ? readable.grants : [];
  return {
    ...readable,
    permissions: textList(readable.permissions),
    grants: grants
      .filter((grant) => grant?.scope === "preset" || isText(grant?.id))
      .map((grant) =>
        grant.scope === "preset"
          ? grant
          : { ...grant, permissions: textList(grant.permissions) },
      ),
  };
}

/**
 * Checks a package that is already on the device. Malformed fields that a new
 * package may not have only give a warning, so that the package stays usable.
 */
export function validateInstalledManifest(
  manifest: unknown,
): ReturnType<typeof genesisBundler.validatePackageManifestObject> {
  const validation = genesisBundler.validatePackageManifestObject(manifest);
  if (!validation.manifest) return validation;
  const malformed = genesisBundler.validatePackageFields(validation.manifest);
  if (malformed.length === 0) return validation;
  log.warn(
    `Ignoring malformed manifest fields of ${validation.manifest.id}: ${malformed.join("; ")}`,
  );
  return {
    ...validation,
    manifest: withoutMalformedFields(validation.manifest),
  };
}
