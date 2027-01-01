import type {
  InstalledPackageManifest,
  PackageManifest,
  RuntimeAppManifest,
  RuntimeDlcManifest,
} from "./AppManifest";

/** A host-scoped installed DLC and the root URL used to consume its payload. */
export interface DlcResource {
  manifest: RuntimeDlcManifest;
  /** Caller-scoped URL ending in `/`; resolve host-defined contribution paths against it. */
  rootUrl: string;
}

/** Details for an installed package. DLC packages return an empty DLC list. */
export interface InstalledPackageInfo {
  manifest: InstalledPackageManifest;
  dlcs: DlcResource[];
}

/** Result of inspecting an .edenite package before installation. */
export interface PackageInfo {
  success: boolean;
  manifest?: PackageManifest;
  preview?: PackageOperationPreview;
  /** Identifies the package file; pass it to `package/install` to get this one. */
  digest?: string;
  error?: string;
}

/** Runtime installation preview returned when inspecting an .edenite package. */
export type PackageOperationPreview =
  | {
      kind: "app";
      existingVersion?: string;
      incompatibleDlcs: RuntimeDlcManifest[];
      hostRunning: boolean;
      replaceable: boolean;
    }
  | {
      kind: "dlc";
      existingVersion?: string;
      host?: RuntimeAppManifest;
      compatibilityErrors: string[];
      hostRunning: boolean;
      /** Whether Eden stops the running host for the change and starts it again. */
      hostRestarts: boolean;
      replaceable: boolean;
    };
