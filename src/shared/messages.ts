import type {
  ActionDescriptor,
  ExtensionSettings,
  GifConversionOptions,
  ImageShelfPayload,
  JobProgressUpdate,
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
      type: 'CHECK_CLIPBOARD_FOR_COPIED_IMAGE';
      suggestedFilename?: string;
    }
  | {
      type: 'DOWNLOAD_SHELF_PNG';
      shelfToken: string;
    }
  | {
      type: 'DISMISS_IMAGE_SHELF';
      shelfToken: string;
    }
  | {
      type: 'GET_ACTIVE_IMAGE_SHELF';
    }
  | {
      type: 'GET_DROP_ZONE_ENABLED';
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
      width?: number;
      height?: number;
      bytes?: number;
      fingerprint?: string;
      error?: string;
    };

export type ContentMessage =
  | {
      type: 'INSPECT_RIGHT_CLICKED_VIDEO';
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
      payload: ImageShelfPayload;
      writeToClipboard: boolean;
    }
  | {
      type: 'HIDE_IMAGE_SHELF';
      shelfToken?: string;
    };

export type OffscreenMessage =
  | {
      type: 'OFFSCREEN_CONVERT_VIDEO_URL';
      jobId: string;
      videoUrl: string;
      includeCredentials: boolean;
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
    }
  | {
      type: 'OFFSCREEN_CONVERT_IMAGE_BASE64';
      requestId: string;
      mimeType: string;
      base64Data: string;
    }
  | {
      type: 'OFFSCREEN_READ_CLIPBOARD_IMAGE';
      requestId: string;
    }
  | {
      type: 'OFFSCREEN_CREATE_PNG_BLOB_URL';
      requestId: string;
      pngBase64: string;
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
}

export interface InPageCaptureResponse {
  ok: boolean;
  mimeType?: string;
  base64Data?: string;
  error?: string;
}
