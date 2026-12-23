import type { commonEn } from "./en.js";

export const commonPl = {
  common: {
    ok: "OK",
    cancel: "Anuluj",
    save: "Zapisz",
    delete: "Usuń",
    edit: "Edytuj",
    close: "Zamknij",
    back: "Wstecz",
    loading: "Ładowanie...",
    error: "Błąd",
    settings: "Ustawienia",
    general: "Ogólne",
    appearance: "Wygląd",
    about: "O programie",
    deleteConfirmation: "Czy na pewno chcesz usunąć {name}?",
    retry: "Spróbuj ponownie",
    password: "Hasło",
    name: "Nazwa",
    size: "Rozmiar",
    version: "Wersja",
    add: "Dodaj",
    remove: "Usuń",
    search: "Szukaj...",
  },
} satisfies { common: Record<keyof typeof commonEn.common, string> };
