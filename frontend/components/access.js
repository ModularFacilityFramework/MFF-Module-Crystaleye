// Whether core's Access page lets the user change things on one of this module's
// pages (core v0.1.328). An older core has no levels: then they may. This only
// decides what is offered; the server routes are what refuse.
import manifest from '../../module.manifest.json';

export default function useCanWrite(coreApi, pageKey) {
  const access = coreApi.useModuleAccess(manifest.id);
  return access.canWrite ? !!access.canWrite(pageKey) : true;
}
