import { createSearchParamsCodec } from '@app/lib/split-router';
import { z } from 'zod';
import type { ReviewsTab } from './reviews-types';

export const reviewsTabSearch = {
  namespace: 'reviews',
  schema: z.object({
    tab: z.enum([
      'all',
      'authored',
      'assigned',
      'involving',
      'review_requests',
      'issues',
    ]),
  }),
  defaults: { tab: 'involving' as ReviewsTab },
};

export const reviewsTabSearchCodec = createSearchParamsCodec(reviewsTabSearch);
