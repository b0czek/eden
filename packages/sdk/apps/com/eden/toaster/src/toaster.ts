/**
 * Eden Toaster - Toast Notification Display
 *
 * Subscribes to notification events and displays toasts in the configured corner.
 * Dynamically resizes the overlay based on visible toast count.
 * Handles timeout/pause logic locally.
 */

import * as eden from "@edenapp/client";
import type {
  Notification,
  NotificationDismissReason,
  ViewBounds,
  WindowSize,
} from "@edenapp/types";
import { createDrawer } from "./drawer";
import { initLocale, t } from "./i18n";
import closeIcon from "./icons/x.svg?raw";
import { severityIcon } from "./severity-icon";

// Configuration
interface ToasterConfig {
  corner: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  toastWidth: number;
  spacing: number;
  marginX: number;
  marginY: number;
}

const CONFIG: ToasterConfig = {
  corner: "bottom-right",
  toastWidth: 320,
  spacing: 16,
  marginX: 16,
  marginY: 96,
};

interface ActiveToast extends Notification {
  element: HTMLElement;
  timeoutId: number | null;
  remainingTime: number;
  isPaused: boolean;
  isHoverPaused: boolean;
  startTime: number;
}

// Visible toasts currently displayed
const visibleToasts = new Map<string, ActiveToast>();

// Queue of pending notifications (waiting to be shown)
const pendingQueue: Notification[] = [];

let windowSize: WindowSize | null = null;
let interfaceScale = 1;

const drawer = createDrawer((open) => {
  if (open) moveTimedToastsToDrawer();
  updateOverlayBounds();
});

function isPersistent(notification: Notification): boolean {
  return !notification.timeout || notification.timeout <= 0;
}

/**
 * The drawer keeps no actions, so a toast with actions stays on screen beside
 * the open drawer and runs its own timeout, like a persistent toast.
 */
function staysBesideDrawer(notification: Notification): boolean {
  return isPersistent(notification) || (notification.actions?.length ?? 0) > 0;
}

/**
 * Get current window size from Eden API
 */
async function fetchWindowSize(): Promise<WindowSize> {
  try {
    const size = await eden.view.windowSize();
    windowSize = size;
    return size;
  } catch (err) {
    console.error("Failed to get window size:", err);
    return { width: 1280, height: 800 };
  }
}

/**
 * Get the current interface scale from Eden API
 */
async function fetchInterfaceScale(): Promise<number> {
  try {
    const { scale } = await eden.view.getInterfaceScale();
    if (Number.isFinite(scale)) {
      interfaceScale = scale;
    }
  } catch (err) {
    console.error("Failed to get interface scale:", err);
  }
  return interfaceScale;
}

/**
 * Calculate max available height for toasts
 */
function getMaxHeight(): number {
  const ws = windowSize || { width: 1280, height: 800 };
  return ws.height / interfaceScale - CONFIG.marginY * 2;
}

/**
 * Calculate current total height of visible toasts
 */
function getVisibleToastsHeight(): number {
  let totalHeight = 0;
  let count = 0;
  for (const toast of visibleToasts.values()) {
    totalHeight += toast.element.offsetHeight || 100;
    count++;
  }
  if (count > 1) {
    totalHeight += (count - 1) * CONFIG.spacing;
  }
  return totalHeight;
}

/**
 * Check if there's room for another toast
 */
function hasRoomForToast(estimatedHeight: number = 120): boolean {
  const currentHeight = getVisibleToastsHeight();
  const maxHeight = getMaxHeight();
  const neededHeight =
    currentHeight +
    (visibleToasts.size > 0 ? CONFIG.spacing : 0) +
    estimatedHeight;
  return neededHeight <= maxHeight;
}

/**
 * Calculate overlay bounds based on visible toast heights
 */
