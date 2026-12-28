import { stat } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  app,
  BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  ipcMain,
  MessageChannelMain,
  nativeTheme,
  net,
  protocol,
  screen,
  session,
  utilityProcess,
  type WebContents,
  WebContentsView,
  webContents,
} from "electron";
import { attachWebContentsLogger } from "../logging/electron";
import type {
  AppChannelPort,
  ApplicationLifecycleEvent,
  ApplicationLifecyclePort,
  Bounds,
  DisplayPort,
  EdenPlatform,
  KeyboardInputPort,
  PlatformMessagePort,
  PlatformProtocolResponse,
  PlatformUtilityProcess,
  PlatformView,
  PlatformViewOptions,
  PlatformWebContents,
  PlatformWindow,
  PlatformWindowOptions,
  ProcessMetricsPort,
  RendererIpcEvent,
  RendererIpcPort,
  ResourceProtocolPort,
  ThemeStatePort,
  UtilityProcessPort,
  WebPermissionPort,
  WindowingPort,
} from "../ports/types";
import { byteRangeResponse, selectByteRange } from "../resources/byte-ranges";

let privilegedSchemesRegistered = false;

function createElectronApplicationLifecycle(): ApplicationLifecyclePort {
  let quitRequested = false;
  let quitAllowed = false;
  return {
    appendCommandLineSwitch(name: string, value?: string): void {
      app.commandLine.appendSwitch(name, value);
    },
    getPath(name: "userData"): string {
      return app.getPath(name);
    },
    getAppPath(): string {
      return app.getAppPath();
    },
    whenReady(): Promise<void> {
      return app.whenReady();
    },
    quit(): void {
      app.quit();
    },
    on(event: ApplicationLifecycleEvent, listener: () => void): () => void {
      if (event !== "quit-requested") {
        if (event === "activate") {
          app.on("activate", listener);
          return () => app.removeListener("activate", listener);
        }
        app.on("window-all-closed", listener);
        return () => app.removeListener("window-all-closed", listener);
      }

      const handleQuitRequested = (quitEvent: Electron.Event) => {
        if (quitAllowed) return;
        quitEvent.preventDefault();
        if (quitRequested) return;

        quitRequested = true;
        listener();
      };
      app.on("before-quit", handleQuitRequested);
      return () => app.removeListener("before-quit", handleQuitRequested);
    },
    completeQuit(): void {
      if (!quitRequested || quitAllowed) return;
      quitAllowed = true;
      app.quit();
    },
  };
}

function createElectronWindowing(): WindowingPort {
  return {
    createWindow(options: PlatformWindowOptions): PlatformWindow {
      return new BrowserWindow(
        options as Electron.BrowserWindowConstructorOptions,
      ) as unknown as PlatformWindow;
    },
    createView(options: PlatformViewOptions): PlatformView {
      return new WebContentsView(
        options as Electron.WebContentsViewConstructorOptions,
      ) as unknown as PlatformView;
    },
    attachWebContentsLogger(
      contents: PlatformWebContents,
      context: Parameters<WindowingPort["attachWebContentsLogger"]>[1],
    ): void {
      attachWebContentsLogger(contents, context);
    },
    getWebContentsById(id: number): PlatformWebContents | undefined {
      return webContents.fromId(id) as unknown as
        | PlatformWebContents
        | undefined;
    },
  };
}

function createElectronRendererIpc(): RendererIpcPort {
  return {
    handle<TArgs extends unknown[], TResult>(
      channel: string,
      handler: (
        event: RendererIpcEvent,
        ...args: TArgs
      ) => TResult | Promise<TResult>,
    ): void {
      ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...args: unknown[]) =>
        handler(event as RendererIpcEvent, ...(args as TArgs)),
      );
    },
    on<TArgs extends unknown[]>(
      channel: string,
      listener: (event: RendererIpcEvent, ...args: TArgs) => void,
    ): void {
      ipcMain.on(channel, (event: IpcMainEvent, ...args: unknown[]) => {
        listener(event as RendererIpcEvent, ...(args as TArgs));
      });
    },
    removeHandler(channel: string): void {
      ipcMain.removeHandler(channel);
    },
    removeAllListeners(channel: string): void {
      ipcMain.removeAllListeners(channel);
    },
  };
}

