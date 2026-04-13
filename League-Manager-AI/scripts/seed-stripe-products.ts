import { getUncachableStripeClient } from '../server/stripeClient';
import { db } from '../server/db';
import { feeOptions } from '../shared/schema';
import { eq, isNull } from 'drizzle-orm';

async function seedStripeProducts() {
  try {
    const stripe = await getUncachableStripeClient();
    console.log('Connected to Stripe');

    const fees = await db.select().from(feeOptions).where(isNull(feeOptions.stripePriceId));

    if (fees.length === 0) {
      console.log('All fee options already have Stripe price IDs. Nothing to do.');
      return;
    }

    console.log(`Found ${fees.length} fee options without Stripe price IDs`);

    for (const fee of fees) {
      const feeName = fee.name || `Fee - $${parseFloat(fee.amount).toFixed(2)}/${fee.frequency}`;
      const amountCents = Math.round(parseFloat(fee.amount) * 100);

      const existingProducts = await stripe.products.search({
        query: `name:'${feeName}' AND active:'true'`,
      });

      let product;
      if (existingProducts.data.length > 0) {
        product = existingProducts.data[0];
        console.log(`Found existing product: ${product.name} (${product.id})`);
      } else {
        product = await stripe.products.create({
          name: feeName,
          description: `${fee.frequency} fee${fee.attendance > 0 ? ` (${fee.attendance}x attendance)` : ''}`,
          metadata: {
            feeOptionId: String(fee.id),
            organizationId: String(fee.organizationId),
            frequency: fee.frequency,
          },
        });
        console.log(`Created product: ${product.name} (${product.id})`);
      }

      const price = await stripe.prices.create({
        product: product.id,
        unit_amount: amountCents,
        currency: 'usd',
      });
      console.log(`Created price: $${(amountCents / 100).toFixed(2)} (${price.id})`);

      await db.update(feeOptions)
        .set({ stripePriceId: price.id, stripeProductId: product.id })
        .where(eq(feeOptions.id, fee.id));
      console.log(`Updated fee option ${fee.id} with Stripe IDs`);
    }

    console.log('Done! All fee options now have Stripe product/price IDs.');
  } catch (error: any) {
    console.error('Error seeding Stripe products:', error.message);
    process.exit(1);
  }
}

seedStripeProducts();
