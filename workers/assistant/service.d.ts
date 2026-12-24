/** For the test requests in `evals/`, which are in TypeScript. */
export function serviceRequest(
  env: { SERVICE_URL: string; SERVICE_KEY: string; SERVICE_REQUEST: string },
  question: { prompt: string; context: string; images: string[] },
): { url: string; headers: Record<string, string>; body: Record<string, unknown> }
