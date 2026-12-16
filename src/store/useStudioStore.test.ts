import { afterEach, expect, it, vi } from 'vitest';

async function reload() {
  vi.resetModules();
  return (await import('./useStudioStore')).useStudioStore;
}

afterEach(() => vi.unstubAllGlobals());

it('remembers the glass switch without editing a theme or its undo history', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  const store = await reload();
  const before = store.getState();
  expect(before.showLiquidGlass).toBe(true);
  before.toggleLiquidGlass();
  before.setPreviewPlatform('android');
  before.setPreviewPlatform('both');
  const after = store.getState();
  expect(after.showLiquidGlass).toBe(false);
  expect(after.project).toBe(before.project);
  expect(after.past).toBe(before.past);
  expect(after.future).toBe(before.future);
  const next = await reload();
  expect(next.getState().showLiquidGlass).toBe(false);
  next.getState().toggleLiquidGlass();
  expect((await reload()).getState().showLiquidGlass).toBe(true);
});

it('allows switching in memory when browser storage is blocked', async () => {
  const fail = () => { throw new Error('Unavailable'); };
  vi.stubGlobal('localStorage', { getItem: fail, setItem: fail });
  const store = await reload();
  expect(store.getState().showLiquidGlass).toBe(true);
  store.getState().toggleLiquidGlass();
  expect(store.getState().showLiquidGlass).toBe(false);
});
