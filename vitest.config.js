import { defineConfig } from 'vitest/config';

// Unit tests only (pure JS modules, node environment). The CRA leftover src/App.test.js is not a
// vitest test and stays excluded.
export default defineConfig({
  // components rendered with react-dom/server in a test use the automatic JSX runtime, as in the app
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['src/test/**/*.test.js'],
    environment: 'node',
    // the tests start with the server's timeframes, as the app does (components/common/TimeframesGate.jsx)
    setupFiles: ['src/test/setup.js'],
  },
});
