import type { PaletteColor } from 'gifenc';
import { quantizeAndIndexFrame } from './frame-diff.js';

export interface QuantizeWorkerRequest {
  id: number;
  rgbaBuffer: ArrayBuffer;
  changedMaskBuffer: ArrayBuffer | null;
  width: number;
  height: number;
  maxColors: number;
  applyCpuDither: boolean;
}

export interface QuantizeWorkerResponse {
  id: number;
  indexedBuffer: ArrayBuffer;
  palette: PaletteColor[];
  transparent: boolean;
  transparentIndex: number;
  error?: string;
}

self.onmessage = (event: MessageEvent<QuantizeWorkerRequest>) => {
  const req = event.data;
  try {
    const rgba = new Uint8Array(req.rgbaBuffer);
    const changedMask = req.changedMaskBuffer
      ? new Uint8Array(req.changedMaskBuffer)
      : null;

    const result = quantizeAndIndexFrame(
      rgba,
      req.width,
      req.height,
      req.maxColors,
      req.applyCpuDither,
      changedMask
    );

    const indexedCopy =
      result.indexed.byteOffset === 0 &&
      result.indexed.byteLength === result.indexed.buffer.byteLength
        ? (result.indexed.buffer as ArrayBuffer)
        : new Uint8Array(result.indexed).buffer;

    const response: QuantizeWorkerResponse = {
      id: req.id,
      indexedBuffer: indexedCopy,
      palette: result.palette,
      transparent: result.transparent,
      transparentIndex: result.transparentIndex,
    };

    (self as unknown as Worker).postMessage(response, [indexedCopy]);
  } catch (err) {
    const response: QuantizeWorkerResponse = {
      id: req.id,
      indexedBuffer: new ArrayBuffer(0),
      palette: [],
      transparent: false,
      transparentIndex: 0,
      error: err instanceof Error ? err.message : 'Worker quantization failed',
    };
    (self as unknown as Worker).postMessage(response);
  }
};
