import * as eden from "@edenapp/client";
import type {
  FilesystemLocation,
  InstalledPackageManifest,
  PackageManifest,
  PackageOperationPreview,
} from "@edenapp/types";

/** The user grant that Eden requires for package changes. */
const INSTALL_GRANT = "preset/package/manage";

/** A valid package file, with what its installation would change. */
export interface InspectedPackage {
  location: FilesystemLocation;
  manifest: PackageManifest;
  preview: PackageOperationPreview;
  /** The package that the installation replaces. */
  installed?: InstalledPackageManifest;
  /** Identifies the file, so that Eden installs no other. */
  digest?: string;
  /** Whether the signed-in user may install packages. */
  allowed: boolean;
}

/** Rejects with Eden's own message when the file is not a readable package. */
export async function inspectPackage(
  location: FilesystemLocation,
): Promise<InspectedPackage> {
  const [info, { allowed }] = await Promise.all([
    eden.package.getInfo(location),
    eden.user.hasGrant(INSTALL_GRANT),
  ]);
  if (!info.success || !info.manifest || !info.preview)
    throw new Error(info.error ?? "The package has no manifest");
  const { manifest, preview, digest } = info;
  const installed =
    preview.existingVersion === undefined
      ? undefined
      : (await eden.package.get(manifest.id)).manifest;
  return {
    location,
    manifest,
    preview,
    installed,
    digest,
    allowed,
  };
}

/** Whether nothing that the user confirmed is different, the file included. */
export function sameSummary(a: InspectedPackage, b: InspectedPackage) {
  return JSON.stringify(a) === JSON.stringify(b);
}
