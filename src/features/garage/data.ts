import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useAuth } from "../../auth/AuthProvider";
import { api } from "../../lib/api";
import type {
  Garage,
  GarageVehicle,
  VehicleCreate,
  Variant,
  Category,
  CompatibilityResult,
} from "../../../shared/ev/contracts";
export async function publicApi<T>(path: string): Promise<T> {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  const r = await fetch(`${base}/api/ev${path}`, {
    signal: AbortSignal.timeout(15000),
  });
  const b = await r.json();
  if (!r.ok)
    throw new Error(
      b.error?.message ?? "The vehicle catalog could not be loaded.",
    );
  return b.data;
}
export function useGarage() {
  const { session } = useAuth();
  return useInfiniteQuery({
    queryKey: ["garage", session?.user.id],
    queryFn: ({ pageParam }) =>
      api<Garage>(`/ev/garage?offset=${pageParam}&limit=30`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next_offset ?? undefined,
    select: (data) => ({
      ...data.pages[0],
      vehicles: data.pages.flatMap((page) => page.vehicles),
    }),
    enabled: Boolean(session),
  });
}
export function useVehicle(id: string | undefined) {
  const { session } = useAuth();
  return useQuery({
    queryKey: ["vehicle", session?.user.id, id],
    queryFn: () => getVehicle(id!),
    enabled: Boolean(session && id),
  });
}
export function useActiveVehicle() {
  const garage = useGarage();
  const selected = useVehicle(garage.data?.active_vehicle_id ?? undefined);
  return {
    vehicle:
      selected.data ??
      garage.data?.vehicles.find(
        (v) => v.id === garage.data.active_vehicle_id,
      ) ??
      null,
    isPending: garage.isPending || selected.isFetching,
    error: garage.error ?? selected.error,
  };
}
export function useGarageAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      action,
      body,
    }: {
      id?: string;
      action:
        | "create"
        | "edit"
        | "delete"
        | "default"
        | "active"
        | "specifications"
        | "setup-create"
        | "setup-edit";
      body?: unknown;
    }) =>
      api<{ id: string }>(
        `/ev/garage${id ? `/${id}` : ""}${action.startsWith("setup-") ? "/setup" : action === "default" || action === "active" || action === "specifications" ? `/${action}` : ""}`,
        {
          method:
            action === "create" || action === "setup-create"
              ? "POST"
              : action === "delete"
                ? "DELETE"
                : "PATCH",
          ...(body ? { body: JSON.stringify(body) } : {}),
        },
      ),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["garage"] }),
        client.invalidateQueries({ queryKey: ["vehicle"] }),
      ]),
  });
}
export const getCategories = () => publicApi<Category[]>("/catalog/categories");
export const getVariant = (id: string) =>
  publicApi<Variant>(`/catalog/variants/${id}`);
export const getVehicle = (id: string) =>
  api<GarageVehicle>(`/ev/garage/${id}`);
export const createVehicle = (body: VehicleCreate) =>
  api<{ id: string }>("/ev/garage", {
    method: "POST",
    body: JSON.stringify(body),
  });
export const checkCompatibility = (body: unknown) =>
  api<CompatibilityResult>("/ev/compatibility/evaluate", {
    method: "POST",
    body: JSON.stringify(body),
  });
