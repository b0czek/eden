import * as eden from "@edenapp/client";
import type { EventData } from "@edenapp/types";
import {
  createEffect,
  createSignal,
  Match,
  onCleanup,
  onMount,
  Show,
  Switch,
} from "solid-js";
import { initLocale, locale } from "./i18n";
import { createInstaller, type Screen } from "./installer";
import { NoFileView, ReadingView, UnreadableView } from "./views/FileViews";
import { PackageView } from "./views/PackageView";

export default function App() {
  const installer = createInstaller();
  const [localeReady, setLocaleReady] = createSignal(false);
  const at = <K extends Screen["kind"]>(kind: K) => {
    const screen = installer.screen();
    return screen.kind === kind
      ? (screen as Extract<Screen, { kind: K }>)
      : undefined;
  };

  const onOpened = ({ location }: EventData<"file/opened">) =>
    installer.open(location);
  onMount(() => {
    void initLocale().then(() => setLocaleReady(true));
    void eden.file.subscribe("opened", onOpened);
  });
  onCleanup(() => eden.file.unsubscribe("opened", onOpened));

  const launchFile = window.edenAPI.getLaunchFile();
  if (launchFile) installer.open(launchFile);
  else installer.noFile();

  createEffect(() => {
    document.documentElement.lang = locale();
  });

  return (
    <Show when={localeReady()}>
      <main class="installer">
        <Switch fallback={<ReadingView installer={installer} />}>
          <Match when={at("no-file")}>
            {(screen) => <NoFileView installer={installer} screen={screen()} />}
          </Match>
          <Match when={at("unreadable")}>
            {(screen) => (
              <UnreadableView installer={installer} screen={screen()} />
            )}
          </Match>
          <Match when={at("package")}>
            {(screen) => (
              <PackageView installer={installer} screen={screen()} />
            )}
          </Match>
        </Switch>
      </main>
    </Show>
  );
}
