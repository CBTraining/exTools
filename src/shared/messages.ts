import type {
  ActionDescriptor,
  ExtensionSettings,
  GifConversionOptions,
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
      /** Single-use cryptographic token issued by background when user clicked "Save as GIF (Custom...)" */
      modalToken: string;
      options: GifConversionOptions;
    }
  | {
      type: 'CANCEL_JOB';
      jobId: string;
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
    };

export type OffscreenMessage =
  | {
      type: 'OFFSCREEN_CONVERT_VIDEO_URL';
      jobId: string;
      videoUrl: string;
      /** Only send ambient cookies when videoUrl is same-origin with the right-clicked page */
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
      type: 'OFFSCREEN_REVOKE_URL';
      url: string;
    }
  | {
      type: 'OFFSCREEN_CANCEL_JOB';
      jobId: string;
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
