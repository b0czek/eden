/** A rectangle in key units, where one unit is the size of a basic key. */
export interface InputKeyRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One key of an external input source. Its ID is opaque to Eden. */
export interface InputSourceKey {
  id: string;
  label: string;
  /** SVG path data in a 24 × 24 box. */
  iconPath?: string;
  /** The place of the key on the device. */
  rect?: InputKeyRect;
}

/** The key set that an app registers for an input source. */
export interface InputSourceRegistration {
  /** The source ID. It is unique for each app. */
  id: string;
  label: string;
  keys: InputSourceKey[];
}

/** An external input source as Eden knows it. */
export interface InputSource {
  /** The full source ID, `<appId>/<id>`, as used in triggers. */
  id: string;
  /** The app that registers the source. */
  appId: string;
  label: string;
  keys: InputSourceKey[];
  /** False after the app stops. The source keeps its keys and bindings. */
  online: boolean;
}
