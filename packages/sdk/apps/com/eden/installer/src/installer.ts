import * as eden from "@edenapp/client";
import { createOperation } from "@edenapp/solid-kit";
import { filePicker, notification } from "@edenapp/tablets";
import type { FilesystemLocation, PackageManifest } from "@edenapp/types";
import { createSignal } from "solid-js";
import { failureReason } from "./failure";
import { localized, t } from "./i18n";
import {
  type InspectedPackage,
  inspectPackage,
  sameSummary,
} from "./inspection";
import { createWindowHold } from "./window-hold";

export type Step =
  /** `changed`: the summary is not the one that the user confirmed. */
  | { kind: "ready"; changed: boolean }
  /** `refusedFile`: the user opened another file, which has to wait. */
  | { kind: "installing"; refusedFile: boolean }
  | { kind: "installed"; canOpen: boolean; openError?: string }
  | { kind: "failed"; message: string };

/** Everything known about the present file; another file replaces it whole. */
export type Screen =
  | { kind: "reading" }
  | { kind: "no-file"; pickerError?: string }
  | { kind: "unreadable"; location: FilesystemLocation; message: string }
  | { kind: "package"; pkg: InspectedPackage; icon?: string; step: Step };

type PackageScreen = Extract<Screen, { kind: "package" }>;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** One package file at a time: read it, install it, and report the result. */
export function createInstaller() {
  const [screen, setScreen] = createSignal<Screen>({ kind: "reading" });
  const operation = createOperation();
  const hold = createWindowHold();
  /** Counts the files read, so that a late answer for an earlier one is dropped. */
  let turn = 0;

  const packageScreen = (): PackageScreen | undefined => {
    const current = screen();
    return current.kind === "package" ? current : undefined;
  };
  const setStep = (step: Step) =>
    setScreen((current) =>
      current.kind === "package" ? { ...current, step } : current,
    );

  async function read(location: FilesystemLocation) {
    const ours = ++turn;
    setScreen({ kind: "reading" });
    try {
      const pkg = await inspectPackage(location);
      if (ours !== turn) return;
      setScreen({
        kind: "package",
        pkg,
        step: { kind: "ready", changed: false },
      });
    } catch (error) {
      if (ours === turn)
        setScreen({ kind: "unreadable", location, message: messageOf(error) });
      return;
    }
    try {
      const { icon } = await eden.package.getFileIcon(location);
      if (icon && ours === turn)
        setScreen((current) =>
          current.kind === "package" ? { ...current, icon } : current,
        );
    } catch (error) {
      console.warn("The package icon could not be read:", error);
    }
  }

  /** A running installation keeps the window; its file is not replaced. */
  function open(location: FilesystemLocation) {
    hold.reopened();
    if (packageScreen()?.step.kind === "installing")
      setStep({ kind: "installing", refusedFile: true });
    else void read(location);
  }

  async function choose() {
    const ours = turn;
    try {
      const location = await filePicker.openFile({
        title: t("installer.chooseFile"),
        filters: [{ name: t("installer.packages"), extensions: ["edenite"] }],
      });
      if (location) open(location);
    } catch (error) {
      if (ours === turn)
        setScreen({ kind: "no-file", pickerError: messageOf(error) });
    }
  }

  /** Reads the file and the installed apps again after the user fixed a cause. */
  function recheck() {
    const current = screen();
    if (current.kind === "package") void read(current.pkg.location);
    if (current.kind === "unreadable") void read(current.location);
  }

  async function install() {
    const confirmed = packageScreen();
    if (!confirmed || confirmed.step.kind === "installing") return;
    setStep({ kind: "installing", refusedFile: false });
    const step = await hold.during(() => runInstallation(confirmed.pkg));
    if (hold.closeRequested()) {
      await announce(confirmed.pkg.manifest, step);
      await close();
    } else setStep(step);
  }

  async function runInstallation(
    confirmed: InspectedPackage,
  ): Promise<Exclude<Step, { kind: "installing" }>> {
    try {
      // The file or the installed apps can differ from what the user confirmed.
      const pkg = await inspectPackage(confirmed.location);
      if (!sameSummary(confirmed, pkg)) {
        setScreen((current) =>
          current.kind === "package" ? { ...current, pkg } : current,
        );
        return { kind: "ready", changed: true };
      }
      await operation.run(() =>
        eden.package.install(pkg.location, {
          replace: pkg.preview.existingVersion !== undefined,
          digest: pkg.digest,
        }),
      );
      return { kind: "installed", canOpen: await canOpen(pkg.manifest.id) };
    } catch (error) {
      return { kind: "failed", message: messageOf(error) };
    }
  }

  async function openApp() {
    const ours = turn;
    const current = packageScreen();
    if (current?.step.kind !== "installed") return;
    try {
      const launch = await eden.process.launch(current.pkg.manifest.id);
      await launch.result();
      if (ours === turn) await close();
    } catch (error) {
      if (ours === turn)
        setStep({ ...current.step, openError: messageOf(error) });
    }
  }

  return {
    screen,
    phase: () => operation.snapshot()?.phase,
    noFile: () => setScreen({ kind: "no-file" }),
    open,
    choose,
    recheck,
    install,
    openApp,
    close,
    closeWhenDone: hold.close,
  };
}

export type Installer = ReturnType<typeof createInstaller>;

async function close() {
  await eden.process.exit();
}

/** The apps in this list have a window, and the present user may start them. */
async function canOpen(packageId: string) {
  try {
    const apps = await eden.package.list();
    return apps.some(({ id }) => id === packageId);
  } catch {
    return false; // The package is installed all the same.
  }
}

/** Tells the result of an installation whose window the user closed. */
async function announce(
  manifest: PackageManifest,
  step: Exclude<Step, { kind: "installing" }>,
) {
  const name = localized(manifest.name);
  if (step.kind === "installed") {
    await notification.push(
      name,
      t("installer.installed", { version: manifest.version }),
      { type: "success" },
    );
    return;
  }
  const reason =
    step.kind === "ready"
      ? t("installer.changed")
      : t(`installer.failure.${failureReason(step.message)}`);
  await notification.push(
    name,
    `${t("installer.failed")} ${reason}`,
    // Stays until the user dismisses it.
    { type: "danger", timeout: 0 },
  );
}
