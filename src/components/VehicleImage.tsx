import { useState } from "react";
import { resolveVehiclePhoto } from "../features/garage/vehiclePhoto";
import type { VehiclePhotoIdentity } from "../features/garage/vehiclePhoto";
import {
  vehicleDatabase,
  vehiclePhotoFor,
} from "../features/garage/vehicleImages";
import { VehicleIcon } from "../features/garage/VehicleIcon";
import "./vehicleImage.css";

export function VehicleImage({
  vehicle,
  referenceId,
  size = "compact",
  className = "",
  decorative = false,
}: {
  vehicle?: VehiclePhotoIdentity | null;
  referenceId?: string;
  size?: "small" | "compact" | "card" | "detail";
  className?: string;
  decorative?: boolean;
}) {
  const photo = referenceId
    ? vehicleDatabase.find((v) => v.id === referenceId && v.imageUrl)
    : resolveVehiclePhoto(vehicle);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = photo ? vehiclePhotoFor(photo.id) : undefined;
  const showPhoto = photo?.imageUrl && photo.imageUrl !== failedSource;
  const category =
    vehicle?.category_id ??
    vehicle?.catalog?.category_id ??
    photo?.category ??
    "unknown";
  return (
    <span
      className={`vehicle-photo vehicle-photo--${size} ${className}`}
      data-vehicle-photo={showPhoto ? photo.id : undefined}
      data-photo-fallback={!showPhoto || undefined}
    >
      {showPhoto ? (
        <img
          key={photo.imageUrl}
          src={photo.imageUrl}
          alt={decorative ? "" : photo.name}
          width={source?.width ?? 640}
          height={source?.height ?? 400}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSource(photo.imageUrl)}
        />
      ) : (
        <span
          className="vehicle-photo-fallback"
          role={decorative ? undefined : "img"}
          aria-hidden={decorative || undefined}
          aria-label={decorative ? undefined : "Vehicle photo unavailable"}
        >
          <VehicleIcon
            category={category}
            size={size === "card" || size === "detail" ? 72 : 26}
            strokeWidth={1.2}
          />
        </span>
      )}
    </span>
  );
}
