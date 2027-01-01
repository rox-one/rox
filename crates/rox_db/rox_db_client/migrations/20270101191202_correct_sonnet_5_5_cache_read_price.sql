-- Correct the cache-read price of Claude Sonnet 5.5 (USD per million tokens).
--
-- https://platform.claude.com/docs/en/about-claude/pricing, checked 2027-01-01:
-- $2 base input, $10 output, $2.50 5m cache writes, $0.10 cache hits. Sonnet
-- 5.5 reads are 0.05x input; 20261005221204 seeded the usual 0.1x, $0.20.
--
-- Only the seeded row changes: a price set at runtime via the set_pricing
-- endpoint stays. Recorded ai_usage rows keep the price they were recorded at.
UPDATE ai_pricing
SET price_per_million_cache_read = 0.10,
    updated_at = NOW()
WHERE model = 'claude-sonnet-5-5'
  AND price_per_million_in = 2.0::real
  AND price_per_million_out = 10.0::real
  AND price_per_million_cache_read = 0.20::real
  AND price_per_million_cache_write = 2.50::real;
