import { HTTPException } from "hono/http-exception";
export function fail(
  status: 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500 | 503,
  code: string,
  message: string,
): never {
  throw new HTTPException(status, {
    message: JSON.stringify({ code, message }),
  });
}
