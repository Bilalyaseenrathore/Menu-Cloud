export function createUploadAdmission(maxConcurrentUploads: number) {
  let activeUploads = 0;

  return {
    tryAcquire(): (() => void) | null {
      if (activeUploads >= maxConcurrentUploads) return null;
      activeUploads += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        activeUploads -= 1;
      };
    },
  };
}
