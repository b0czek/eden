export const pl = {
  installer: {
    reading: "Odczytywanie pakietu…",
    noFile: "Wybierz plik pakietu do zainstalowania.",
    chooseFile: "Wybierz plik",
    packages: "Pakiety",
    pickerFailed: "Nie udało się otworzyć listy plików.",
    unreadable: "Tego pliku nie można zainstalować.",
    checkAgain: "Sprawdź ponownie",
    tryAgain: "Spróbuj ponownie",
    details: "Szczegóły",
    changesTo: "zmieni się na",
    version: "Wersja {version}",
    addonFor: "Dodatek do aplikacji {app}",

    install: "Zainstaluj",
    update: "Zaktualizuj",
    reinstall: "Zainstaluj ponownie",
    downgrade: "Zainstaluj starszą wersję",
    replace: "Zastąp",
    replaces: "Zastępuje: {app}.",
    older: "Ta wersja jest starsza od zainstalowanej.",
    same: "Ta wersja jest już zainstalowana.",
    removedAddons: "Te dodatki nie działają z tą wersją i zostaną usunięte:",
    hostRestarts: "{app} uruchomi się ponownie podczas instalacji.",
    changed:
      "Od otwarcia tego pliku coś się zmieniło. Sprawdź dane jeszcze raz.",

    accessTitle: "Co może ta aplikacja",
    fullAccess:
      "Pełny dostęp do urządzenia. Aplikacja może odczytać, zmienić i usunąć każdy plik dostępny dla systemu, uruchamiać inne programy i korzystać z sieci.",
    everything:
      "Wszystko, na co system pozwala aplikacjom, na przykład zmieniać dowolne pliki, zarządzać użytkownikami i aplikacjami oraz wyłączyć urządzenie.",
    remote:
      "Aplikacja wczytuje się z internetu, z adresu {host}. Może się zmienić w każdej chwili.",
    fromAuthor: "Opis od autora",
    addonAccess:
      "Dodatek działa jako część aplikacji {app} i ma taki sam dostęp.",
    unknownAccess: "Inny dostęp: {permission}",
    access: {
      power: "Wyłączać i uruchamiać ponownie urządzenie",
      packages: "Instalować i usuwać aplikacje",
      users: "Zarządzać użytkownikami i ich uprawnieniami",
      session: "Logować i wylogowywać użytkowników",
      processes: "Uruchamiać i zatrzymywać inne aplikacje",
      systemSettings: "Zmieniać ustawienia systemu",
      allData: "Odczytywać i zmieniać dane i ustawienia wszystkich aplikacji",
      filesWrite: "Zmieniać i usuwać pliki",
      filesRead: "Odczytywać pliki",
      filesPath: "Sprawdzać, gdzie na dysku są pliki",
      media: "Korzystać z sieci, kamery i mikrofonu",
      drivesEject: "Wysuwać dyski",
      drivesRead: "Widzieć podłączone dyski",
      windows: "Przesuwać, pokazywać i ukrywać okna innych aplikacji",
      systemInterface: "Pokazywać powiadomienia, menu i listy plików systemu",
      appearance: "Zmieniać wygląd systemu",
      shortcutsManage: "Zmieniać skróty klawiszowe",
      shortcutsRead: "Widzieć skróty klawiszowe",
      keys: "Wysyłać naciśnięcia klawiszy do skrótów systemu",
      usersRead: "Widzieć użytkowników i to, kto jest zalogowany",
      password: "Zmienić hasło zalogowanego użytkownika",
      appsRead: "Widzieć zainstalowane i działające aplikacje",
      otherApps: "Wymieniać dane z innymi aplikacjami",
      tray: "Pokazywać przycisk w doku",
      ownData: "Zapisywać własne dane i ustawienia",
    },

    blocked: {
      "not-allowed":
        "Twoje konto nie może instalować pakietów. Zaloguj się na konto, które może.",
      protected: "{app} to część tego systemu, której nie można zastąpić.",
      "protected-addon":
        "Ta wersja nie działa z dodatkiem {addon}, który jest częścią tego systemu.",
      "host-missing":
        "Ten dodatek wymaga aplikacji, która nie jest zainstalowana: {app}. Najpierw zainstaluj tę aplikację.",
      "host-incompatible":
        "Ten dodatek nie działa z zainstalowaną wersją aplikacji {app}. Zaktualizuj ją albo użyj innej wersji dodatku.",
      running:
        "Aplikacja {app} jest uruchomiona. Zamknij ją i sprawdź ponownie.",
      "running-daemon":
        "Aplikacja {app} działa w tle. Zatrzymaj ją w Ustawieniach i sprawdź ponownie.",
    },

    installing: "Instalowanie",
    phase: {
      waiting: "Oczekiwanie na zakończenie innej instalacji",
      preparing: "Sprawdzanie pakietu",
      extracting: "Rozpakowywanie plików",
      applying: "Umieszczanie plików na miejscu",
      restoring: "Przywracanie poprzedniej wersji",
    },
    closeWhileInstalling:
      "Możesz zamknąć to okno. Instalacja będzie trwać dalej, a o wyniku poinformuje powiadomienie.",
    busy: "Poczekaj na koniec tej instalacji, a potem otwórz drugi plik jeszcze raz.",
    installed: "Wersja {version} jest zainstalowana.",
    openApp: "Otwórz",
    openFailed: "Aplikacja jest zainstalowana, ale nie udało się jej otworzyć.",

    failed: "Pakiet nie został zainstalowany.",
    failure: {
      "not-restored":
        "Nie udało się też przywrócić poprzedniej wersji. Uruchom urządzenie ponownie: system spróbuje ją wtedy naprawić.",
      "file-missing":
        "Nie można odczytać pliku. Jeśli jest na pamięci USB, podłącz ją ponownie.",
      "newer-format":
        "Pakiet jest przeznaczony dla nowszego systemu. Najpierw zaktualizuj system.",
      damaged:
        "Plik jest uszkodzony albo nie jest pakietem. Skopiuj lub pobierz go jeszcze raz.",
      "disk-full": "Brakuje wolnego miejsca. Usuń niepotrzebne pliki.",
      "app-running":
        "Aplikacja jest uruchomiona. Zamknij ją i spróbuj ponownie.",
      "id-taken": "System używa już identyfikatora tego pakietu.",
      changed: "Plik zmienił się od otwarcia.",
      denied:
        "System nie ma dostępu do potrzebnego pliku. Szczegóły podają, do którego.",
      unknown: "Nic nie zostało zmienione.",
    },
  },
} as const;
