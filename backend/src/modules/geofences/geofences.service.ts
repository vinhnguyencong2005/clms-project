import { generateId } from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import { eventBus } from "../../shared/eventBus";
import { authService } from "../auth/auth.service";
import { childrenService } from "../children/children.service";
import {
  GeofenceModel,
  GeofenceType,
  GeoPoint,
  validateGeofenceInput,
} from "./geofences.domain";
import {
  GeofenceRow,
  geofencesRepository,
  rowToGeofenceModel,
} from "./geofences.repository";

export interface GeofenceInput {
  name?: string;
  type?: GeofenceType;
  centerLat?: number | null;
  centerLng?: number | null;
  radiusMeters?: number | null;
  points?: GeoPoint[] | null;
  activeStartUtc?: string | null;
  activeEndUtc?: string | null;
  isActive?: boolean;
  reauthPassword?: string;
}

function toDto(row: GeofenceRow) {
  const model = rowToGeofenceModel(row);
  return {
    ...model,
    createdAtUtc: row.created_at_utc,
    updatedAtUtc: row.updated_at_utc,
  };
}

export const geofencesService = {
  listForChild(parentId: string, childId: string) {
    childrenService.getOwnedChild(parentId, childId);
    return geofencesRepository.listByChild(childId).map(toDto);
  },

  listModelsForChild(childId: string): GeofenceModel[] {
    return geofencesRepository.listByChild(childId).map(rowToGeofenceModel);
  },

  createForChild(parentId: string, childId: string, input: GeofenceInput) {
    const child = childrenService.getOwnedChild(parentId, childId);
    const err = validateGeofenceInput(input);
    if (err) {
      throw new AppError(400, err);
    }

    const id = generateId();
    const nowUtc = new Date().toISOString();
    const type = input.type!;
    const name = input.name!.trim();
    const isActive = input.isActive !== false;

    geofencesRepository.create({
      id,
      childId,
      name,
      type,
      centerLat: type === "CIRCLE" ? Number(input.centerLat) : null,
      centerLng: type === "CIRCLE" ? Number(input.centerLng) : null,
      radiusMeters: type === "CIRCLE" ? Number(input.radiusMeters) : null,
      pointsJson: type === "POLYGON_4" ? JSON.stringify(input.points) : null,
      activeStartUtc: input.activeStartUtc?.trim() || null,
      activeEndUtc: input.activeEndUtc?.trim() || null,
      isActive,
      nowUtc,
    });

    geofencesRepository.appendAuditLog({
      id: generateId(),
      geofenceId: id,
      childId,
      parentId,
      action: "CREATED",
      detailsJson: JSON.stringify({ name, type, radiusMeters: input.radiusMeters }),
      createdAtUtc: nowUtc,
    });

    eventBus.emitGeofenceChanged({
      parentId,
      childId,
      childName: child.name,
      geofenceId: id,
      geofenceName: name,
      action: "CREATED",
      timestampUtc: nowUtc,
    });

    const created = geofencesRepository.findByIdAndChild(id, childId)!;
    return toDto(created);
  },

  updateForChild(
    parentId: string,
    childId: string,
    geofenceId: string,
    input: GeofenceInput
  ) {
    const child = childrenService.getOwnedChild(parentId, childId);
    const existing = geofencesRepository.findByIdAndChild(geofenceId, childId);
    if (!existing) {
      throw new AppError(404, "Geofence not found.");
    }

    // SEC2: require re-authentication before modifying safe-zone settings
    authService.verifyParentPassword(parentId, input.reauthPassword || "");

    const merged: GeofenceInput = {
      name: input.name ?? existing.name,
      type: input.type ?? existing.type,
      centerLat:
        input.centerLat !== undefined ? input.centerLat : existing.center_lat,
      centerLng:
        input.centerLng !== undefined ? input.centerLng : existing.center_lng,
      radiusMeters:
        input.radiusMeters !== undefined
          ? input.radiusMeters
          : existing.radius_meters,
      points:
        input.points !== undefined
          ? input.points
          : existing.points_json
            ? (JSON.parse(existing.points_json) as GeoPoint[])
            : null,
      activeStartUtc:
        input.activeStartUtc !== undefined
          ? input.activeStartUtc
          : existing.active_start_utc,
      activeEndUtc:
        input.activeEndUtc !== undefined
          ? input.activeEndUtc
          : existing.active_end_utc,
      isActive:
        input.isActive !== undefined ? input.isActive : existing.is_active === 1,
    };

    const err = validateGeofenceInput(merged);
    if (err) {
      throw new AppError(400, err);
    }

    const nowUtc = new Date().toISOString();
    const type = merged.type!;
    const name = merged.name!.trim();

    geofencesRepository.update({
      id: geofenceId,
      name,
      type,
      centerLat: type === "CIRCLE" ? Number(merged.centerLat) : null,
      centerLng: type === "CIRCLE" ? Number(merged.centerLng) : null,
      radiusMeters: type === "CIRCLE" ? Number(merged.radiusMeters) : null,
      pointsJson: type === "POLYGON_4" ? JSON.stringify(merged.points) : null,
      activeStartUtc: merged.activeStartUtc?.trim() || null,
      activeEndUtc: merged.activeEndUtc?.trim() || null,
      isActive: merged.isActive !== false,
      updatedAtUtc: nowUtc,
    });

    geofencesRepository.appendAuditLog({
      id: generateId(),
      geofenceId,
      childId,
      parentId,
      action: "UPDATED",
      detailsJson: JSON.stringify({
        previous: {
          name: existing.name,
          type: existing.type,
          radiusMeters: existing.radius_meters,
          isActive: existing.is_active === 1,
        },
        next: {
          name,
          type,
          radiusMeters: merged.radiusMeters,
          isActive: merged.isActive !== false,
        },
      }),
      createdAtUtc: nowUtc,
    });

    eventBus.emitGeofenceChanged({
      parentId,
      childId,
      childName: child.name,
      geofenceId,
      geofenceName: name,
      action: "UPDATED",
      timestampUtc: nowUtc,
    });

    const updated = geofencesRepository.findByIdAndChild(geofenceId, childId)!;
    return toDto(updated);
  },

  deleteForChild(
    parentId: string,
    childId: string,
    geofenceId: string,
    reauthPassword?: string
  ): void {
    const child = childrenService.getOwnedChild(parentId, childId);
    const existing = geofencesRepository.findByIdAndChild(geofenceId, childId);
    if (!existing) {
      throw new AppError(404, "Geofence not found.");
    }

    // SEC2: require re-authentication before deleting safe-zone settings
    authService.verifyParentPassword(parentId, reauthPassword || "");

    const nowUtc = new Date().toISOString();
    geofencesRepository.deleteById(geofenceId);

    geofencesRepository.appendAuditLog({
      id: generateId(),
      geofenceId,
      childId,
      parentId,
      action: "DELETED",
      detailsJson: JSON.stringify({ name: existing.name, type: existing.type }),
      createdAtUtc: nowUtc,
    });

    eventBus.emitGeofenceChanged({
      parentId,
      childId,
      childName: child.name,
      geofenceId,
      geofenceName: existing.name,
      action: "DELETED",
      timestampUtc: nowUtc,
    });
  },

  listAuditLogs(parentId: string, childId: string) {
    childrenService.getOwnedChild(parentId, childId);
    return geofencesRepository.listAuditByChild(childId).map((r) => ({
      id: r.id,
      geofenceId: r.geofence_id,
      childId: r.child_id,
      action: r.action,
      details: JSON.parse(r.details_json),
      createdAtUtc: r.created_at_utc,
    }));
  },
};
