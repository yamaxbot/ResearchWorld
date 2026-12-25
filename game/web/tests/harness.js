const suites = [];

export function test(name, fn) {
  suites.push({ name, fn });
}

export function assertTrue(condition, message = 'Expected condition to be truthy') {
  if (!condition) {
    throw new Error(message);
  }
}

export function assertEqual(actual, expected, message = '') {
  if (actual !== expected) {
    const prefix = message ? `${message}: ` : '';
    throw new Error(`${prefix}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

export function assertClose(actual, expected, eps = 1e-4, message = '') {
  if (typeof actual !== 'number' || Number.isNaN(actual) || Math.abs(actual - expected) > eps) {
    const prefix = message ? `${message}: ` : '';
    throw new Error(`${prefix}expected ${expected} (±${eps}), got ${actual}`);
  }
}

export async function runAllTests(suiteLoaders) {
  const results = [];
  for (const loader of suiteLoaders) {
    try {
      await loader.load();
    } catch (err) {
      results.push({
        name: `[LOAD] ${loader.name}`,
        passed: false,
        error: err?.message || String(err),
      });
    }
  }

  for (const item of suites) {
    try {
      await item.fn();
      results.push({ name: item.name, passed: true, error: null });
    } catch (err) {
      results.push({
        name: item.name,
        passed: false,
        error: err?.message || String(err),
      });
    }
  }

  const passedCount = results.filter((r) => r.passed).length;
  const failedCount = results.length - passedCount;
  const summary = {
    total: results.length,
    passed: passedCount,
    failed: failedCount,
    results,
  };
  window.__TEST_RESULTS__ = summary;
  return summary;
}
