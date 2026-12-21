export function stripeWebhook(request: Request, options: {
  url: string; key: string; headers?: Record<string, string>; timeout?: number;
}): Promise<Response>;
