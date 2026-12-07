declare module "pdfjs-dist" {
  export const GlobalWorkerOptions: { workerSrc: string };
  export function getDocument(source: { data: ArrayBuffer }): {
    promise: Promise<{
      numPages: number;
      destroy(): Promise<void>;
      getPage(page: number): Promise<{
        getViewport(options: { scale: number }): { width: number; height: number };
        render(options: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }): { promise: Promise<void> };
        cleanup(): void;
      }>;
    }>;
    destroy(): Promise<void>;
  };
}
