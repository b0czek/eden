/** Serves the frontend of one app to the views of that app. */
export const APP_SCHEME = "eden-app";
/** Serves DLC packages to their host app. */
export const DLC_SCHEME = "eden-dlc";
/** Streams files that an app opened. */
export const FILE_STREAM_SCHEME = "eden-file";

/** Schemes that a host must register before Electron is ready. */
export const EDEN_SCHEMES = [APP_SCHEME, DLC_SCHEME, FILE_STREAM_SCHEME];
