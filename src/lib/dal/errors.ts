export class DalAuthorizationError extends Error {
  readonly code = "DAL_UNAUTHORIZED" as const;

  constructor(message = "Not authorized for this resource") {
    super(message);
    this.name = "DalAuthorizationError";
  }
}

export class DalNotFoundError extends Error {
  readonly code = "DAL_NOT_FOUND" as const;

  constructor(message = "Resource not found") {
    super(message);
    this.name = "DalNotFoundError";
  }
}

export function isDalAuthorizationError(
  error: unknown
): error is DalAuthorizationError {
  return error instanceof DalAuthorizationError;
}

export function isDalNotFoundError(error: unknown): error is DalNotFoundError {
  return error instanceof DalNotFoundError;
}