function calculateBounds(): ViewBounds {
  const container = document.getElementById("toast-container");
  const ws = windowSize || { width: 1280, height: 800 };

  // The open drawer covers the workspace above the dock, so the overlay
  // receives taps outside the panel; its CSS places the panel and the toasts.
  if (drawer.isOpen()) {
    const dockHeight = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        "--eden-layout-dock-height",
      ),
    );
    return {
      x: 0,
      y: 0,
      width: ws.width,
      height: Math.max(
        0,
        ws.height - Math.round((dockHeight || 0) * interfaceScale),
      ),
    };
  }

  if (visibleToasts.size === 0 || !container) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  // Use container's scrollHeight to get actual content height
  const totalHeight = Math.round(container.scrollHeight * interfaceScale);

  const width = Math.round(CONFIG.toastWidth * interfaceScale);
  const height = totalHeight;
  const marginX = Math.round(CONFIG.marginX * interfaceScale);
  const marginY = Math.round(CONFIG.marginY * interfaceScale);

  // Calculate position based on corner
  let x: number, y: number;
  switch (CONFIG.corner) {
    case "top-left":
      x = marginX;
      y = marginY;
      break;
    case "top-right":
      x = ws.width - width - marginX;
      y = marginY;
      break;
    case "bottom-left":
      x = marginX;
      y = ws.height - height - marginY;
      break;
    default:
      x = ws.width - width - marginX;
      y = ws.height - height - marginY;
      break;
  }

  return { x, y, width, height };
}

/**
 * Update overlay bounds via Eden API
 */
async function updateOverlayBounds(): Promise<void> {
  const bounds = calculateBounds();
  try {
    await eden.view.updateBounds(bounds);
  } catch (err) {
    console.error("Failed to update overlay bounds:", err);
  }
}

/**
 * Escape HTML to prevent XSS
 */
