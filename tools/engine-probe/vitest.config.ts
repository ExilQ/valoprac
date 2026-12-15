// VWE 1 engine probes: measurements, not tests. They run only on demand
// (`pnpm probe:engine`) and are kept out of the normal suite and the build.
import base from '../../vite.config';
export default {...base,test:{...base.test,include:['tools/engine-probe/**/*.probe.ts'],testTimeout:600000}};
