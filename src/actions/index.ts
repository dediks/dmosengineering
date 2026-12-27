import { defineAction, ActionError } from 'astro:actions';
import { appLogger } from '../lib/logging';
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
          appLogger.error(
            '[actions] submitInquiry failed',
            { requestId: context.locals.requestId },
            err,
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
