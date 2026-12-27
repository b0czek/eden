export const en = {
  installer: {
    reading: "Reading the package…",
    noFile: "Choose a package file to install.",
    chooseFile: "Choose file",
    packages: "Packages",
    pickerFailed: "The file list could not be opened.",
    unreadable: "This file cannot be installed.",
    checkAgain: "Check again",
    tryAgain: "Try again",
    details: "Details",
    changesTo: "changes to",
    version: "Version {version}",
    addonFor: "Add-on for {app}",

    install: "Install",
    update: "Update",
    reinstall: "Reinstall",
    downgrade: "Install older version",
    replace: "Replace",
    replaces: "Replaces {app}.",
    older: "This version is older than the installed one.",
    same: "This version is already installed.",
    removedAddons:
      "These add-ons do not work with this version and will be removed:",
    hostRestarts: "{app} will restart during the installation.",
    changed: "Something changed since you opened this file. Check it again.",

    accessTitle: "What this app can do",
    fullAccess:
      "Full access to this device. The app can read, change, and delete any file that the system can, run other programs, and use the network.",
    everything:
      "Everything the system lets apps do, such as change any file, manage users and apps, and shut down the device.",
    remote:
      "The app loads from the internet, from {host}. It can change at any time.",
    fromAuthor: "Description from the author",
    addonAccess: "The add-on runs as part of {app} and has the same access.",
    unknownAccess: "Other access: {permission}",
    access: {
      power: "Shut down and restart the device",
      packages: "Install and remove apps",
      users: "Manage users and their rights",
      session: "Sign users in and out",
      processes: "Start and stop other apps",
      systemSettings: "Change system settings",
      allData: "Read and change the data and settings of all apps",
      filesWrite: "Change and delete files",
      filesRead: "Read files",
      filesPath: "See where files are on the disk",
      media: "Use the network, camera, and microphone",
      drivesEject: "Eject drives",
      drivesRead: "See connected drives",
      windows: "Move, show, and hide windows of other apps",
      systemInterface: "Show system notifications, menus, and file lists",
      appearance: "Change how the system looks",
      shortcutsManage: "Change keyboard shortcuts",
      shortcutsRead: "See keyboard shortcuts",
      keys: "Send key presses to system shortcuts",
      usersRead: "See users and who is signed in",
      password: "Change the password of the signed-in user",
      appsRead: "See installed and running apps",
      otherApps: "Exchange data with other apps",
      tray: "Show a button in the dock",
      ownData: "Save its own data and settings",
    },

    blocked: {
      "not-allowed":
        "Your account cannot install packages. Sign in with an account that can.",
      protected: "{app} is part of this system and cannot be replaced.",
      "protected-addon":
        "This version does not work with {addon}, an add-on that is part of this system.",
      "host-missing":
        "This add-on needs an app that is not installed: {app}. Install the app first.",
      "host-incompatible":
        "This add-on does not work with the installed version of {app}. Update {app}, or get another version of the add-on.",
      running: "{app} is running. Close it, then check again.",
      "running-daemon":
        "{app} is running in the background. Stop it in Settings, then check again.",
    },

    installing: "Installing",
    phase: {
      waiting: "Waiting for another installation to finish",
      preparing: "Checking the package",
      extracting: "Unpacking files",
      applying: "Putting files in place",
      restoring: "Bringing back the previous version",
    },
    closeWhileInstalling:
      "You can close this window. The installation continues, and a notification tells you the result.",
    busy: "Wait until this installation ends, then open the other file again.",
    installed: "Version {version} is installed.",
    openApp: "Open",
    openFailed: "The app is installed, but it could not be opened.",

    failed: "The package was not installed.",
    failure: {
      "not-restored":
        "The previous version could not be brought back either. Restart the device: the system then tries to repair it.",
      "file-missing":
        "The file cannot be read. If it is on a USB drive, connect the drive again.",
      "newer-format":
        "The package is for a newer system. Update the system first.",
      damaged:
        "The file is damaged or is not a package. Copy or download it again.",
      "disk-full":
        "There is not enough free space. Delete files that you do not need.",
      "app-running": "The app is running. Close it, then try again.",
      "id-taken": "The system already uses the ID of this package.",
      changed: "The file changed since you opened it.",
      denied:
        "The system has no access to a file that it needs. The details name it.",
      unknown: "Nothing was changed.",
    },
  },
} as const;
