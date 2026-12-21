import { defineAction, ActionError } from 'astro:actions';
import { inquirySubmitSchema } from '../lib/operations/schemas';
import { operationsRuntime } from '../lib/operations/runtime';

export const server = {
  public: {
    submitInquiry: defineAction({
      accept: 'form',
      input: inquirySubmitSchema,
      handler: async (input, context) => {
        try {
          const result = await operationsRuntime.submitInquiry(
            input,
            context.locals.clientIp ?? null,
          );
          return {
            referenceNo: result.referenceNo,
            emailSent: result.emailSent,
          };
        } catch (err) {
          console.error(
            `[actions] submitInquiry failed: ${err instanceof Error ? err.name : 'UnknownError'}`,
          );
          throw new ActionError({
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Unable to submit your inquiry right now. Please try again later.',
          });
        }
      },
    }),
  },
};
