export function stripeWebhook(request: Request, options: {
  url: string; key: string; token?: string; headers?: Record<string, string>; timeout?: number;
  limiter?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}): Promise<Response>;
