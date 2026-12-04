import { providerWebhook } from '../../../../../lib/provider-webhook';
export async function POST(request: Request) { return providerWebhook(request, 'paystack'); }