function escapeHtml(text: string): string {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

/**
 * Show next toast from the pending queue
 */
function showNextPendingToast(): void {
  if (pendingQueue.length === 0) return;
  if (!hasRoomForToast()) return;

  // Get the oldest pending notification (FIFO)
  const notification = pendingQueue.shift();
  if (!notification) return;
  displayToast(notification);
}

function reportNotificationDismissed(
  notificationId: string,
  reason: NotificationDismissReason,
): void {
  void eden.notification.dismissed(notificationId, reason).catch((error) => {
    console.error(`Toast dismissal failed: ${notificationId}`, error);
  });
}

/**
 * Dismiss a toast locally and report the reason, unless it is null
 */
function dismissToast(
  id: string,
  reason: NotificationDismissReason | null,
): void {
  const toast = visibleToasts.get(id);
  if (!toast) return;

  // Clear timeout
  if (toast.timeoutId !== null) {
    clearTimeout(toast.timeoutId);
  }

  // Remove immediately
  toast.element.remove();
  visibleToasts.delete(id);
  if (reason) reportNotificationDismissed(id, reason);
  updateDismissAllButton();
  updateOverlayBounds();

  // Try to show next pending toast
  showNextPendingToast();
}

/**
 * Drop a toast that Eden removed; Eden already knows, so nothing is reported.
 */
function handleToastRemoved({ id }: { id: string }): void {
  const queued = pendingQueue.findIndex(
    (notification) => notification.id === id,
  );
  if (queued >= 0) {
    pendingQueue.splice(queued, 1);
    updateDismissAllButton();
    return;
  }
  dismissToast(id, null);
}

/**
 * End the timed toasts as timed out, so that they show in the opening drawer.
 * Persistent toasts and toasts with actions stay on screen.
 */
function moveTimedToastsToDrawer(): void {
  // The queue goes first: a dismissal shows the next queued toast.
  const moved = pendingQueue.filter((n) => !staysBesideDrawer(n));
  pendingQueue.splice(
    0,
    pendingQueue.length,
    ...pendingQueue.filter(staysBesideDrawer),
  );
  for (const notification of moved) {
    reportNotificationDismissed(notification.id, "timeout");
  }
  for (const toast of [...visibleToasts.values()]) {
    if (!staysBesideDrawer(toast)) dismissToast(toast.id, "timeout");
  }
  updateDismissAllButton();
}

/**
 * Dismiss all visible toasts and clear pending queue
 */
function dismissAllToasts(): void {
  for (const notification of pendingQueue) {
    reportNotificationDismissed(notification.id, "dismissed");
  }
  // Clear pending queue
  pendingQueue.length = 0;

  // Dismiss all visible toasts immediately
  for (const toast of visibleToasts.values()) {
    if (toast.timeoutId !== null) {
      clearTimeout(toast.timeoutId);
    }
    toast.element.remove();
    reportNotificationDismissed(toast.id, "dismissed");
  }
  visibleToasts.clear();
  updateDismissAllButton();
  updateOverlayBounds();
}

/**
 * Show/hide the dismiss all button based on toast count
 */
function updateDismissAllButton(): void {
  const container = document.getElementById("toast-container");
  if (!container) return;

  let btn = document.getElementById("dismiss-all-btn");
  const totalCount = visibleToasts.size + pendingQueue.length;

  if (totalCount > 1) {
    // Show button
    if (!btn) {
      btn = document.createElement("button");
      btn.id = "dismiss-all-btn";
      btn.className = "dismiss-all-btn eden-btn eden-btn-ghost";
      btn.addEventListener("click", dismissAllToasts);
      // Prepend so it's always at the top
      container.prepend(btn);
    }
    // Update count
    btn.textContent = t("toaster.dismissAll", { count: totalCount });
  } else {
    // Hide button
    if (btn) {
      btn.remove();
    }
  }
}

/**
 * Pause toast timeout (on hover)
 */
function pauseToast(id: string): void {
  const toast = visibleToasts.get(id);
  if (!toast || toast.isHoverPaused) return;

  toast.isHoverPaused = true;

  if (!toast.isPaused) {
    doPauseToast(toast);
  }
}

/**
 * Resume toast timeout (on mouse leave)
 */
function resumeToast(id: string): void {
  const toast = visibleToasts.get(id);
  if (!toast?.isHoverPaused) return;

  toast.isHoverPaused = false;

  if (toast.isPaused) {
    doResumeToast(toast);
  }
}

/**
 * Actually pause the toast timer and animation
 */
function doPauseToast(toast: ActiveToast): void {
  if (toast.isPaused) return;

  // Clear current timeout
  if (toast.timeoutId !== null) {
    clearTimeout(toast.timeoutId);
    toast.timeoutId = null;
  }

  // Calculate remaining time
  const elapsed = Date.now() - toast.startTime;
  toast.remainingTime = Math.max(0, toast.remainingTime - elapsed);
  toast.isPaused = true;

  // Pause the progress bar animation
  const progressBar = toast.element.querySelector(
    ".toast-progress",
  ) as HTMLElement;
  if (progressBar) {
    progressBar.style.animationPlayState = "paused";
  }
}

/**
 * Actually resume the toast timer and animation
 */
function doResumeToast(toast: ActiveToast): void {
  if (!toast.isPaused) return;

  toast.isPaused = false;
  toast.startTime = Date.now();

  // Resume the progress bar animation
  const progressBar = toast.element.querySelector(
    ".toast-progress",
  ) as HTMLElement;
  if (progressBar) {
    progressBar.style.animationPlayState = "running";
  }

  // Set new timeout with remaining time
  if (toast.remainingTime > 0) {
    toast.timeoutId = window.setTimeout(() => {
      dismissToast(toast.id, "timeout");
    }, toast.remainingTime);
  } else {
    dismissToast(toast.id, "timeout");
  }
}

/**
 * Create a toast element
 */
function createToastElement(notification: Notification): HTMLElement {
  const toast = document.createElement("div");
  const type = notification.type || "info";
  const persistent = isPersistent(notification);
  const actions = notification.actions ?? [];
  toast.className = `toast toast-${type}${
    persistent ? " toast-persistent" : ""
  }`;
  toast.dataset.id = notification.id;

  // Build progress bar HTML only for non-persistent notifications
  const progressHtml = persistent
    ? ""
    : `<div class="toast-timer"><div class="toast-progress" style="animation-duration: ${notification.timeout}ms;"></div></div>`;

  toast.innerHTML = `
    <div class="toast-inner">
      <span class="toast-icon severity-icon severity-${type}">${severityIcon(type)}</span>
      <div class="toast-content">
        <div class="toast-title">${escapeHtml(notification.title)}</div>
        <div class="toast-message">${escapeHtml(notification.message)}</div>
        ${
          actions.length > 0
            ? `<div class="toast-actions">${actions
                .map(
                  (action) =>
                    `<button class="eden-btn eden-btn-md toast-action" data-action-id="${escapeHtml(
                      action.id,
                    )}">${escapeHtml(action.label)}</button>`,
                )
                .join("")}</div>`
            : ""
        }
      </div>
      <button type="button" class="eden-btn eden-btn-ghost eden-btn-square toast-dismiss" aria-label="${escapeHtml(t("toaster.dismiss"))}">${closeIcon}</button>
    </div>
    ${progressHtml}
  `;

  // Handle dismiss click
  const dismissBtn = toast.querySelector(".toast-dismiss");
  dismissBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    dismissToast(notification.id, "dismissed");
  });

  for (const action of actions) {
    const actionButton = toast.querySelector(
      `.toast-action[data-action-id="${CSS.escape(action.id)}"]`,
    );
    actionButton?.addEventListener("click", (event) => {
      event.stopPropagation();
      void eden.notification
        .actionClicked(notification.id, action.id)
        .catch((error) => {
          console.error(`Toast action failed: ${action.id}`, error);
        });
      if (action.dismissOnClick !== false) {
        dismissToast(notification.id, "action");
      }
    });
  }

  // Pause on hover (only for non-persistent)
  if (!persistent) {
    toast.addEventListener("mouseenter", () => {
      pauseToast(notification.id);
    });

    // Resume on mouse leave
    toast.addEventListener("mouseleave", () => {
      resumeToast(notification.id);
    });
  }

  return toast;
}

