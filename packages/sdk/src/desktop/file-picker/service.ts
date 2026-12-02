import type {
  FilePickerOpenArgs,
  FilePickerOpenEvent,
  FilePickerResult,
} from "@edenapp/types";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import type * as Fiber from "effect/Fiber";
import * as FiberSet from "effect/FiberSet";
import * as Layer from "effect/Layer";
import * as v from "valibot";
import { AppAssociations } from "../../applications/app-associations/service";
import { Processes } from "../../applications/processes/service";
import type { TargetedNotification } from "../../core/controllers/events";
import type { Event } from "../../core/events/event";
import { listen, scopedEvent } from "../../core/events/scoped";
import { Permissions } from "../../core/ipc/permissions";
import { accessRejection } from "../../platform/filesystem/errors";
import { filesystemLocationSchema } from "../../platform/filesystem/location-schema";
import { Filesystem } from "../../platform/filesystem/service";
import { volumeRejection } from "../../platform/filesystem/volumes/errors";
import { Volumes } from "../../platform/filesystem/volumes/service";
import { log } from "../../platform/logging/logger";
import { Notifications } from "../notification/service";
import { createPickerDisplayProvider } from "./display-provider";
import {
  FilePickerIoFailed,
  type FilePickerOpenError,
  type FilePickerProviderRejected,
  FilePickerProviderUnavailable,
  FilePickerRequestRejected,
  type FilePickerResolveError,
} from "./errors";
import { FilePickerViews } from "./ports";
import type {
  FilePickerCaller,
  FilePickerRequest,
  FilePickerWaitingRequest,
} from "./types";

export interface FilePicker {
  registerDisplayProvider: (
    caller: FilePickerCaller,
  ) => Effect.Effect<{ success: boolean }, FilePickerProviderRejected>;
  openPicker: (
    args: FilePickerOpenArgs,
    caller?: FilePickerCaller,
  ) => Effect.Effect<{ requestId: string }, FilePickerOpenError>;
  resolvePicker: (
    result: FilePickerResult,
    caller?: FilePickerCaller,
  ) => Effect.Effect<{ success: boolean }, FilePickerResolveError>;
  closePicker: (
    requestId: string | undefined,
    caller?: FilePickerCaller,
  ) => Effect.Effect<{ success: boolean }, FilePickerRequestRejected>;
  opened: Event<TargetedNotification<{ picker: FilePickerOpenEvent }>>;
  closed: Event<TargetedNotification<FilePickerResult>>;
}

export const FilePicker = Context.Service<"eden/FilePicker", FilePicker>(
  "eden/FilePicker",
);

