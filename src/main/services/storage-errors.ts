export type StorageUnavailableReason =
  | "PATH_NOT_SET"
  | "PATH_INVALID"
  | "PERMISSION_DENIED";

export class StorageUnavailableError extends Error {
  constructor(
    public readonly reason: StorageUnavailableReason,
    message: string
  ) {
    super(message);
    this.name = "StorageUnavailableError";
  }
}

export class ArtifactNotFoundError extends Error {
  constructor(public readonly artifactId: string) {
    super(`Artifact not found: ${artifactId}`);
    this.name = "ArtifactNotFoundError";
  }
}

export class ArtifactFrozenError extends Error {
  constructor(public readonly artifactId: string) {
    super(`Cannot delete frozen artifact: ${artifactId}`);
    this.name = "ArtifactFrozenError";
  }
}
