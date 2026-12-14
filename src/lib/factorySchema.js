import { ApiError } from "./apiClient";

/**
 * The factory database schema version this site understands. The mirror
 * records the version it was written by; a newer factory may change the
 * shape of its rows, so the site refuses to render what it cannot read.
 */
export const SUPPORTED_SCHEMA_VERSION = 3;

/**
 * Guard the mirror's schema version: null means never imported (allowed,
 * the site shows the empty state); a version at or below the supported
 * one is readable; anything newer is refused.
 * @param {number|null} schemaVersion - The mirror's recorded version.
 * @throws {ApiError} With 409 when the mirror is too new to render.
 */
export const assertSupportedSchemaVersion = (schemaVersion) => {
  if (schemaVersion === null || schemaVersion === undefined) return;
  if (typeof schemaVersion !== "number")
    throw new ApiError("Factory mirror has an invalid schema version", 500);
  if (schemaVersion <= SUPPORTED_SCHEMA_VERSION) return;
  throw new ApiError(
    `Factory schema version ${schemaVersion} is newer than this site supports`,
    409,
  );
};