function createElectronUtilityProcesses(): UtilityProcessPort {
  return {
    fork(
      modulePath: string,
      args: string[],
      options: Parameters<UtilityProcessPort["fork"]>[2],
    ): PlatformUtilityProcess {
      return utilityProcess.fork(
        modulePath,
        args,
        options,
      ) as unknown as PlatformUtilityProcess;
    },
    createMessageChannel(): {
      port1: PlatformMessagePort;
      port2: PlatformMessagePort;
    } {
      return new MessageChannelMain() as unknown as {
        port1: PlatformMessagePort;
        port2: PlatformMessagePort;
      };
    },
  };
}

function createElectronAppChannels(): AppChannelPort {
  return {
    createMessageChannel(): {
      port1: PlatformMessagePort;
      port2: PlatformMessagePort;
    } {
      return new MessageChannelMain() as unknown as {
        port1: PlatformMessagePort;
        port2: PlatformMessagePort;
      };
    },
    getWebContentsById(id: number): PlatformWebContents | undefined {
      return webContents.fromId(id) as unknown as
        | PlatformWebContents
        | undefined;
    },
  };
}

function createElectronDisplay(): DisplayPort {
  return {
    getCursorScreenPoint(): { x: number; y: number } {
      return screen.getCursorScreenPoint();
    },
    getDisplayMatching(bounds: Bounds): { workArea: Bounds } {
      return screen.getDisplayMatching(bounds);
    },
  };
}

function createElectronProcessMetrics(): ProcessMetricsPort {
  return {
    getAppMetrics(): ReturnType<ProcessMetricsPort["getAppMetrics"]> {
      return app.getAppMetrics();
    },
  };
}

function createElectronKeyboardInput(): KeyboardInputPort {
  return {
    listen(listener) {
      const attached = new Map<WebContents, () => void>();
      /** Physical keys whose press each contents gave to Eden. */
      const held = new Map<WebContents, Set<string>>();
      let focused: WebContents | undefined;
      const attach = (contents: WebContents) => {
        if (attached.has(contents)) return;
        const onInput = (event: Electron.Event, input: Electron.Input) => {
          if (input.type !== "keyDown" && input.type !== "keyUp") return;
          const down = input.type === "keyDown";
          const consumed = listener.key({
            type: down ? "down" : "up",
            code: input.code,
            ctrl: input.control,
            alt: input.alt,
            shift: input.shift,
            meta: input.meta,
            repeat: input.isAutoRepeat,
          });
          if (consumed) event.preventDefault();
          if (down && consumed) {
            const codes = held.get(contents) ?? new Set();
            codes.add(input.code);
            held.set(contents, codes);
          } else if (!down)
            for (const codes of held.values()) codes.delete(input.code);
        };
        const onFocus = () => {
          focused = contents;
        };
        // A closed view gets no blur, and the key-up of its held keys goes nowhere.
        const onDestroyed = () => {
          const holding = (held.get(contents)?.size ?? 0) > 0;
          const hadFocus = focused === contents;
          detach();
          if (holding || hadFocus) {
            for (const codes of held.values()) codes.clear();
            listener.focusLost();
          }
        };
        const detach = () => {
          attached.delete(contents);
          held.delete(contents);
          if (focused === contents) focused = undefined;
          if (contents.isDestroyed()) return;
          contents.removeListener("before-input-event", onInput);
          contents.removeListener("focus", onFocus);
          contents.removeListener("destroyed", onDestroyed);
        };
        attached.set(contents, detach);
        contents.on("before-input-event", onInput);
        contents.on("focus", onFocus);
        contents.once("destroyed", onDestroyed);
        if (contents.isFocused()) focused = contents;
      };
      const onCreated = (_event: Electron.Event, contents: WebContents) =>
        attach(contents);
      const onBlur = () => {
        for (const codes of held.values()) codes.clear();
        listener.focusLost();
      };
      for (const contents of webContents.getAllWebContents()) attach(contents);
      app.on("web-contents-created", onCreated);
      app.on("browser-window-blur", onBlur);
      return () => {
        app.removeListener("web-contents-created", onCreated);
        app.removeListener("browser-window-blur", onBlur);
        for (const detach of [...attached.values()]) detach();
      };
    },
  };
}

function createElectronThemeState(): ThemeStatePort {
  return {
    get colorScheme(): "light" | "dark" | "system" {
      return nativeTheme.themeSource;
    },
    onChanged(listener: () => void): () => void {
      nativeTheme.on("updated", listener);
      return () => nativeTheme.removeListener("updated", listener);
    },
  };
}

/**
 * Serve a file with single-range support. Chromium's file loader returns the
 * requested bytes with status 200 and no range headers, so Eden adds them.
 */
