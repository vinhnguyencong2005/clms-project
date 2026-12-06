import { generateId, generateToken } from "../../shared/crypto";
import { AppError } from "../../shared/errors";
import { sseHub } from "../../shared/sseHub";
import {
  normalizeDeviceId,
  validateChildInput,
  validateManualIntervalSec,
} from "./children.domain";
import { ChildRow, childrenRepository } from "./children.repository";

function toChildDto(row: ChildRow) {
  return {
    id: row.id,
    parentId: row.parent_id,
    name: row.name,
    deviceId: row.device_id,
    deviceToken: row.device_token,
    manualIntervalSec: row.manual_interval_sec ?? null,
    createdAtUtc: row.created_at_utc,
  };
}

export const childrenService = {
  listChildren(parentId: string) {
    return childrenRepository.listByParent(parentId).map(toChildDto);
  },

  getOwnedChild(parentId: string, childId: string): ChildRow {
    const child = childrenRepository.findByIdAndParent(childId, parentId);
    if (!child) {
      throw new AppError(404, "Child not found or access denied.");
    }
    return child;
  },

  addChild(parentId: string, input: { name?: string; deviceId?: string }) {
    const name = (input.name || "").trim();
    const deviceId = normalizeDeviceId(input.deviceId || "");

    const validationError = validateChildInput(name, deviceId);
    if (validationError) {
      throw new AppError(400, validationError);
    }

    const existing = childrenRepository.findByDeviceId(deviceId);
    if (existing) {
      throw new AppError(
        409,
        `Device ID "${deviceId}" is already registered to a child.`
      );
    }

    const id = generateId();
    const deviceToken = generateToken(20);
    const createdAtUtc = new Date().toISOString();

    childrenRepository.create({
      id,
      parentId,
      name,
      deviceId,
      deviceToken,
      createdAtUtc,
    });

    return toChildDto({
      id,
      parent_id: parentId,
      name,
      device_id: deviceId,
      device_token: deviceToken,
      manual_interval_sec: null,
      created_at_utc: createdAtUtc,
    });
  },

  updateSamplingInterval(
    parentId: string,
    childId: string,
    rawIntervalSec: unknown
  ) {
    const child = this.getOwnedChild(parentId, childId);
    const check = validateManualIntervalSec(rawIntervalSec);
    if (!check.valid) {
      throw new AppError(400, check.error || "Invalid sampling interval.");
    }

    childrenRepository.updateManualInterval(child.id, check.value);
    const updated = toChildDto({
      ...child,
      manual_interval_sec: check.value,
    });

    sseHub.sendToParent(parentId, "child_config_updated", {
      childId: updated.id,
      manualIntervalSec: updated.manualIntervalSec,
    });

    return { child: updated };
  },

  rotateDeviceToken(parentId: string, childId: string) {
    const child = this.getOwnedChild(parentId, childId);
    const nextToken = generateToken(20);
    childrenRepository.updateDeviceToken(child.id, nextToken);
    return {
      childId: child.id,
      deviceId: child.device_id,
      deviceToken: nextToken,
    };
  },

  deleteChild(parentId: string, childId: string): void {
    const child = this.getOwnedChild(parentId, childId);
    childrenRepository.deleteById(child.id);
  },
};
