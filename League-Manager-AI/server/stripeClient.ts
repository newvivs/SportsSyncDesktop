import Stripe from 'stripe';

export async function getUncachableStripeClient(): Promise<Stripe> {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY environment variable is required. Please connect Stripe in your Replit integrations.');
  }
  return new Stripe(secretKey);
}

export async function getStripeClient(): Promise<Stripe> {
  return getUncachableStripeClient();
}