async function serveFile(
  request: Request,
  filePath: string,
  response: PlatformProtocolResponse,
): Promise<Response> {
  const { size } = await stat(filePath);
  const ranged = response.status === 200;
  const range = byteRangeResponse(
    ranged
      ? selectByteRange(request.headers.get("range") ?? undefined, size)
      : { kind: "full" },
    size,
  );
  const status = ranged ? range.status : response.status;
  const body =
    status === 416 || request.method === "HEAD"
      ? null
      : await net.fetch(
          pathToFileURL(filePath).href,
          range.status === 206
            ? {
                headers: {
                  Range: `bytes=${range.start}-${range.start + range.length - 1}`,
                },
              }
            : undefined,
        );
  const headers = new Headers(body?.headers);
  for (const source of [range.headers, response.headers ?? {}]) {
    for (const [name, value] of Object.entries(source))
      headers.set(name, value);
  }
  return new Response(body?.body ?? null, { status, headers });
}

function createElectronResourceProtocols(): ResourceProtocolPort {
  type Authorize = Parameters<ResourceProtocolPort["handle"]>[1];
  const authorizers = new Map<string, Authorize>();
  // A session keeps one onBeforeRequest listener, so one listener serves every scheme.
  function syncAuthorization(): void {
    const { webRequest } = session.defaultSession;
    if (authorizers.size === 0) {
      webRequest.onBeforeRequest(null);
      return;
    }
    const urls = [...authorizers.keys()].map((scheme) => `${scheme}://*/*`);
    webRequest.onBeforeRequest({ urls }, (details, callback) => {
      const scheme = details.url.slice(0, details.url.indexOf(":"));
      const authorize = authorizers.get(scheme);
      callback({
        cancel: !authorize?.({
          url: details.url,
          method: details.method,
          webContentsId: details.webContentsId,
        }),
      });
    });
  }
  return {
    registerSchemes(schemes: string[]): void {
      if (privilegedSchemesRegistered) return;
      protocol.registerSchemesAsPrivileged(
        schemes.map((scheme) => ({
          scheme,
          privileges: {
            standard: true,
            secure: true,
            supportFetchAPI: true,
            corsEnabled: true,
            codeCache: true,
            stream: true,
          },
        })),
      );
      privilegedSchemesRegistered = true;
    },
    handle(
      scheme: string,
      authorize: Authorize,
      handler: Parameters<ResourceProtocolPort["handle"]>[2],
    ): void {
      const ses = session.defaultSession;
      authorizers.set(scheme, authorize);
      syncAuthorization();
      void ses.protocol.handle(scheme, async (request) => {
        const response = await handler({
          url: request.url,
          method: request.method,
          headers: Object.fromEntries(request.headers),
        });
        if (response.filePath)
          return serveFile(request, response.filePath, response);
        if (request.method === "HEAD") void response.body?.cancel();
        return new Response(
          request.method === "HEAD" ? null : (response.body ?? null),
          { status: response.status, headers: response.headers },
        );
      });
    },
    unhandle(scheme: string): void {
      const ses = session.defaultSession;
      if (authorizers.delete(scheme)) syncAuthorization();
      if (ses.protocol.isProtocolHandled(scheme)) {
        void ses.protocol.unhandle(scheme);
      }
    },
  };
}

function createElectronWebPermissions(): WebPermissionPort {
  return {
    decide(allow) {
      let current = allow;
      const ses = session.defaultSession;
      ses.setPermissionCheckHandler((contents, permission) =>
        current({ permission, webContentsId: contents?.id }),
      );
      ses.setPermissionRequestHandler((contents, permission, callback) =>
        callback(current({ permission, webContentsId: contents.id })),
      );
      ses.setDevicePermissionHandler(() => false);
      return () => {
        current = () => false;
      };
    },
  };
}

export function createElectronPlatform(): EdenPlatform {
  const windows = createElectronWindowing();
  return {
    application: createElectronApplicationLifecycle(),
    windows,
    rendererIpc: createElectronRendererIpc(),
    utilityProcesses: createElectronUtilityProcesses(),
    appChannels: createElectronAppChannels(),
    display: createElectronDisplay(),
    processMetrics: createElectronProcessMetrics(),
    keyboardInput: createElectronKeyboardInput(),
    theme: createElectronThemeState(),
    resources: createElectronResourceProtocols(),
    webPermissions: createElectronWebPermissions(),
  };
}
