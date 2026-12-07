import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";

// Offline integrity check: does not fetch images or contact third-party services.
const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(
  await readFile(
    resolve(root, "src/features/garage/vehiclePhotoManifest.json"),
    "utf8",
  ),
);
const source = await readFile(
  resolve(root, "src/features/garage/vehicleImages.ts"),
  "utf8",
);
const ids = [...source.matchAll(/id:\s*"([a-z0-9-]+)"/g)].map(
  (match) => match[1],
);
const seen = new Map();
const missing = [];
let bytes = 0;
for (const id of ids) {
  const photo = manifest[id];
  if (!photo) {
    missing.push(id);
    continue;
  }
  if (
    !/^\/images\/vehicles\/verified\/[a-z0-9-]+\.(png|jpg|webp)$/.test(
      photo.path,
    )
  )
    throw new Error(`Unsafe image path: ${id}`);
  const path = resolve(root, "public", photo.path.slice(1));
  if (
    !path.startsWith(
      resolve(root, "public", "images", "vehicles", "verified") + sep,
    )
  )
    throw new Error(`Image outside asset directory: ${id}`);
  const file = await readFile(path);
  const hash = createHash("sha256").update(file).digest("hex");
  if (hash !== photo.sha256) throw new Error(`Image bytes changed: ${id}`);
  if (seen.has(hash))
    throw new Error(`Duplicate photo: ${id} and ${seen.get(hash)}`);
  seen.set(hash, id);
  for (const field of ["sourceUrl", "sourcePage"])
    if (new URL(photo[field]).protocol !== "https:")
      throw new Error(`Invalid photo source: ${id}`);
  if (!photo.credit || !Number.isFinite(Date.parse(photo.retrievedAt)))
    throw new Error(`Missing provenance: ${id}`);
  if (
    !Number.isSafeInteger(photo.width) ||
    photo.width < 1 ||
    !Number.isSafeInteger(photo.height) ||
    photo.height < 1
  )
    throw new Error(`Missing intrinsic image dimensions: ${id}`);
  bytes += file.length;
}
for (const id of Object.keys(manifest))
  if (!ids.includes(id))
    throw new Error(`Unknown model in photo manifest: ${id}`);
const namedMissing = missing.filter((id) => id !== "two-wheeler-generic");
console.log(
  JSON.stringify(
    {
      models: ids.length,
      photos: seen.size,
      megabytes: Number((bytes / 1048576).toFixed(2)),
      namedModelsWithoutPhotos: namedMissing,
      customVehicleHasNoStockPhoto: missing.includes("two-wheeler-generic"),
    },
    null,
    2,
  ),
);
if (namedMissing.length) process.exitCode = 1;
