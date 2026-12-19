export type GifPlaybackMode = 'normal' | 'reverse' | 'boomerang';

export interface GifDefaults {
  /** Target frames per second for instant gif conversion (5-24) */
  fps: number;
  /** Maximum output width in pixels; 0 means keep original (clamped to 1280) */
  maxWidth: number;
  /** Maximum palette colors per frame (32, 64, 128, 256) */
  maxColors: number;
  /** Apply fast ordered dithering to reduce color banding */
  dither: boolean;
  /** Maximum seconds captured for instant conversion (0 = full video) */
  maxDurationSec: number;
  /** Size limit in megabytes for the "under X mb" quick action (default 50) */
  sizeCapMb: number;
}

export interface ImageShelfSettings {
  /** Show top-right draggable png thumbnail when an image is copied in Chrome */
  enabled: boolean;
  /** Max size in megabytes when dropping an image onto the compress drop zone (default 10) */
  compressCapMb: number;
}

export interface ExtensionSettings {
  /** Per-action toggle map: actionId -> enabled */
  enabledActions: Record<string, boolean>;
  /** Default video-to-gif parameters */
  gifDefaults: GifDefaults;
  /** Draggable copied-image png shelf settings */
  imageShelf: ImageShelfSettings;
  /** Detect <video> elements hidden behind transparent player overlays on right-click */
  detectOverlayVideos: boolean;
  /** Show a floating drop zone when dragging local videos or images into the browser window */
  enableVideoDropZone: boolean;
  /** Enable Ctrl+right-click quick actions (auto-copy image or prompt video to gif) */
  enableCtrlRightClick: boolean;
}

export interface GifConversionOptions {
  fps: number;
  maxWidth: number;
  maxColors: number;
  dither: boolean;
  startTimeSec: number;
  endTimeSec?: number;
  /** Playback speed multiplier (0.5, 1, 1.5, 2) */
  speed?: number;
  /** Playback direction mode */
  playbackMode?: GifPlaybackMode;
  /** Strict upper bound on output gif size in bytes (e.g., 50 * 1024 * 1024) */
  maxBytes?: number;
  filename: string;
}

export interface VideoTargetMetadata {
  found: boolean;
  srcUrl?: string;
  pageUrl: string;
  duration: number;
  width: number;
  height: number;
  currentTime: number;
  isBlob: boolean;
  posterUrl?: string;
  suggestedFilename: string;
  /** Data URL of a small preview frame captured from the video element, if available */
  previewDataUrl?: string;
}

export interface ImageShelfPayload {
  shelfToken: string;
  pngBase64: string;
  width: number;
  height: number;
  bytes: number;
  filename: string;
  fingerprint?: string;
}

export interface ImageShelfState {
  items: ImageShelfPayload[];
  activeToken: string | null;
}

export interface RecentColorRecord {
  hex: string;
  rgb: string;
  createdAt: number;
}

export type JobPhase =
  | 'starting'
  | 'fetching'
  | 'capturing'
  | 'extracting'
  | 'encoding'
  | 'optimizing'
  | 'saving'
  | 'done'
  | 'error'
  | 'cancelled';

export interface JobProgressUpdate {
  jobId: string;
  phase: JobPhase;
  /** 0..100 */
  percent: number;
  label: string;
  detail?: string;
  /** Optional toast header tag (defaults to "gif") */
  category?: string;
  /** Optional swatch hex color displayed in the toast icon area */
  accentColor?: string;
  outputBytes?: number;
  filename?: string;
  error?: string;
}

export interface RecentJobRecord {
  id: string;
  filename: string;
  bytes: number;
  width: number;
  height: number;
  fps: number;
  frames: number;
  cappedToMb?: number;
  createdAt: number;
}

export interface ActionDescriptor {
  id: string;
  moduleId: string;
  moduleName: string;
  title: string;
  description: string;
  contexts: chrome.contextMenus.ContextType[];
  defaultEnabled: boolean;
}