export const FilePickerLive = Layer.effect(
  FilePicker,
  Effect.gen(function* () {
    const clock = yield* Clock.Clock;
    const associations = yield* AppAssociations;
    const views = yield* FilePickerViews;
    const processes = yield* Processes;
    const files = yield* Filesystem;
    const volumes = yield* Volumes;
    const permissions = yield* Permissions;
    const notifications = yield* Notifications;
    let idCounter = 0;
    let activeRequest: FilePickerRequest | null = null;
    let waitingRequest: FilePickerWaitingRequest | null = null;
    let idleStop: Fiber.Fiber<void> | undefined;
    let disposed = false;
    const providers = createPickerDisplayProvider(views);
    const opened =
      yield* scopedEvent<
        TargetedNotification<{ picker: FilePickerOpenEvent }>
      >();
    const closed = yield* scopedEvent<TargetedNotification<FilePickerResult>>();
    // Synchronous lifecycle callbacks can replace the delay; the scope still
    // owns any previous fiber finishing an uninterruptible stop.
    const forkIdleStop = yield* FiberSet.makeRuntime<never, void, never>();
    const forkWaitingOpen = yield* FiberSet.makeRuntime<never, void, never>();

    function cancelIdleStop() {
      const pending = idleStop;
      idleStop = undefined;
      pending?.interruptUnsafe();
    }

    function scheduleIdleStop() {
      cancelIdleStop();
      const provider = providers.get();
      if (!provider || disposed) return;
      idleStop = forkIdleStop(
        Effect.uninterruptibleMask((restore) =>
          Effect.gen(function* () {
            yield* restore(Effect.sleep(Duration.seconds(10)));
            if (
              disposed ||
              activeRequest ||
              providers.get() !== provider ||
              !processes.getAppInstance(provider.appId)
            )
              return;
            yield* Effect.match(processes.stopApp(provider.appId), {
              onFailure: (error) =>
                log.warn(
                  `Failed to stop idle file picker provider ${provider.appId}:`,
                  error,
                ),
              onSuccess: () => undefined,
            });
          }),
        ),
      );
    }

    function targets(openerViewId: number) {
      const provider = providers.get();
      return provider ? [provider.viewId, openerViewId] : [openerViewId];
    }

    function endActiveRequest(result: FilePickerResult) {
      if (!activeRequest) return;
      const { opener } = activeRequest;
      activeRequest = null;
      closed.emit({ payload: result, viewIds: targets(opener.viewId) });
      if (waitingRequest && !openerPresent(waitingRequest.opener))
        closeWaitingRequest("close");
      if (waitingRequest && !disposed) openWaitingRequest();
      else scheduleIdleStop();
    }

    function closeActiveRequest(reason: FilePickerResult["reason"]) {
      if (activeRequest)
        endActiveRequest({ requestId: activeRequest.requestId, reason });
    }

    function openerPresent(opener: FilePickerRequest["opener"]) {
      return (
        views.get(opener.viewId)?.alive === true &&
        processes.getAppInstance(opener.appId) !== undefined
      );
    }

    function stopWaiting() {
      const waiting = waitingRequest;
      waitingRequest = null;
      if (waiting) notifications.removeNotification(waiting.noticeId);
      return waiting;
    }

    function closeWaitingRequest(reason: FilePickerResult["reason"]) {
      const waiting = stopWaiting();
      if (waiting)
        closed.emit({
          payload: { requestId: waiting.requestId, reason },
          viewIds: [waiting.opener.viewId],
        });
    }

    // The waiting request becomes active at once, so later opens see it as busy.
    function openWaitingRequest() {
      const waiting = stopWaiting();
      if (!waiting) return;
      const { requestId, args, opener } = waiting;
      const request: FilePickerRequest = {
        requestId,
        mode: args.mode,
        allowedVolumes: args.allowedVolumes,
        opener,
      };
      cancelIdleStop();
      activeRequest = request;
      forkWaitingOpen(
        ensureDisplayProvider().pipe(
          Effect.andThen(
            Effect.suspend(() =>
              activeRequest !== request
                ? Effect.void
                : openerPresent(opener)
                  ? showPicker(args, request)
                  : Effect.sync(() => closeActiveRequest("close")),
            ),
          ),
          Effect.catch((error) =>
            Effect.sync(() => {
              log.warn(
                `Failed to open waiting file picker ${requestId}:`,
                error,
              );
              if (activeRequest === request) closeActiveRequest("close");
            }),
          ),
        ),
      );
    }

    function pruneStaleState() {
      if (
        waitingRequest &&
        views.get(waitingRequest.opener.viewId)?.alive !== true
      )
        closeWaitingRequest("close");
      if (providers.clearIfStale()) {
        cancelIdleStop();
        closeWaitingRequest("close");
        closeActiveRequest("close");
        return;
      }
      if (
        activeRequest &&
        views.get(activeRequest.opener.viewId)?.alive !== true
      )
        closeActiveRequest("close");
    }

    yield* listen(processes.stopped, ({ appId }) => {
      if (waitingRequest?.opener.appId === appId) closeWaitingRequest("close");
      if (providers.clearIfAppStopped(appId)) {
        // Do not relaunch the provider for a waiting request, e.g. on logout.
        cancelIdleStop();
        closeWaitingRequest("close");
        closeActiveRequest("close");
      } else if (activeRequest?.opener.appId === appId)
        closeActiveRequest("close");
    });
    yield* listen(views.removed, ({ viewId }) => {
      if (waitingRequest?.opener.viewId === viewId)
        closeWaitingRequest("close");
    });
    yield* listen(notifications.removed, ({ payload }) => {
      if (waitingRequest?.noticeId === payload.id)
        closeWaitingRequest("cancel");
    });
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        disposed = true;
        closeWaitingRequest("close");
        closeActiveRequest("close");
        providers.dispose();
      }),
    );

    function registerDisplayProvider(caller: FilePickerCaller) {
      return Effect.gen(function* () {
        if (activeRequest) closeActiveRequest("close");
        const result = yield* providers.register(caller);
        if (result.success) cancelIdleStop();
        return result;
      });
    }

    // Volume reads also serve synchronous admission callers.
    const getVolume = (id: string) =>
      Effect.try({
        try: () => volumes.get(id),
        catch: volumeRejection,
      });

    function ensureDisplayProvider() {
      return Effect.gen(function* () {
        if (providers.get()) return;
        const matches = associations.resolve("provider:file-picker", (app) =>
          permissions.hasPermission(app.id, "file-picker/display"),
        );
        if (matches.length === 0)
          return yield* Effect.fail(
            new FilePickerProviderUnavailable({
              reason: "missing",
              message:
                "No file picker display provider is installed or permitted",
            }),
          );
        if (matches.length > 1)
          return yield* Effect.fail(
            new FilePickerProviderUnavailable({
              reason: "ambiguous",
              appIds: matches.map(({ appId }) => appId),
              message: `Multiple file picker display providers are available: ${matches.map((provider) => provider.appId).join(", ")}`,
            }),
          );
        const [provider] = matches;
        yield* processes.ensureAppRunning(provider.appId).pipe(
          Effect.mapError(
            (cause) =>
              new FilePickerIoFailed({
                operation: "start-provider",
                appId: provider.appId,
                message: cause.message,
                cause,
              }),
          ),
        );
        yield* providers.waitFor(provider.appId);
      });
    }

    function openPicker(
      args: FilePickerOpenArgs,
      caller?: FilePickerCaller,
    ): Effect.Effect<{ requestId: string }, FilePickerOpenError> {
      return Effect.gen(function* () {
        if (disposed)
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "open",
              reason: "disposed",
              message: "File picker is disposed",
            }),
          );
        pruneStaleState();
        if (
          args.allowedVolumes &&
          (!Array.isArray(args.allowedVolumes) || !args.allowedVolumes.length)
        )
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "open",
              reason: "invalid-volumes",
              message: "File picker requires at least one allowed volume",
            }),
          );
        for (const id of args.allowedVolumes ?? []) yield* getVolume(id);
        if (args.initialLocation) {
          const location = args.initialLocation;
          if (
            typeof location.volume !== "string" ||
            typeof location.path !== "string"
          )
            return yield* Effect.fail(
              new FilePickerRequestRejected({
                operation: "open",
                reason: "invalid-location",
                message: "Initial location requires volume and path",
              }),
            );
          yield* getVolume(location.volume);
          if (
            args.allowedVolumes &&
            !args.allowedVolumes.includes(location.volume)
          )
            return yield* Effect.fail(
              new FilePickerRequestRejected({
                operation: "open",
                reason: "volume-not-allowed",
                message: "Initial volume is not allowed",
              }),
            );
        }
        if (args.initialLocation)
          yield* files.resolvePath(args.initialLocation);
        if (!caller?.appId)
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "open",
              reason: "missing-caller",
              message: "Caller app ID is required to open file pickers",
            }),
          );
        const viewId = providers.resolveCallerViewId(caller.webContentsId);
        if (viewId === undefined)
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "open",
              reason: "missing-view",
              message: "File pickers can only be opened from a renderer view",
            }),
          );
        if (viewId === providers.get()?.viewId)
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "open",
              reason: "provider-caller",
              message: "Display provider cannot open file pickers",
            }),
          );
        const identity = { appId: caller.appId, viewId };
        if (
          viewId === activeRequest?.opener.viewId ||
          viewId === waitingRequest?.opener.viewId
        )
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "open",
              reason: "busy",
              message: "This view already has a file picker open or waiting",
            }),
          );
        yield* ensureDisplayProvider();
        // Resolved now, under the opener's principal, also for a busy open.
        const initialLocation =
          args.initialLocation ??
          (yield* Effect.try({
            try: () => files.accessScope(args.allowedVolumes?.[0] ?? "home"),
            catch: accessRejection,
          }));
        if (activeRequest)
          return {
            requestId: yield* waitForForceOpen(
              { ...args, initialLocation },
              identity,
            ),
          };
        const requestId = nextRequestId();
        yield* showPicker(
          { ...args, initialLocation },
          {
            requestId,
            mode: args.mode,
            allowedVolumes: args.allowedVolumes
              ? [...args.allowedVolumes]
              : undefined,
            opener: identity,
          },
        );
        return { requestId };
      });
    }

    function nextRequestId() {
      return `file-picker-${clock.currentTimeMillisUnsafe()}-${++idCounter}`;
    }

    function showPicker(
      args: FilePickerWaitingRequest["args"],
      request: FilePickerRequest,
    ): Effect.Effect<void, FilePickerOpenError> {
      const { requestId, opener: identity } = request;
      return Effect.gen(function* () {
        const provider = providers.get();
        if (!provider)
          return yield* Effect.fail(
            new FilePickerProviderUnavailable({
              reason: "unregistered",
              message: "File picker display provider is not registered",
            }),
          );
        cancelIdleStop();
        activeRequest = request;
        const picker: FilePickerOpenEvent = {
          ...args,
          requestId,
          opener: {
            ...identity,
            bounds: views.get(identity.viewId)?.bounds,
          },
        };
        opened.emit({
          payload: { picker },
          viewIds: targets(identity.viewId),
        });
        yield* views.reveal(provider.viewId);
        log.info(`File picker opened (${requestId})`);
      });
    }

    // A busy open keeps its request ID and waits for the operator's choice.
    function waitForForceOpen(
      args: FilePickerWaitingRequest["args"],
      opener: FilePickerRequest["opener"],
    ): Effect.Effect<string, FilePickerIoFailed> {
      return Effect.gen(function* () {
        const requestId = nextRequestId();
        const notice = yield* notifications
          .pushNotification(
            "File picker is busy",
            "Resolve the current file picker before opening another.",
            0,
            "warning",
            [{ id: "force-open-file-picker", label: "Force open" }],
            { "force-open-file-picker": () => forceOpenPicker(requestId) },
          )
          .pipe(
            Effect.mapError(
              (cause) =>
                new FilePickerIoFailed({
                  operation: "notify-busy",
                  message: cause.message,
                  cause,
                }),
            ),
          );
        closeWaitingRequest("close");
        waitingRequest = {
          requestId,
          args: {
            ...args,
            allowedVolumes: args.allowedVolumes && [...args.allowedVolumes],
          },
          opener,
          noticeId: notice.id,
        };
        return requestId;
      });
    }

    // Closing the active picker opens the waiting request. A click on a notice
    // whose request already stopped waiting does nothing; that notice is gone.
    function forceOpenPicker(requestId: string) {
      return Effect.sync(() => {
        pruneStaleState();
        if (waitingRequest?.requestId !== requestId) return;
        if (activeRequest) closeActiveRequest("close");
        else openWaitingRequest();
      });
    }

    function resolvePicker(
      result: FilePickerResult,
      caller?: FilePickerCaller,
    ) {
      return Effect.gen(function* () {
        if (!providers.isProvider(caller ?? {}))
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "resolve",
              requestId: result.requestId,
              reason: "unauthorized",
              message: "Only the display provider can resolve file pickers",
            }),
          );
        if (!activeRequest || activeRequest.requestId !== result.requestId)
          return { success: false };
        if (result.reason === "select") {
          if (!Array.isArray(result.locations) || !result.locations.length)
            return yield* Effect.fail(
              new FilePickerRequestRejected({
                operation: "resolve",
                requestId: result.requestId,
                reason: "invalid-selection",
                message:
                  "File picker selection requires a nonempty locations array",
              }),
            );
          for (const location of result.locations) {
            const parsed = v.safeParse(filesystemLocationSchema, location);
            if (!parsed.success)
              return yield* Effect.fail(
                new FilePickerRequestRejected({
                  operation: "resolve",
                  requestId: result.requestId,
                  reason: "invalid-selection",
                  message: new v.ValiError(parsed.issues).message,
                }),
              );
            const volume = yield* getVolume(location.volume);
            if (volume.state !== "ready")
              return yield* Effect.fail(
                new FilePickerRequestRejected({
                  operation: "resolve",
                  requestId: result.requestId,
                  reason: "volume-removing",
                  message: "Selected volume is being removed",
                }),
              );
            if (
              activeRequest.allowedVolumes &&
              !activeRequest.allowedVolumes.includes(location.volume)
            )
              return yield* Effect.fail(
                new FilePickerRequestRejected({
                  operation: "resolve",
                  requestId: result.requestId,
                  reason: "volume-not-allowed",
                  message: "Selected volume is not allowed",
                }),
              );
            if (activeRequest.mode === "save" && volume.readOnly)
              return yield* Effect.fail(
                new FilePickerRequestRejected({
                  operation: "resolve",
                  requestId: result.requestId,
                  reason: "volume-read-only",
                  message: "Selected volume is read-only",
                }),
              );
          }
        }
        endActiveRequest(result);
        return { success: true };
      });
    }

    function closePicker(
      requestId: string | undefined,
      caller?: FilePickerCaller,
    ) {
      return Effect.gen(function* () {
        pruneStaleState();
        if (requestId !== undefined && requestId === waitingRequest?.requestId)
          return yield* closeWaiting(waitingRequest, caller);
        if (!activeRequest) return { success: false };
        const targetId = requestId ?? activeRequest.requestId;
        if (targetId !== activeRequest.requestId) return { success: false };
        if (!caller?.appId)
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "close",
              requestId: targetId,
              reason: "missing-caller",
              message: "Caller app ID is required to close file pickers",
            }),
          );
        if (
          !providers.isProvider(caller) &&
          providers.resolveCallerViewId(caller.webContentsId) !==
            activeRequest.opener.viewId
        ) {
          log.warn(
            `File picker close denied for ${caller.appId} (request ${targetId})`,
          );
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "close",
              requestId: targetId,
              reason: "unauthorized",
              message: "Only the original opener can close this file picker",
            }),
          );
        }
        closeActiveRequest("close");
        return { success: true };
      });
    }

    function closeWaiting(
      waiting: FilePickerWaitingRequest,
      caller?: FilePickerCaller,
    ) {
      return Effect.gen(function* () {
        if (
          !caller?.appId ||
          providers.resolveCallerViewId(caller.webContentsId) !==
            waiting.opener.viewId
        )
          return yield* Effect.fail(
            new FilePickerRequestRejected({
              operation: "close",
              requestId: waiting.requestId,
              reason: caller?.appId ? "unauthorized" : "missing-caller",
              message: "Only the original opener can close this file picker",
            }),
          );
        closeWaitingRequest("close");
        return { success: true };
      });
    }

    return {
      registerDisplayProvider,
      openPicker,
      resolvePicker,
      closePicker,
      opened,
      closed,
    };
  }),
);
