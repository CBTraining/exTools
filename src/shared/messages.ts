import type {
  ActionDescriptor,
  ExtensionSettings,
  GifConversionOptions,
  ImageShelfState,
  JobProgressUpdate,
  RecentColorRecord,
  RecentJobRecord,
  VideoTargetMetadata,
} from './types.js';

export type BackgroundMessage =
  | {
      type: 'CONTEXT_TARGET_HINT';
      hasOverlayVideo: boolean;
    }
  | {
      type: 'START_CUSTOM_GIF_JOB';
      modalToken: string;
      options: GifConversionOptions;
    }
  | {
      type: 'CANCEL_JOB';
      jobId: string;
    }
  | {
      type: 'IMAGE_COPIED_BY_URL';
      imageUrl: string;
      suggestedFilename?: string;
    }
  | {
      type: 'IMAGE_COPIED_BASE64';
      mimeType: string;
      base64Data: string;
      suggestedFilename?: string;
    }
  | {
      type: 'QUICK_COPY_IMAGE';
      imageUrl?: string;
      mimeType?: string;
      base64Data?: string;
      suggestedFilename?: string;
    }
  | {
      type: 'QUICK_VIDEO_ACTION';
      mode: 'standard' | 'capped';
    }
  | {
      type: 'DROP_IMAGE_BASE64';
      mode: 'png' | 'compress';
      mimeType: string;
      base64Data: string;
      filename: string;
    }
  | {
      type: 'DOWNLOAD_SHELF_PNG';
      shelfToken: string;
    }
  | {
      type: 'SELECT_SHELF_ITEM';
      shelfToken: string;
    }
  | {
      type: 'DISMISS_IMAGE_SHELF';
      shelfToken: string;
    }
  | {
      type: 'CLEAR_ALL_IMAGE_SHELF';
    }
  | {
      type: 'GET_CONTENT_BOOTSTRAP';
    }
  | {
      type: 'COLOR_PICKED';
      hex: string;
      rgb: string;
    }
  | {
      type: 'GET_POPUP_STATE';
    }
  | {
      type: 'UPDATE_SETTINGS';
      patch: Partial<ExtensionSettings>;
    }
  | {
      type: 'RESET_SETTINGS';
    }
  | {
      type: 'OFFSCREEN_JOB_PROGRESS';
      update: JobProgressUpdate;
    }
  | {
      type: 'OFFSCREEN_JOB_COMPLETE';
      jobId: string;
      downloadUrl: string;
      filename: string;
      bytes: number;
      width: number;
      height: number;
      fps: number;
      frames: number;
      cappedToMb?: number;
    }
  | {
      type: 'OFFSCREEN_JOB_ERROR';
      jobId: string;
      error: string;
    }
  | {
      type: 'OFFSCREEN_IMAGE_RESULT';
      requestId: string;
      ok: boolean;
      pngBase64?: string;
      mimeType?: string;
      ext?: 'png' | 'jpg' | 'webp';
      width?: number;
      height?: number;
      bytes?: number;
      originalBytes?: number;
      fingerprint?: string;
      error?: string;
    };

export type ContentMessage =
  | {
      type: 'INSPECT_RIGHT_CLICKED_VIDEO';
      fallbackSrcUrl?: string;
    }
  | {
      type: 'CAPTURE_VIDEO_FRAME_IN_PAGE';
      fallbackSrcUrl?: string;
    }
  | {
      type: 'OPEN_CUSTOM_GIF_MODAL';
      modalToken: string;
      metadata: VideoTargetMetadata;
      settings: ExtensionSettings;
    }
  | {
      type: 'JOB_PROGRESS_UPDATE';
      update: JobProgressUpdate;
    }
  | {
      type: 'CAPTURE_VIDEO_IN_PAGE';
      jobId: string;
      options: GifConversionOptions;
      fallbackSrcUrl?: string;
    }
  | {
      type: 'CANCEL_IN_PAGE_CAPTURE';
      jobId: string;
    }
  | {
      type: 'SHOW_IMAGE_SHELF';
      state: ImageShelfState;
      writeToClipboard: boolean;
    }
  | {
      type: 'HIDE_IMAGE_SHELF';
      shelfToken?: string;
    }
  | {
      type: 'COPY_TEXT_TO_CLIPBOARD';
      text: string;
      label: string;
      detail?: string;
      category?: string;
      accentColor?: string;
    }
  | {
      type: 'OPEN_EYE_DROPPER';
    };