/**
 * Display a toast (actually render it)
 */
function displayToast(notification: Notification): void {
  const container = document.getElementById("toast-container");
  if (!container) return;

  const element = createToastElement(notification);

  // Always append at the end - oldest at bottom, newest at top
  container.appendChild(element);

  // Set up timeout only for non-persistent notifications
  let timeoutId: number | null = null;
  if (!isPersistent(notification)) {
    timeoutId = window.setTimeout(() => {
      dismissToast(notification.id, "timeout");
    }, notification.timeout);
  }

  const toast: ActiveToast = {
    ...notification,
    element,
    timeoutId,
    remainingTime: notification.timeout ?? 0,
    isPaused: false,
    isHoverPaused: false,
    startTime: Date.now(),
  };

  visibleToasts.set(notification.id, toast);

  // Update dismiss all button and bounds
  updateDismissAllButton();
  updateOverlayBounds();
}

/**
 * Handle new toast notification
 */
function handleToastAdded(data: { notification: Notification }): void {
  const { notification } = data;

  // The open drawer shows a timed notification instead of a toast.
  if (drawer.isOpen() && !staysBesideDrawer(notification)) {
    reportNotificationDismissed(notification.id, "timeout");
    return;
  }

  if (hasRoomForToast()) {
    // Show immediately
    displayToast(notification);
  } else {
    // Add to pending queue (will be shown when space is available)
    pendingQueue.push(notification);
    updateDismissAllButton();
    console.log(
      `Toast queued: ${notification.id} (${pendingQueue.length} pending)`,
    );
  }
}

/**
 * Initialize the toaster
 */
async function init(): Promise<void> {
  console.log("Eden Toaster initializing...");

  // Fetch initial layout settings and the language
  await Promise.all([
    fetchWindowSize(),
    fetchInterfaceScale(),
    initLocale(() => {
      drawer.updateLanguage();
      updateDismissAllButton();
    }),
  ]);

  // Subscribe first: registration delivers notifications pushed earlier.
  const [, , drawerSubscribed] = await Promise.all([
    eden.notification.subscribe("added", handleToastAdded),
    eden.notification.subscribe("removed", handleToastRemoved),
    drawer.subscribe().then(
      () => true,
      (error) => {
        console.error("Failed to subscribe the notification drawer:", error);
        return false;
      },
    ),
  ]);

  // Register as the display provider for notifications
  await eden.notification.registerDisplay();

  // Subscribe to window size changes
  eden.view.subscribe(
    "global-bounds-changed",
    (data: { windowSize: WindowSize }) => {
      windowSize = data.windowSize;
      updateOverlayBounds();
    },
  );

  // Keep the overlay's physical bounds in sync with renderer zoom.
  eden.view.subscribe("interface-scale-changed", (data: { scale: number }) => {
    if (!Number.isFinite(data.scale)) return;
    interfaceScale = data.scale;
    updateOverlayBounds();
  });

  // Initial bounds (0x0)
  await updateOverlayBounds();

  // Toasts work without the drawer, so its failure does not stop the toaster.
  // Without its events the drawer button would do nothing, so it is not shown.
  if (drawerSubscribed)
    await drawer.start().catch((error) => {
      console.error("Failed to start the notification drawer:", error);
    });

  console.log("Eden Toaster ready!");
}

// Start
init();
