import { defineConfig } from 'vitest/config';

// Tests assert on the example channels, so a developer's channels.local.json must not leak in.
export default defineConfig({
  test: { env: { FINANCE_CHANNELS_CONFIG: 'config/channels.json' } },
});