export type OffscreenMessage =
  | {
      type: 'OFFSCREEN_CONVERT_VIDEO_URL';
      jobId: string;
      videoUrl: string;
      includeCredentials: boolean;
      allowPrivateNetwork?: boolean;
      options: GifConversionOptions;
    }
  | {
      type: 'OFFSCREEN_CONVERT_VIDEO_BASE64';
      jobId: string;
      mimeType: string;
      base64Data: string;
      options: GifConversionOptions;
    }
  | {
      type: 'OFFSCREEN_STREAM_VIDEO_START';
      jobId: string;
      mimeType: string;
      totalBytes: number;
      options: GifConversionOptions;
    }
  | {
      type: 'OFFSCREEN_STREAM_VIDEO_CHUNK';
      jobId: string;
      base64Chunk: string;
    }
  | {
      type: 'OFFSCREEN_STREAM_VIDEO_END';
      jobId: string;
    }
  | {
      type: 'OFFSCREEN_CONVERT_IMAGE_URL';
      requestId: string;
      imageUrl: string;
      includeCredentials: boolean;
      allowPrivateNetwork?: boolean;
      format?: 'png' | 'jpg';
    }
  | {
      type: 'OFFSCREEN_CONVERT_IMAGE_BASE64';
      requestId: string;
      mimeType: string;
      base64Data: string;
      format?: 'png' | 'jpg';
    }
  | {
      type: 'OFFSCREEN_COMPRESS_IMAGE_BASE64';
      requestId: string;
      mimeType: string;
      base64Data: string;
      maxBytes: number;
    }
  | {
      type: 'OFFSCREEN_CAPTURE_VIDEO_FRAME';
      requestId: string;
      videoUrl: string;
      includeCredentials: boolean;
      allowPrivateNetwork?: boolean;
      timeSec: number;
    }
  | {
      type: 'OFFSCREEN_CREATE_PNG_BLOB_URL';
      requestId: string;
      pngBase64: string;
      mimeType?: string;
    }
  | {
      type: 'OFFSCREEN_REVOKE_URL';
      url: string;
    }
  | {
      type: 'OFFSCREEN_CANCEL_JOB';
      jobId: string;
    };

export const DROP_VIDEO_PORT_NAME = 'extools-drop-video';

export type DropVideoPortMessage =
  | {
      type: 'DROP_VIDEO_START';
      filename: string;
      mimeType: string;
      totalBytes: number;
    }
  | {
      type: 'DROP_VIDEO_CHUNK';
      base64Chunk: string;
    }
  | {
      type: 'DROP_VIDEO_END';
    };

export interface PopupStateResponse {
  settings: ExtensionSettings;
  actions: ActionDescriptor[];
  recentJobs: RecentJobRecord[];
  recentColors: RecentColorRecord[];
}

export interface InPageCaptureResponse {
  ok: boolean;
  mimeType?: string;
  base64Data?: string;
  error?: string;
}

export interface InPageFrameCaptureResponse {
  ok: boolean;
  pngBase64?: string;
  width?: number;
  height?: number;
  srcUrl?: string;
  currentTime?: number;
  suggestedFilename?: string;
  tainted?: boolean;
  error?: string;
}

export interface QuickCopyImageResponse {
  ok: boolean;
  pngBase64?: string;
  width?: number;
  height?: number;
  bytes?: number;
  filename?: string;
  error?: string;
}

