import fs from "node:fs/promises";
import path from "node:path";

function requestFiles(req) {
  if (Array.isArray(req.files)) return req.files;
  if (req.files && typeof req.files === "object") return Object.values(req.files).flat();
  return req.file ? [req.file] : [];
}

export function registerRequestUploadCleanup(req, res) {
  const files = requestFiles(req);
  const paths = new Set();
  const requestPaths = new Set();
  const requestDirectories = new Set();
  const retainedPaths = new Set();
  let retainAll = false;
  let cleanupPromise = Promise.resolve();

  for (const file of files) {
    if (typeof file.path !== "string" || !file.path) continue;
    const requestPath = path.resolve(file.path);
    const requestDirectory = path.dirname(requestPath);
    const baseName = path.parse(requestPath).name;
    const variants = {
      full: `${baseName}.webp`,
      med: `${baseName}.med.webp`,
      thumb: `${baseName}.thumb.webp`
    };

    requestPaths.add(requestPath);
    requestDirectories.add(requestDirectory);
    paths.add(requestPath);

    for (const [variantName, expectedName] of Object.entries(variants)) {
      const variant = file.imageVariants?.[variantName];
      if (variant === expectedName) {
        paths.add(path.resolve(requestDirectory, expectedName));
      }
    }
  }

  const addDerivedPath = (filePath, sourcePath) => {
    if (typeof filePath !== "string" || typeof sourcePath !== "string") return false;
    const source = path.resolve(sourcePath);
    const candidate = path.resolve(filePath);
    if (!requestPaths.has(source)) return false;

    const sourceDirectory = path.dirname(source);
    if (!requestDirectories.has(sourceDirectory) || path.dirname(candidate) !== sourceDirectory) {
      return false;
    }

    const sourceBaseName = path.parse(source).name;
    const allowedDerivedPaths = new Set([
      path.resolve(sourceDirectory, `${sourceBaseName}.webp`),
      path.resolve(sourceDirectory, `${sourceBaseName}.thumb.webp`)
    ]);
    if (!allowedDerivedPaths.has(candidate)) return false;

    paths.add(candidate);
    return true;
  };

  const cleanup = async () => {
    const failures = [];
    for (const filePath of paths) {
      if (retainAll || retainedPaths.has(filePath)) continue;
      try {
        await fs.unlink(filePath);
      } catch (error) {
        if (error.code !== "ENOENT") failures.push(error);
      }
    }
    if (failures.length) {
      console.error("Request upload cleanup failed.", {
        count: failures.length,
        code: failures[0].code || "UNKNOWN"
      });
    }
  };

  res.once("finish", () => {
    cleanupPromise = cleanup();
  });
  res.once("close", () => {
    if (!res.writableFinished) cleanupPromise = cleanup();
  });

  return {
    addDerivedPath,
    retain(filePaths) {
      if (filePaths === undefined) {
        retainAll = true;
        return;
      }
      for (const filePath of Array.isArray(filePaths) ? filePaths : [filePaths]) {
        if (typeof filePath === "string" && filePath) retainedPaths.add(path.resolve(filePath));
      }
    },
    async waitForCleanup() {
      await cleanupPromise;
    }
  };
}
