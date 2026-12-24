import { openClient, describeError } from './gateway.js';
const [profile, method, ...args] = process.argv.slice(2);
const reads = new Set(['getAsset', 'getIdentity', 'admin', 'authorizationHash', 'usedRequests']);
const writes = new Set(['addAsset', 'setAuthorization', 'borrowAsset', 'returnAsset']);
if (!profile || !reads.has(method) && !writes.has(method)) {
  console.error('Usage: node client/cli.js admin|hajar|imane|autre|org2admin|org2user method [args...]');
  process.exitCode = 1;
} else {
  let client;
  try {
    client = await openClient(profile);
    const result = await client[reads.has(method) ? 'evaluate' : 'submit'](method, ...args);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(describeError(error));
    process.exitCode = 1;
  } finally { client?.close(); }
}
