import * as eden from "@edenapp/client";
import type {
  FilesystemLocation,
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
  return {
    location,
    manifest: info.manifest,
    preview: info.preview,
    allowed,
  };
}

/** Whether the user would read the same summary for both inspections. */
export function sameSummary(a: InspectedPackage, b: InspectedPackage) {
  const summary = ({ manifest, preview, allowed }: InspectedPackage) =>
    JSON.stringify([manifest, preview, allowed]);
  return summary(a) === summary(b);
}
