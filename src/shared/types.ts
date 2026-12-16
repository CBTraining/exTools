export interface GifDefaults {
  /** Target frames per second for instant GIF conversion (5-24) */
  fps: number;
  /** Maximum output width in pixels; 0 means keep original (clamped to 1280) */
  maxWidth: number;
  /** Maximum palette colors per frame (32, 64, 128, 256) */
  maxColors: number;
  /** Apply fast ordered dithering to reduce color banding */
  dither: boolean;
  /** Maximum seconds captured for instant conversion (0 = full video) */
  maxDurationSec: number;
  /** Size limit in megabytes for the "Under X MB" quick action (default 50) */
  sizeCapMb: number;
}

export interface ExtensionSettings {
  /** Per-action toggle map: actionId -> enabled */
  enabledActions: Record<string, boolean>;
  /** Default Video-to-GIF parameters */
  gifDefaults: GifDefaults;
  /** Detect <video> elements hidden behind transparent player overlays on right-click */
  detectOverlayVideos: boolean;
}

export interface GifConversionOptions {
  fps: number;
  maxWidth: number;
  maxColors: number;
  dither: boolean;
  startTimeSec: number;
  endTimeSec?: number;
  /** Strict upper bound on output GIF size in bytes (e.g., 50 * 1024 * 1024) */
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
