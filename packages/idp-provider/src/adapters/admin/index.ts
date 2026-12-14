export * from './types.js';
export * from './synthetic-guard.js';
export * from './cognito-admin.js';
export * from './cognito-sdk-admin.js';
export * from './keycloak-admin.js';

import { createCognitoSdkAdminClient, type CognitoSdkAdminOptions } from './cognito-sdk-admin.js';
import { createKeycloakIsolatedAdminClient, type KeycloakIsolatedAdminOptions } from './keycloak-admin.js';
import type { IsolatedAdminClient } from './types.js';

/** Official-API admin clients: Cognito through AWS SDK v3 (SigV4, IAM role), Keycloak through the Admin REST API (client_credentials). */
export function createIsolatedAdminClient(
  opts: ({ kind: 'cognito' } & CognitoSdkAdminOptions) | ({ kind: 'keycloak' } & KeycloakIsolatedAdminOptions),
): IsolatedAdminClient {
  if (opts.kind === 'cognito') return createCognitoSdkAdminClient(opts);
  return createKeycloakIsolatedAdminClient(opts);
}
