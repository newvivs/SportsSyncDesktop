import { getStripeClient } from './stripeClient';
import { storage } from './storage';

export class WebhookHandlers {
  static async processWebhook(payload: Buffer, signature: string, endpointSecret: string): Promise<void> {
    if (!Buffer.isBuffer(payload)) {
      throw new Error(
        'STRIPE WEBHOOK ERROR: Payload must be a Buffer. ' +
        'Received type: ' + typeof payload + '. ' +
        'This usually means express.json() parsed the body before reaching this handler. ' +
        'FIX: Ensure webhook route is registered BEFORE app.use(express.json()).'
      );
    }

    const stripe = await getStripeClient();
    const event = stripe.webhooks.constructEvent(payload, signature, endpointSecret);

    console.log(`Stripe webhook received: ${event.type}`);

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as any;
        const metadata = session.metadata || {};
        const feeAssignmentId = parseInt(metadata.feeAssignmentId);
        const feeType = metadata.feeType;
        const paymentIntent = session.payment_intent;

        if (!feeAssignmentId || !feeType) {
          console.warn('Webhook: checkout.session.completed missing metadata', metadata);
          break;
        }

        const storedFee = feeType === 'org'
          ? await storage.getOrgMemberFeeById(feeAssignmentId)
          : feeType === 'team'
          ? await storage.getTeamMemberFeeById(feeAssignmentId)
          : null;

        if (!storedFee || storedFee.stripeCheckoutSessionId !== session.id) {
          console.warn(`Webhook: checkout session ID mismatch for ${feeType} fee ${feeAssignmentId}`);
          break;
        }

        if (storedFee.paymentStatus === 'paid') {
          console.log(`Webhook: fee ${feeAssignmentId} already paid, skipping`);
          break;
        }

        const now = new Date();
        if (feeType === 'org') {
          await storage.updateOrgMemberFeePayment(feeAssignmentId, {
            paymentStatus: 'paid',
            stripePaymentIntentId: paymentIntent,
            paidAt: now,
          });
        } else if (feeType === 'team') {
          await storage.updateTeamMemberFeePayment(feeAssignmentId, {
            paymentStatus: 'paid',
            stripePaymentIntentId: paymentIntent,
            paidAt: now,
          });
        }
        console.log(`Payment completed for ${feeType} fee assignment ${feeAssignmentId}`);
        break;
      }

      case 'checkout.session.expired': {
        const session = event.data.object as any;
        const metadata = session.metadata || {};
        const feeAssignmentId = parseInt(metadata.feeAssignmentId);
        const feeType = metadata.feeType;

        if (feeAssignmentId && feeType) {
          if (feeType === 'org') {
            await storage.updateOrgMemberFeePayment(feeAssignmentId, {
              paymentStatus: 'unpaid',
              stripeCheckoutSessionId: null,
            });
          } else if (feeType === 'team') {
            await storage.updateTeamMemberFeePayment(feeAssignmentId, {
              paymentStatus: 'unpaid',
              stripeCheckoutSessionId: null,
            });
          }
        }
        break;
      }

      default:
        console.log(`Unhandled webhook event: ${event.type}`);
    }
  }
}
