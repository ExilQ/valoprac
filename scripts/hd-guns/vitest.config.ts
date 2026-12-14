import {defineConfig} from 'vitest/config';
// 13.12: the HD gun export runs as a single long vitest task (it needs the TypeScript gun builders).
export default defineConfig({test:{environment:'node',include:['scripts/hd-guns/export.test.ts'],testTimeout:3_600_000,maxWorkers:1}});
